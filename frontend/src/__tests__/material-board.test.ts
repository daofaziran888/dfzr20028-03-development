import { describe, it, expect, beforeEach } from 'vitest'
import {
  resetMaterialBoard,
  getBoard,
  getBoardState,
  createRequisition,
  abandonRequisition,
  signReceipt,
  syncReceipts,
  scanGateRelease,
  decideEmergency,
  recordTreeApplication,
  returnLeftover,
  createMaintainRecord,
  completeReschedule,
  getNextClaimant,
  reconcileState,
  getM7ScenarioFacts,
  runM7RaceScenario,
  getReschedulePlan,
  queryNextGroup,
  getMaterialBoard,
  isoWeekKey,
  m7BagCode,
  M7_CODE,
} from '@/business'

const weekKey = isoWeekKey()
const LAST_BAG = m7BagCode(weekKey, 1)

beforeEach(() => {
  resetMaterialBoard()
})

describe('领料板种子数据：按措施展示本周额度', () => {
  it('应播种本周 M7 唯一一袋、甲组未装车周预留与乙组补救单', () => {
    const state = getBoardState()
    expect(state.weekKey).toBe(weekKey)
    const m7 = state.materials.find((m) => m.code === M7_CODE)!
    expect(m7.stockQty).toBe(1)
    const lastBag = state.bags.find((b) => b.code === LAST_BAG)!
    expect(lastBag.status).toBe('在库')
    expect(lastBag.earmarkGroup).toBe('A')
    const reservation = state.reservations.find((r) => r.bagCode === LAST_BAG)!
    expect(reservation.status).toBe('有效')
    expect(reservation.groupId).toBe('A')
    const remedial = state.remedialOrders[0]
    expect(remedial.groupId).toBe('B')
    expect(remedial.decision).toBe('待定')
  })

  it('看板按措施给出额度、本周可领、装车量与余料待退', () => {
    const board = getBoard()
    const root = board.rows.find((r) => r.measureCode === 'MS-ROOT')!
    expect(root.quota).toBe(2)
    expect(root.loaded).toBe(1) // 本周首袋已装车
    expect(root.reserved).toBe(1) // 最后一袋是甲组未装车周预留
    expect(root.available).toBe(1) // 现在仍可扫走这一袋
    expect(root.pickableBagCodes).toContain(LAST_BAG)

    const remedial = board.rows.find((r) => r.measureCode === 'MS-REM')!
    expect(remedial.emergencyDemand).toBe(1)
    expect(remedial.available).toBe(0) // 库管未裁定前乙组无可领权益

    // 种子里丙组有机肥领用 2、施用 1.5，余料 0.5 待凭养护记录 #3 交回
    const soilReturn = board.pendingReturns.find((i) => i.materialCode === 'YF-01')!
    expect(soilReturn.pendingQty).toBeCloseTo(0.5, 3)
    expect(soilReturn.maintainRecordId).toBe(3)
    expect(soilReturn.maintainRecord?.treeCode).toBe('TREE-003')
    expect(soilReturn.maintainRecord?.content).toContain('腐熟有机肥')
    expect(board.summary.pendingReturnCount).toBeGreaterThanOrEqual(1)
    expect(board.reconciliation.ok).toBe(true)
  })
})

describe('核心剧情：乙先签收但延迟回传，甲再扫描同一袋', () => {
  it('申请号与未回传签收都不锁库存，甲的仓门扫描成为唯一权威放行', () => {
    // 1. 乙组带补救单先拿到申请号
    const apply = createRequisition({
      groupId: 'B',
      measureCode: 'MS-REM',
      materialCode: M7_CODE,
      qty: 1,
      source: '补救单',
      remedialId: `REM-B-${weekKey}`,
    })
    expect(apply.ok).toBe(true)
    expect(apply.data!.applicationNo).toMatch(/^SQ\d{4}W\d{2}-\d{3}$/)
    expect(getBoard().rows.find((r) => r.measureCode === 'MS-ROOT')!.available).toBe(1)

    // 2. 乙组在手机上签收同一袋，但回传延迟（pending）
    const signed = signReceipt({
      requisitionId: apply.data!.id,
      groupId: 'B',
      materialCode: M7_CODE,
      bagCode: LAST_BAG,
      qty: 1,
      signer: '李明辉（乙组）',
      deviceId: 'phone-B-01',
    })
    expect(signed.ok).toBe(true)
    expect(signed.data!.syncState).toBe('pending')
    expect(getBoard().pendingReceipts).toHaveLength(1)

    // 签收阶段：袋仍在库、可领数仍是 1，签收不产生放行
    const beforeScan = getBoard()
    expect(beforeScan.rows.find((r) => r.measureCode === 'MS-ROOT')!.available).toBe(1)
    expect(getBoardState().bags.find((b) => b.code === LAST_BAG)!.status).toBe('在库')
    expect(beforeScan.summary.m7PickableBags).toBe(1)

    // 3. 甲组在仓门扫描同一袋 —— 权威放行成功
    const scanA = scanGateRelease({
      bagCode: LAST_BAG,
      groupId: 'A',
      gate: '仓门1',
      operator: '库管·周师傅',
      truckNo: '京A·复壮02',
    })
    expect(scanA.ok).toBe(true)
    expect(scanA.data!.groupId).toBe('A')
    expect(scanA.data!.loaded).toBe(true)

    const afterScan = getBoard()
    const root = afterScan.rows.find((r) => r.measureCode === 'MS-ROOT')!
    expect(root.loaded).toBe(2) // 首袋 + 本袋
    expect(root.available).toBe(0)
    expect(afterScan.summary.m7PickableBags).toBe(0)
    expect(getBoardState().bags.find((b) => b.code === LAST_BAG)!.status).toBe('已放行')

    // 4. 同一袋再扫一次（无论哪一组）都必须被拒绝，两组不能都领走 M7
    const rescanA = scanGateRelease({ bagCode: LAST_BAG, groupId: 'A' })
    expect(rescanA.ok).toBe(false)
    expect(rescanA.code).toBe('BAG_ALREADY_RELEASED')
    const scanB = scanGateRelease({ bagCode: LAST_BAG, groupId: 'B' })
    expect(scanB.ok).toBe(false)
    expect(scanB.code).toBe('BAG_ALREADY_RELEASED')

    // 5. 乙组延迟的手机回传到达：对账发现同一袋已放行给甲，签收判冲突并生成补排
    const sync = syncReceipts()
    expect(sync.total).toBe(1)
    expect(sync.conflict).toBe(1)
    const board = getBoard()
    expect(board.conflicts).toHaveLength(1)
    expect(board.conflicts[0].groupId).toBe('B')
    expect(board.conflicts[0].conflictReason).toContain('甲组')
    const bReschedule = board.reschedules.find((r) => r.reason === '签收冲突')!
    expect(bReschedule.groupId).toBe('B')
    expect(bReschedule.status).toBe('待补排')
    expect(bReschedule.detail).toContain('补排')

    // 6. 下一组已无袋可取；台账依然平衡，M7 只有一条放行
    expect(getNextClaimant(M7_CODE).canTake).toBe(false)
    const facts = getM7ScenarioFacts()
    expect(facts.releases.filter((r) => r.bagCode === LAST_BAG)).toHaveLength(1)
    expect(facts.conflicts).toHaveLength(1)
    expect(facts.balanced).toBe(true)
    expect(reconcileState().ok).toBe(true)
  })

  it('没有任何权益的组仅凭签收扫描会被 NO_ENTITLEMENT 拒绝', () => {
    signReceipt({ groupId: 'B', materialCode: M7_CODE, bagCode: LAST_BAG })
    const result = scanGateRelease({ bagCode: LAST_BAG, groupId: 'B' })
    // 种子默认守住甲份额：袋归属甲，乙无周预留/未获拆配
    expect(result.ok).toBe(false)
    expect(['NO_ENTITLEMENT', 'BAG_EARMARKED_OTHER']).toContain(result.code)
    expect(getBoard().summary.m7PickableBags).toBe(1)
  })
})

describe('只拿到申请号就离开现场', () => {
  it('放弃申请不锁袋，下一组（甲组周预留）仍能取袋，弃单组进入补排', () => {
    const apply = createRequisition({
      groupId: 'B',
      measureCode: 'MS-REM',
      materialCode: M7_CODE,
      qty: 1,
      source: '补救单',
      remedialId: `REM-B-${weekKey}`,
    })
    expect(apply.ok).toBe(true)
    const nextBefore = getNextClaimant(M7_CODE)
    expect(nextBefore.canTake).toBe(true)
    expect(nextBefore.groupId).toBe('A') // 甲组有效周预留优先

    const abandon = abandonRequisition(apply.data!.applicationNo)
    expect(abandon.ok).toBe(true)
    const board = getBoard()
    expect(board.reschedules.some((r) => r.reason === '申请放弃' && r.groupId === 'B')).toBe(true)

    const nextAfter = getNextClaimant(M7_CODE)
    expect(nextAfter.canTake).toBe(true)
    expect(nextAfter.bagCode).toBe(LAST_BAG)
    expect(nextAfter.groupId).toBe('A')

    const scanA = scanGateRelease({ bagCode: LAST_BAG, groupId: 'A' })
    expect(scanA.ok).toBe(true)
    expect(getBoard().rows.find((r) => r.measureCode === 'MS-ROOT')!.available).toBe(0)
  })

  it('已放行的申请不能按放弃处理', () => {
    const apply = createRequisition({ groupId: 'A', measureCode: 'MS-ROOT', materialCode: M7_CODE })
    scanGateRelease({ bagCode: LAST_BAG, groupId: 'A', requisitionId: apply.data!.id })
    const result = abandonRequisition(apply.data!.applicationNo)
    expect(result.ok).toBe(false)
    expect(result.code).toBe('ALREADY_RELEASED')
  })
})

describe('库管裁定权：拆周预留应急 / 守住甲组份额', () => {
  it('守住甲份额：乙补救单被拒并补排，甲的周预留与扫描不受影响', () => {
    const decision = decideEmergency({ decision: '守份额' })
    expect(decision.ok).toBe(true)
    const board = getBoard()
    expect(board.rows.find((r) => r.measureCode === 'MS-REM')!.decision).toBe('守份额')
    expect(board.reschedules.some((r) => r.reason === '应急被拒' && r.groupId === 'B')).toBe(true)
    expect(getBoardState().reservations.find((r) => r.bagCode === LAST_BAG)!.status).toBe('有效')

    const next = getNextClaimant(M7_CODE)
    expect(next.groupId).toBe('A')
    const scanA = scanGateRelease({ bagCode: LAST_BAG, groupId: 'A' })
    expect(scanA.ok).toBe(true)
    expect(reconcileState().ok).toBe(true)

    // 不能重复裁定
    expect(decideEmergency({ decision: '守份额' }).ok).toBe(false)
  })

  it('拆周预留应急给乙：甲预留被拆并补排，甲再扫同一袋被拒，乙唯一放行', () => {
    const decision = decideEmergency({ decision: '拆预留' })
    expect(decision.ok).toBe(true)
    expect(decision.data!.reassignedBagCode).toBe(LAST_BAG)

    const state = getBoardState()
    expect(state.reservations.find((r) => r.id === `RSV-A-${weekKey}-02`)!.status).toBe('已拆改')
    expect(state.bags.find((b) => b.code === LAST_BAG)!.earmarkGroup).toBe('B')
    expect(state.reservations.some((r) => r.groupId === 'B' && r.status === '有效' && r.bagCode === LAST_BAG)).toBe(true)

    const board = getBoard()
    expect(board.rows.find((r) => r.measureCode === 'MS-ROOT')!.available).toBe(0)
    expect(board.rows.find((r) => r.measureCode === 'MS-REM')!.available).toBe(1)
    expect(board.reschedules.some((r) => r.reason === '预留被拆' && r.groupId === 'A')).toBe(true)

    const next = getNextClaimant(M7_CODE)
    expect(next.canTake).toBe(true)
    expect(next.groupId).toBe('B')

    // 甲在拆配后扫描同一袋：归属已改，拒绝
    const scanA = scanGateRelease({ bagCode: LAST_BAG, groupId: 'A' })
    expect(scanA.ok).toBe(false)
    expect(scanA.code).toBe('BAG_EARMARKED_OTHER')

    // 乙仓门扫描成功；之后任何重复扫描都被拒绝
    const scanB = scanGateRelease({ bagCode: LAST_BAG, groupId: 'B' })
    expect(scanB.ok).toBe(true)
    expect(scanB.data!.groupId).toBe('B')
    expect(scanGateRelease({ bagCode: LAST_BAG, groupId: 'A' }).code).toBe('BAG_ALREADY_RELEASED')
    expect(scanGateRelease({ bagCode: LAST_BAG, groupId: 'B' }).code).toBe('BAG_ALREADY_RELEASED')

    const releases = getBoardState().releases.filter((r) => r.bagCode === LAST_BAG)
    expect(releases).toHaveLength(1)
    expect(releases[0].groupId).toBe('B')
    expect(reconcileState().ok).toBe(true)
  })
})

describe('可领数落到仓门放行、树下施用与余料退回', () => {
  it('完整闭环：放行 1 袋 → 施用 0.8 → 凭新建养护记录退回 0.2', () => {
    const scan = scanGateRelease({ bagCode: LAST_BAG, groupId: 'A' })
    expect(scan.ok).toBe(true)
    const releaseId = scan.data!.id

    // 刚放行未施用：计入待施用，不计余料待退
    let board = getBoard()
    const root = board.rows.find((r) => r.measureCode === 'MS-ROOT')!
    expect(root.awaitingApply).toBe(1)
    expect(root.pendingReturn).toBe(0)

    const usage = recordTreeApplication({ releaseId, treeCode: 'TREE-001', qtyUsed: 0.8, applicator: '王建国' })
    expect(usage.ok).toBe(true)
    board = getBoard()
    const ownFlow = board.flows.find((f) => f.release.id === releaseId)!
    expect(ownFlow.usedQty).toBeCloseTo(0.8, 3)
    const rootAfterUse = board.rows.find((r) => r.measureCode === 'MS-ROOT')!
    // 行内还包含本周首袋已施用的 1 袋种子记录
    expect(rootAfterUse.applied).toBeCloseTo(1.8, 3)
    expect(rootAfterUse.pendingReturn).toBeCloseTo(0.2, 3)
    const pending = board.pendingReturns.find((i) => i.releaseId === releaseId)!
    expect(pending.pendingQty).toBeCloseTo(0.2, 3)

    // 没有养护记录不能交回
    const badReturn = returnLeftover({ releaseId, qtyReturned: 0.2, maintainRecordId: 99999 })
    expect(badReturn.ok).toBe(false)
    expect(badReturn.code).toBe('MAINTAIN_NOT_FOUND')

    // 在领料板新建一条养护记录作为交回凭证
    const maintainId = createMaintainRecord({
      treeCode: 'TREE-001',
      content: 'M7 根系复壮营养袋树下施用 0.8 袋，余料 0.2 袋交回',
      materials: 'M7根系复壮营养袋 0.8袋',
      operator: '王建国',
    })
    expect(maintainId).toBeGreaterThan(3)

    const returned = returnLeftover({ releaseId, qtyReturned: 0.2, maintainRecordId: maintainId })
    expect(returned.ok).toBe(true)
    board = getBoard()
    const rootFinal = board.rows.find((r) => r.measureCode === 'MS-ROOT')!
    expect(rootFinal.returned).toBeCloseTo(0.2, 3)
    expect(rootFinal.pendingReturn).toBe(0)
    expect(board.pendingReturns.find((i) => i.releaseId === releaseId)).toBeUndefined()
    // 退回的 0.2 回到库房数量
    expect(getBoardState().materials.find((m) => m.code === M7_CODE)!.stockQty).toBeCloseTo(0.2, 3)
    expect(reconcileState().ok).toBe(true)
  })

  it('施用与退回数量不能超过放行量', () => {
    const scan = scanGateRelease({ bagCode: LAST_BAG, groupId: 'A' })
    const releaseId = scan.data!.id
    expect(recordTreeApplication({ releaseId, treeCode: 'TREE-001', qtyUsed: 2 }).ok).toBe(false)
    recordTreeApplication({ releaseId, treeCode: 'TREE-001', qtyUsed: 1 })
    const maintainId = createMaintainRecord({ treeCode: 'TREE-001', content: '全量施用', materials: 'M7 1袋' })
    const over = returnLeftover({ releaseId, qtyReturned: 0.1, maintainRecordId: maintainId })
    expect(over.ok).toBe(false)
    expect(over.code).toBe('RETURN_QTY_EXCEEDS')
  })

  it('补排任务可以标记完成', () => {
    const sync = (() => {
      createRequisition({ groupId: 'B', measureCode: 'MS-REM', materialCode: M7_CODE, remedialId: `REM-B-${weekKey}` })
      signReceipt({ groupId: 'B', materialCode: M7_CODE, bagCode: LAST_BAG })
      scanGateRelease({ bagCode: LAST_BAG, groupId: 'A' })
      return syncReceipts()
    })()
    expect(sync.conflict).toBe(1)
    const task = getBoard().reschedules.find((r) => r.reason === '签收冲突')!
    const done = completeReschedule(task.id)
    expect(done.ok).toBe(true)
    expect(getBoard().summary.rescheduleCount).toBe(0)
  })
})

describe('一键剧情与查询别名', () => {
  it('runM7RaceScenario 一次性复现题目剧情且不双重发放', () => {
    const report = runM7RaceScenario()
    expect(report.bagCode).toBe(LAST_BAG)
    expect(report.applicationNo).toMatch(/^SQ\d{4}W\d{2}-\d{3}$/)
    expect(report.receiptNo).toMatch(/^QS\d{4}W\d{2}-\d{3}$/)
    expect(report.availableAtSign).toBe(1) // 乙签收时可领数未被签收改变
    expect(report.scanA.ok).toBe(true)
    expect(report.sync.conflict).toBe(1)
    expect(report.stockBagsAfterScan).toBe(0)
    expect(report.releasesForBag).toBe(1)
    expect(report.doubleIssued).toBe(false)
    expect(report.conflicts).toHaveLength(1)
    expect(report.rescheduleOwners.some((owner) => owner.includes('乙组') && owner.includes('签收冲突'))).toBe(true)
    expect(report.nextClaimant.canTake).toBe(false)
    expect(report.balanced).toBe(true)

    expect(getMaterialBoard().weekKey).toBe(weekKey)
    const plan = getReschedulePlan()
    expect(plan.some((item) => item.groupId === 'B' && item.reason === '签收冲突')).toBe(true)
    expect(queryNextGroup(M7_CODE).canTake).toBe(false)
  })
})

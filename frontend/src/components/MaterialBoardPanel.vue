<template>
  <section class="mb-panel" data-testid="mb-board">
    <header class="mb-head">
      <div class="mb-head-text">
        <p class="mb-kicker">复壮工程 · 现场材料领用</p>
        <h2>手机领料板</h2>
        <p class="mb-sub">
          {{ board?.weekLabel ?? '本周' }}（{{ board?.weekRange ?? '' }}）· {{ board?.warehouseName ?? '木料库' }} ·
          {{ board?.gate ?? '仓门' }} · 库管 {{ board?.keeper ?? '周师傅' }}
        </p>
      </div>
      <button class="mb-btn ghost" data-testid="mb-btn-reset" type="button" @click="resetAll">重置剧情</button>
    </header>

    <div v-if="board" class="mb-body">
      <div class="mb-summary">
        <article class="mb-stat hero">
          <span>M7 本轮可领袋数</span>
          <strong data-testid="mb-summary-m7-available">{{ board.summary.m7PickableBags }}</strong>
          <small>木料库在库整袋</small>
        </article>
        <article class="mb-stat">
          <span>M7 本周装车</span>
          <strong data-testid="mb-summary-m7-loaded">{{ formatQty(board.summary.m7Loaded) }}</strong>
          <small>仓门实际放行</small>
        </article>
        <article class="mb-stat">
          <span>余料待交回</span>
          <strong :class="{ warn: board.summary.pendingReturnCount > 0 }" data-testid="mb-summary-returns">
            {{ board.summary.pendingReturnCount }}
          </strong>
          <small>需养护记录核销</small>
        </article>
        <article class="mb-stat">
          <span>待补排班组</span>
          <strong :class="{ warn: board.summary.rescheduleCount > 0 }" data-testid="mb-summary-reschedule">
            {{ board.summary.rescheduleCount }}
          </strong>
          <small>本周用料补排</small>
        </article>
      </div>

      <section class="mb-block" aria-labelledby="mb-measures-title">
        <div class="mb-block-head">
          <h3 id="mb-measures-title">按措施展示额度</h3>
          <span class="mb-legend-note">可领数 = 有效周预留 + 剩余额度（受在库约束），以仓门扫描为准</span>
        </div>
        <div class="mb-rows">
          <article
            v-for="row in board.rows"
            :key="row.rowId"
            class="mb-row"
            :class="{ hero: row.materialCode === M7_CODE }"
            :data-testid="`mb-row-${row.measureCode}`"
            :data-material="row.materialCode"
          >
            <div class="mb-row-top">
              <div class="mb-row-title">
                <strong>{{ row.measure }}</strong>
                <small>{{ row.treeCode }} · {{ row.groupName }} · {{ row.materialName }}（{{ row.unit }}）</small>
              </div>
              <span v-if="row.emergencyDemand" class="mb-decision" :data-decision="row.decision">
                补救单 {{ row.emergencyDemand }}{{ row.decision === '待定' ? '·待裁定' : `·${row.decision}` }}
              </span>
              <span v-else class="mb-tag">{{ row.groupId }}组周计划</span>
            </div>

            <div class="mb-metrics">
              <div class="mb-metric">
                <span>本周额度</span>
                <b :data-testid="`mb-quota-${row.measureCode}`">{{ row.quota > 0 ? formatQty(row.quota) : '—' }}</b>
                <em v-if="row.emergencyDemand">应急 {{ formatQty(row.emergencyDemand) }}</em>
              </div>
              <div class="mb-metric hot">
                <span>本周可领</span>
                <b :data-testid="`mb-available-${row.measureCode}`">{{ formatQty(row.available) }}</b>
                <em>袋/单位</em>
              </div>
              <div class="mb-metric">
                <span>装车量</span>
                <b :data-testid="`mb-loaded-${row.measureCode}`">{{ formatQty(row.loaded) }}</b>
                <em>仓门放行</em>
              </div>
              <div class="mb-metric">
                <span>树下施用</span>
                <b :data-testid="`mb-applied-${row.measureCode}`">{{ formatQty(row.applied) }}</b>
              </div>
              <div class="mb-metric">
                <span>余料待退</span>
                <b :class="{ warn: row.pendingReturn > 0 }" :data-testid="`mb-pending-return-${row.measureCode}`">
                  {{ formatQty(row.pendingReturn) }}
                </b>
              </div>
              <div class="mb-metric">
                <span>余料已退</span>
                <b :data-testid="`mb-returned-${row.measureCode}`">{{ formatQty(row.returned) }}</b>
              </div>
            </div>

            <div class="mb-flowbar" :title="`放行 ${row.loaded} / 施用 ${row.applied} / 退回 ${row.returned} / 待退 ${row.pendingReturn} / 待施用 ${row.awaitingApply}`">
              <i class="seg-applied" :style="{ width: pct(row.applied, row.loaded) }"></i>
              <i class="seg-returned" :style="{ width: pct(row.returned, row.loaded) }"></i>
              <i class="seg-pending" :style="{ width: pct(row.pendingReturn, row.loaded) }"></i>
              <i class="seg-awaiting" :style="{ width: pct(row.awaitingApply, row.loaded) }"></i>
            </div>

            <p v-if="row.pickableBagCodes.length" class="mb-bags">
              在库扫描袋码：
              <code v-for="code in row.pickableBagCodes" :key="code" :data-testid="`mb-bag-${code}`">{{ code }}</code>
            </p>
            <ul v-if="row.alerts.length" class="mb-alerts">
              <li v-for="(alert, index) in row.alerts" :key="index">{{ alert }}</li>
            </ul>
          </article>
        </div>
      </section>

      <section class="mb-block mb-next-card" data-testid="mb-next-card">
        <div class="mb-block-head">
          <h3>下一组能不能取袋</h3>
          <button class="mb-btn secondary small" data-testid="mb-btn-query-next" type="button" @click="queryNext">查询</button>
        </div>
        <p class="mb-next-msg" :data-can-take="String(board.nextClaimant.canTake)" data-testid="mb-next-message">
          {{ board.nextClaimant.message }}
        </p>
        <p v-if="board.nextClaimant.groupName" class="mb-next-meta">
          下一组：<strong>{{ board.nextClaimant.groupName }}</strong>
          <span class="mb-source">{{ board.nextClaimant.source }}</span>
          <code v-if="board.nextClaimant.bagCode">{{ board.nextClaimant.bagCode }}</code>
        </p>
      </section>

      <section class="mb-block" data-testid="mb-returns">
        <div class="mb-block-head">
          <h3>余料交回 · 找养护记录核销</h3>
          <span class="mb-legend-note">余料必须凭养护记录交回木料库</span>
        </div>
        <div v-if="!board.pendingReturns.length" class="mb-empty" data-testid="mb-no-returns">
          暂无待交回余料：放行物料已全部树下施用并闭环。
        </div>
        <article
          v-for="item in board.pendingReturns"
          :key="item.releaseId"
          class="mb-return-item"
          :data-testid="`mb-return-item-${item.releaseId}`"
        >
          <div class="mb-return-main">
            <strong>{{ item.materialName }} · 待退 {{ formatQty(item.pendingQty) }}{{ item.unit }}</strong>
            <small>
              放行单 {{ item.releaseNo }} · {{ item.groupName }} · {{ item.measure }}（{{ item.treeCode }}）
              <template v-if="item.bagCode"> · 袋码 {{ item.bagCode }}</template>
            </small>
            <small :class="{ linked: !!item.maintainRecord }">
              <template v-if="item.maintainRecord">
                已关联养护记录 #{{ item.maintainRecord.id }}（{{ item.maintainRecord.date }}）：{{ item.maintainRecord.content }}
              </template>
              <template v-else>⚠ {{ item.hint }}</template>
            </small>
          </div>
          <div class="mb-item-actions">
            <button class="mb-btn primary small" :data-testid="`mb-btn-return-${item.releaseId}`" type="button" @click="openReturn(item)">
              凭养护记录交回
            </button>
          </div>
        </article>
      </section>

      <section class="mb-block" data-testid="mb-flows">
        <div class="mb-block-head"><h3>仓门放行 / 树下施用流水</h3></div>
        <article v-for="flow in board.flows" :key="flow.release.id" class="mb-flow" :data-testid="`mb-flow-${flow.release.releaseNo}`">
          <div class="mb-flow-top">
            <strong>{{ flow.release.releaseNo }} · {{ flow.release.bagCode || flow.release.materialCode }}</strong>
            <small>{{ formatTime(flow.release.scannedAt) }} · {{ flow.groupName }} · {{ flow.measure }} · {{ flow.release.gate }}</small>
          </div>
          <div class="mb-chips">
            <span class="chip">放行 {{ formatQty(flow.release.qty) }}</span>
            <span class="chip ok">施用 {{ formatQty(flow.usedQty) }}</span>
            <span class="chip">退回 {{ formatQty(flow.returnedQty) }}</span>
            <span v-if="flow.awaitingApply > 0" class="chip warn">待施用 {{ formatQty(flow.awaitingApply) }}</span>
            <span v-if="flow.pendingReturn > 0" class="chip danger">余料待退 {{ formatQty(flow.pendingReturn) }}</span>
          </div>
          <div class="mb-item-actions">
            <button
              v-if="flow.awaitingApply > 0"
              class="mb-btn secondary small"
              :data-testid="`mb-btn-apply-${flow.release.id}`"
              type="button"
              @click="openApply(flow)"
            >
              登记树下施用
            </button>
            <button
              v-if="flow.pendingReturn > 0"
              class="mb-btn primary small"
              :data-testid="`mb-btn-flow-return-${flow.release.id}`"
              type="button"
              @click="openReturnFlow(flow)"
            >
              交回余料
            </button>
          </div>
        </article>
      </section>

      <section class="mb-block" data-testid="mb-reschedule">
        <div class="mb-block-head">
          <h3>本周用料补排</h3>
          <span class="mb-legend-note">被拆预留 / 签收冲突 / 申请放弃 / 应急被拒都会列出责任班组</span>
        </div>
        <div v-if="!board.reschedules.length" class="mb-empty" data-testid="mb-no-reschedule">
          暂无补排任务。
        </div>
        <article
          v-for="task in board.reschedules"
          :key="task.id"
          class="mb-reschedule-item"
          :class="{ done: task.status === '已补排' }"
          :data-testid="`mb-reschedule-${task.id}`"
          :data-reason="task.reason"
        >
          <div class="mb-return-main">
            <strong>
              {{ task.groupName }} · {{ task.measure }} · {{ task.reason }}
              <span class="mb-qty">{{ formatQty(task.qty) }}{{ task.materialName ? unitOf(task.materialCode) : '' }}</span>
            </strong>
            <small>{{ task.detail }}</small>
            <small>物料：{{ task.materialName }}（{{ task.materialCode }}） · 状态：{{ task.status }}</small>
          </div>
          <div class="mb-item-actions">
            <button
              v-if="task.status === '待补排'"
              class="mb-btn secondary small"
              :data-testid="`mb-resolve-${task.id}`"
              type="button"
              @click="resolve(task.id)"
            >
              标记已补排
            </button>
          </div>
        </article>
      </section>

      <section class="mb-block" data-testid="mb-timeline-section">
        <div class="mb-block-head"><h3>凭证与事件时间线</h3></div>
        <ul class="mb-timeline" data-testid="mb-timeline">
          <li v-for="event in board.timeline" :key="event.id" :data-type="event.type">
            <time>{{ formatTime(event.at) }}</time>
            <span class="mb-event-type">{{ event.type }}</span>
            <span>{{ event.message }}</span>
          </li>
        </ul>
        <p class="mb-recon" :class="{ bad: !board.reconciliation.ok }" data-testid="mb-reconciliation">
          对账：{{ board.reconciliation.ok ? '通过' : '存在差异' }} —
          <template v-for="(check, index) in board.reconciliation.checks" :key="check.key">
            {{ check.ok ? '✓' : '✗' }}{{ check.label }}<span v-if="index < board.reconciliation.checks.length - 1">；</span>
          </template>
        </p>
      </section>

      <section class="mb-block mb-console" data-testid="mb-console">
        <div class="mb-block-head"><h3>现场处置演练 · M7 唯一一袋</h3></div>
        <p class="mb-hint">
          剧情：乙组持补救单先在手机签收但<strong>延迟回传</strong>；甲组随后在仓门扫描<strong>同一袋</strong>。
          申请号与签收都不锁库存，仓门扫描是唯一权威放行，两组不能都领走 M7。
        </p>
        <div class="mb-btn-grid">
          <button class="mb-btn" data-testid="mb-btn-b-apply" type="button" @click="bApply">乙组仅取申请号</button>
          <button class="mb-btn" data-testid="mb-btn-b-sign" type="button" @click="bSign">乙组手机签收（延迟回传）</button>
          <button class="mb-btn secondary" data-testid="mb-btn-sync" type="button" @click="doSync">回传签收队列</button>
          <button class="mb-btn primary" data-testid="mb-btn-a-scan" type="button" @click="aScan">甲组仓门扫描 M7 袋</button>
          <button class="mb-btn" data-testid="mb-btn-keeper-split" type="button" @click="keeperSplit">库管拆周预留 → 应急给乙</button>
          <button class="mb-btn" data-testid="mb-btn-keeper-hold" type="button" @click="keeperHold">库管守住甲组份额</button>
          <button class="mb-btn secondary" data-testid="mb-btn-abandon" type="button" @click="abandonLast">拿到申请号即离开</button>
          <button class="mb-btn primary" data-testid="mb-btn-demo" type="button" :disabled="running" @click="runDemo">
            {{ running ? '剧情演示中…' : '一键演示完整剧情' }}
          </button>
        </div>
        <p v-if="message" class="mb-message" :class="{ error: messageError }" data-testid="mb-message" role="status" aria-live="polite">
          {{ message }}
        </p>
      </section>
    </div>

    <div v-if="modal" class="mb-modal-backdrop" data-testid="mb-modal" @click.self="modal = null">
      <form class="mb-modal" @submit.prevent="submitModal">
        <h3>{{ modal.title }}</h3>
        <p class="mb-modal-context">{{ modal.context }}</p>

        <label class="mb-field">
          <span>数量（{{ modal.unit }}）</span>
          <input v-model.number="modal.qty" type="number" min="0" step="0.01" required data-testid="mb-modal-qty" />
        </label>

        <template v-if="modal.mode === 'apply'">
          <label class="mb-field">
            <span>关联养护记录（可选）</span>
            <select v-model="modal.maintainRecordId" data-testid="mb-modal-maintain">
              <option value="">不关联，先登记施用</option>
              <option v-for="row in maintainOptions" :key="String(row.id)" :value="Number(row.id)">
                #{{ row.id }} {{ row['养护日期'] }} · {{ String(row['养护内容']).slice(0, 24) }}
              </option>
            </select>
          </label>
        </template>

        <template v-else>
          <label class="mb-field">
            <span>交回凭证养护记录（必选）</span>
            <select v-model="modal.maintainRecordId" data-testid="mb-modal-maintain">
              <option value="" disabled>请选择养护记录</option>
              <option v-for="row in maintainOptions" :key="String(row.id)" :value="Number(row.id)">
                #{{ row.id }} {{ row['养护日期'] }} · {{ String(row['养护内容']).slice(0, 24) }}
              </option>
            </select>
          </label>
          <label class="mb-check">
            <input v-model="modal.createNew" type="checkbox" data-testid="mb-modal-create" />
            找不到合适记录？新建一条养护记录作为交回凭证
          </label>
          <template v-if="modal.createNew">
            <label class="mb-field">
              <span>养护内容</span>
              <input v-model="modal.newContent" required data-testid="mb-modal-new-content" />
            </label>
            <label class="mb-field">
              <span>使用材料</span>
              <input v-model="modal.newMaterials" required data-testid="mb-modal-new-materials" />
            </label>
          </template>
        </template>

        <div class="mb-modal-actions">
          <button class="mb-btn secondary" type="button" @click="modal = null">取消</button>
          <button class="mb-btn primary" type="submit" data-testid="mb-modal-submit">确认</button>
        </div>
      </form>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'

import {
  M7_CODE,
  abandonRequisition,
  createMaintainRecord,
  createRequisition,
  decideEmergency,
  getBoard,
  getBoardState,
  getNextClaimant,
  listMaintainCandidates,
  m7BagCode,
  recordTreeApplication,
  resetMaterialBoard,
  returnLeftover,
  scanGateRelease,
  signReceipt,
  syncReceipts,
  completeReschedule,
  formatQty,
  formatTime,
  isoWeekKey,
} from '@/business'
import type { BoardView, PendingReturnItem, ReleaseFlow } from '@/business'
import type { EntryRow } from '@/data/types'

type ModalMode = 'apply' | 'return'

interface ModalState {
  mode: ModalMode
  title: string
  context: string
  releaseId: string
  treeCode: string
  unit: string
  qty: number
  maintainRecordId: number | ''
  createNew: boolean
  newContent: string
  newMaterials: string
}

const board = ref<BoardView | null>(null)
const message = ref('')
const messageError = ref(false)
const running = ref(false)
const maintainOptions = ref<EntryRow[]>([])
const modal = ref<ModalState | null>(null)

function weekKey(): string {
  return board.value?.weekKey ?? isoWeekKey()
}

function m7Code(): string {
  return m7BagCode(weekKey(), 1)
}

function unitOf(materialCode: string): string {
  return board.value?.rows.find((row) => row.materialCode === materialCode)?.unit ?? ''
}

function pct(part: number, total: number): string {
  if (!total) return '0%'
  return `${Math.min(100, Math.max(0, (part / total) * 100))}%`
}

function notify(text: string, error = false): void {
  message.value = text
  messageError.value = error
}

function refresh(): void {
  board.value = getBoard()
  maintainOptions.value = listMaintainCandidates()
}

onMounted(refresh)

function resetAll(): void {
  resetMaterialBoard()
  refresh()
  notify('已恢复本周初始剧情：木料库仅剩一袋 M7（甲组周预留未装车），乙组补救单待库管裁定。')
}

function queryNext(): void {
  const next = getNextClaimant(M7_CODE)
  refresh()
  notify(`下一组取袋查询：${next.message}`, !next.canTake)
}

function resolve(id: string): void {
  const result = completeReschedule(id)
  if (!result.ok) return notify(result.message, true)
  refresh()
  notify(result.message)
}

/* ------------------------------------------------ 剧情控制台 */

function bApply(): void {
  const result = createRequisition({
    groupId: 'B',
    measureCode: 'MS-REM',
    materialCode: M7_CODE,
    qty: 1,
    source: '补救单',
    remedialId: `REM-B-${weekKey()}`,
    signer: '李明辉',
  })
  if (!result.ok) return notify(result.message, true)
  refresh()
  notify(`乙组持补救单取得申请号 ${result.data!.applicationNo}。申请号只登记需求、不锁定 M7 袋；可继续签收，或直接离开现场。`)
}

function bSign(): void {
  const apply = createRequisition({
    groupId: 'B',
    measureCode: 'MS-REM',
    materialCode: M7_CODE,
    qty: 1,
    source: '补救单',
    remedialId: `REM-B-${weekKey()}`,
    signer: '李明辉',
  })
  if (!apply.ok) return notify(apply.message, true)
  const receipt = signReceipt({
    requisitionId: apply.data!.id,
    applicationNo: apply.data!.applicationNo,
    groupId: 'B',
    materialCode: M7_CODE,
    bagCode: m7Code(),
    qty: 1,
    signer: '李明辉（乙组）',
    deviceId: 'phone-B-01',
  })
  if (!receipt.ok) return notify(receipt.message, true)
  refresh()
  notify(
    `乙组手机签收 ${receipt.data!.receiptNo}（申请号 ${apply.data!.applicationNo}）已暂存本机，手机延迟回传中。此时 M7 袋仍在库、可领数不变，签收不等于放行。`,
  )
}

function doSync(): void {
  const result = syncReceipts()
  refresh()
  if (result.conflict > 0) {
    const conflict = board.value?.conflicts[0]
    notify(
      `回传完成：处理 ${result.total} 条，一致 ${result.synced} 条，冲突 ${result.conflict} 条。${conflict?.conflictReason ?? ''} 乙组需补排本周用料。`,
      true,
    )
  } else {
    notify(`回传完成：处理 ${result.total} 条签收，对账一致 ${result.synced} 条，冲突 ${result.conflict} 条。`)
  }
}

function aScan(): void {
  const result = scanGateRelease({
    bagCode: m7Code(),
    groupId: 'A',
    gate: '仓门1',
    operator: board.value?.keeper ?? '库管·周师傅',
    truckNo: '京A·复壮02',
  })
  if (!result.ok) return notify(`仓门扫描被拒：${result.message}`, true)
  refresh()
  notify(`甲组在仓门扫描同一袋成功：放行单 ${result.data!.releaseNo}，${m7Code()} 已放行装车；领料板 M7 可领归零、装车量增加，这是唯一权威出库。`)
}

function keeperSplit(): void {
  const result = decideEmergency({ decision: '拆预留' })
  if (!result.ok) return notify(result.message, true)
  refresh()
  notify(result.message)
}

function keeperHold(): void {
  const result = decideEmergency({ decision: '守份额' })
  if (!result.ok) return notify(result.message, true)
  refresh()
  notify(result.message)
}

function abandonLast(): void {
  const state = getBoardState()
  let applicationNo: string | undefined
  const existing = [...state.requisitions].reverse().find((r) => r.groupId === 'B' && r.status === '已申请')
  if (existing) {
    applicationNo = existing.applicationNo
  } else {
    const created = createRequisition({
      groupId: 'B',
      measureCode: 'MS-REM',
      materialCode: M7_CODE,
      qty: 1,
      source: '补救单',
      remedialId: `REM-B-${weekKey()}`,
    })
    if (!created.ok) return notify(created.message, true)
    applicationNo = created.data!.applicationNo
  }
  const abandoned = abandonRequisition(applicationNo)
  if (!abandoned.ok) return notify(abandoned.message, true)
  const next = getNextClaimant(M7_CODE)
  refresh()
  notify(`${abandoned.message} 下一组查询：${next.message}`, !next.canTake)
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function runDemo(): Promise<void> {
  if (running.value) return
  running.value = true
  try {
    resetAll()
    await delay(350)
    bSign()
    await delay(550)
    aScan()
    await delay(550)
    doSync()
    await delay(250)
    const current = board.value
    const pending = current?.reschedules.filter((r) => r.status === '待补排') ?? []
    notify(
      `剧情核对：唯一一袋 M7 已由甲组仓门扫描放行（本周 M7 装车 ${formatQty(current?.summary.m7Loaded ?? 0)} 袋、在库可领 ${current?.summary.m7PickableBags ?? 0} 袋）；乙组延迟签收回传判为冲突，两组没有都领走 M7。` +
        `下一组：${current?.nextClaimant.message ?? ''} 待补排：${pending.map((r) => `${r.groupName}·${r.reason}`).join('、') || '无'}。`,
    )
  } finally {
    running.value = false
  }
}

/* ------------------------------------------------ 施用 / 退回弹窗 */

function openApply(flow: ReleaseFlow): void {
  maintainOptions.value = listMaintainCandidates(flow.treeCode)
  modal.value = {
    mode: 'apply',
    title: `登记树下施用 · ${flow.release.releaseNo}`,
    context: `${flow.groupName}「${flow.measure}」在 ${flow.treeCode} 施用；本次最多登记 ${formatQty(flow.awaitingApply)}（${unitOf(flow.release.materialCode)}）。`,
    releaseId: flow.release.id,
    treeCode: flow.treeCode,
    unit: unitOf(flow.release.materialCode),
    qty: flow.awaitingApply,
    maintainRecordId: flow.maintainRecordIds[0] ?? '',
    createNew: false,
    newContent: `${flow.measure}：${flow.release.materialCode}树下施用`,
    newMaterials: flow.release.materialCode,
  }
}

function openReturn(item: PendingReturnItem): void {
  maintainOptions.value = listMaintainCandidates(item.treeCode)
  modal.value = {
    mode: 'return',
    title: '凭养护记录交回余料',
    context: `${item.groupName}「${item.measure}」（${item.treeCode}）余料 ${formatQty(item.pendingQty)}${item.unit}；交回必须关联养护记录。`,
    releaseId: item.releaseId,
    treeCode: item.treeCode,
    unit: item.unit,
    qty: item.pendingQty,
    maintainRecordId: item.maintainRecordId ?? '',
    createNew: false,
    newContent: `${item.measure}：${item.materialName}余料交回木料库`,
    newMaterials: `${item.materialName} 余料`,
  }
}

function openReturnFlow(flow: ReleaseFlow): void {
  maintainOptions.value = listMaintainCandidates(flow.treeCode)
  modal.value = {
    mode: 'return',
    title: '凭养护记录交回余料',
    context: `${flow.groupName}「${flow.measure}」（${flow.treeCode}）余料 ${formatQty(flow.pendingReturn)}（${unitOf(flow.release.materialCode)}）。`,
    releaseId: flow.release.id,
    treeCode: flow.treeCode,
    unit: unitOf(flow.release.materialCode),
    qty: flow.pendingReturn,
    maintainRecordId: flow.maintainRecordIds[0] ?? '',
    createNew: false,
    newContent: `${flow.measure}：${flow.release.materialCode}余料交回木料库`,
    newMaterials: flow.release.materialCode,
  }
}

function submitModal(): void {
  const current = modal.value
  if (!current) return
  try {
    if (current.mode === 'apply') {
      let maintainRecordId: number | undefined
      if (current.createNew) {
        maintainRecordId = createMaintainRecord({
          treeCode: current.treeCode,
          content: current.newContent,
          materials: current.newMaterials,
        })
      } else if (current.maintainRecordId !== '') {
        maintainRecordId = Number(current.maintainRecordId)
      }
      const result = recordTreeApplication({
        releaseId: current.releaseId,
        treeCode: current.treeCode,
        qtyUsed: Number(current.qty),
        maintainRecordId,
      })
      if (!result.ok) throw new Error(result.message)
      modal.value = null
      refresh()
      notify(result.message)
    } else {
      let maintainRecordId = current.maintainRecordId === '' ? 0 : Number(current.maintainRecordId)
      if (current.createNew) {
        maintainRecordId = createMaintainRecord({
          treeCode: current.treeCode,
          content: current.newContent,
          materials: current.newMaterials,
        })
      }
      if (!maintainRecordId) throw new Error('余料退回必须选择或新建一条养护记录')
      const result = returnLeftover({
        releaseId: current.releaseId,
        qtyReturned: Number(current.qty),
        maintainRecordId,
      })
      if (!result.ok) throw new Error(result.message)
      modal.value = null
      refresh()
      notify(result.message)
    }
  } catch (error) {
    notify(error instanceof Error ? error.message : '操作失败', true)
  }
}
</script>

<style scoped>
.mb-panel {
  --mb-green: #166554;
  --mb-green-dark: #124c40;
  --mb-ink: #182d31;
  --mb-muted: #5a7069;
  --mb-line: #d3ded8;
  --mb-bg: #f1f5f1;
  --mb-warn: #b45309;
  --mb-danger: #a22b28;
  color: var(--mb-ink);
  font-size: 14px;
  line-height: 1.55;
}
.mb-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}
.mb-kicker {
  margin: 0;
  color: var(--mb-green);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
}
.mb-head h2 {
  margin: 2px 0 4px;
  font-size: 26px;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--mb-green-dark);
}
.mb-sub {
  margin: 0;
  color: var(--mb-muted);
  font-size: 12.5px;
}
.mb-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.mb-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.mb-stat {
  background: #fff;
  border: 1px solid var(--mb-line);
  border-radius: 12px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.mb-stat.hero {
  border-top: 3px solid var(--mb-green);
  background: linear-gradient(180deg, #eef6f1, #fff 60%);
}
.mb-stat span {
  font-size: 12px;
  color: var(--mb-muted);
}
.mb-stat strong {
  font-size: 24px;
  line-height: 1.2;
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  color: var(--mb-green-dark);
}
.mb-stat strong.warn {
  color: var(--mb-warn);
}
.mb-stat small {
  font-size: 11px;
  color: var(--mb-muted);
}
.mb-block {
  background: #fff;
  border: 1px solid var(--mb-line);
  border-radius: 14px;
  padding: 14px;
}
.mb-block-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.mb-block-head h3 {
  margin: 0;
  font-size: 16px;
  color: var(--mb-green-dark);
}
.mb-legend-note {
  font-size: 11.5px;
  color: var(--mb-muted);
}
.mb-rows {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.mb-row {
  border: 1px solid var(--mb-line);
  border-radius: 12px;
  padding: 12px;
  background: #fbfdfb;
}
.mb-row.hero {
  border-color: #8fb8a8;
  box-shadow: 0 0 0 1px #cfe3da inset;
  background: linear-gradient(180deg, #f2f8f4, #fbfdfb 40%);
}
.mb-row-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}
.mb-row-title strong {
  display: block;
  font-size: 15px;
}
.mb-row-title small {
  color: var(--mb-muted);
  font-size: 12px;
}
.mb-tag,
.mb-decision {
  flex: none;
  font-size: 11.5px;
  font-weight: 700;
  border-radius: 999px;
  padding: 3px 10px;
  background: #e7efe9;
  color: var(--mb-green-dark);
  white-space: nowrap;
}
.mb-decision[data-decision='待定'] {
  background: #fdf3e3;
  color: var(--mb-warn);
}
.mb-decision[data-decision='守份额'] {
  background: #e8eefc;
  color: #2b4a9b;
}
.mb-decision[data-decision='拆预留'] {
  background: #fdeaea;
  color: var(--mb-danger);
}
.mb-metrics {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 6px;
}
.mb-metric {
  background: #fff;
  border: 1px solid #e3ebe6;
  border-radius: 9px;
  padding: 7px 8px;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.mb-metric span {
  font-size: 11px;
  color: var(--mb-muted);
  white-space: nowrap;
}
.mb-metric b {
  font-size: 18px;
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  color: var(--mb-ink);
}
.mb-metric b.warn {
  color: var(--mb-warn);
}
.mb-metric em {
  font-style: normal;
  font-size: 10.5px;
  color: var(--mb-muted);
}
.mb-metric.hot {
  border-color: #9cc7b6;
  background: #eef6f1;
}
.mb-metric.hot b {
  color: var(--mb-green);
  font-size: 20px;
}
.mb-flowbar {
  display: flex;
  height: 8px;
  border-radius: 999px;
  overflow: hidden;
  background: #e6ede8;
  margin: 10px 0 6px;
}
.mb-flowbar i {
  display: block;
  height: 100%;
}
.seg-applied { background: #2f8f6b; }
.seg-returned { background: #7fb3d5; }
.seg-pending { background: #d9902f; }
.seg-awaiting { background: #b9c4bd; }
.mb-bags {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--mb-muted);
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
.mb-bags code,
.mb-next-meta code {
  background: #eef3f0;
  border: 1px solid var(--mb-line);
  border-radius: 6px;
  padding: 1px 7px;
  font-size: 12px;
  color: var(--mb-green-dark);
}
.mb-alerts {
  margin: 8px 0 0;
  padding-left: 18px;
  color: var(--mb-warn);
  font-size: 12.5px;
}
.mb-alerts li {
  margin: 2px 0;
}
.mb-next-card {
  border-left: 4px solid var(--mb-green);
}
.mb-next-msg {
  margin: 0 0 6px;
  font-weight: 600;
}
.mb-next-msg[data-can-take='false'] {
  color: var(--mb-danger);
}
.mb-next-meta {
  margin: 0;
  font-size: 13px;
  color: var(--mb-muted);
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.mb-source {
  font-size: 11px;
  background: #e7efe9;
  color: var(--mb-green-dark);
  border-radius: 999px;
  padding: 1px 8px;
}
.mb-empty {
  color: var(--mb-muted);
  font-size: 13px;
  padding: 8px 2px;
}
.mb-return-item,
.mb-reschedule-item,
.mb-flow {
  border-top: 1px solid #e6ede8;
  padding: 10px 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}
.mb-return-item:first-of-type,
.mb-reschedule-item:first-of-type,
.mb-flow:first-of-type {
  border-top: 0;
}
.mb-return-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.mb-return-main strong {
  font-size: 14px;
}
.mb-return-main small {
  color: var(--mb-muted);
  font-size: 12px;
}
.mb-return-main small.linked {
  color: var(--mb-green);
}
.mb-qty {
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  color: var(--mb-danger);
}
.mb-item-actions {
  flex: none;
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.mb-flow-top {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.mb-flow-top small {
  color: var(--mb-muted);
  font-size: 12px;
}
.mb-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 7px 0;
}
.chip {
  font-size: 11.5px;
  border-radius: 999px;
  padding: 2px 9px;
  background: #eef2f0;
  color: var(--mb-ink);
  border: 1px solid var(--mb-line);
}
.chip.ok { background: #e7f4ec; border-color: #b9dcc7; color: #1d6b49; }
.chip.warn { background: #fdf3e3; border-color: #ecd0a3; color: var(--mb-warn); }
.chip.danger { background: #fdeaea; border-color: #e6b8b6; color: var(--mb-danger); }
.mb-reschedule-item.done {
  opacity: 0.62;
}
.mb-timeline {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 320px;
  overflow-y: auto;
}
.mb-timeline li {
  display: grid;
  grid-template-columns: 78px 52px 1fr;
  gap: 8px;
  padding: 7px 0;
  border-bottom: 1px dashed #e0e8e3;
  font-size: 12.5px;
  align-items: baseline;
}
.mb-timeline time {
  color: var(--mb-muted);
  font-family: 'IBM Plex Mono', ui-monospace, monospace;
  font-size: 11.5px;
}
.mb-event-type {
  background: #e7efe9;
  color: var(--mb-green-dark);
  border-radius: 6px;
  padding: 0 6px;
  text-align: center;
  font-size: 11px;
  font-weight: 700;
}
.mb-recon {
  margin: 10px 0 0;
  font-size: 12px;
  color: var(--mb-green-dark);
  background: #eef6f1;
  border-radius: 8px;
  padding: 8px 10px;
}
.mb-recon.bad {
  color: var(--mb-danger);
  background: #fdeaea;
}
.mb-console {
  border-color: #c9d9d1;
  background: linear-gradient(180deg, #f7faf8, #fff);
}
.mb-hint {
  margin: 0 0 12px;
  font-size: 12.5px;
  color: var(--mb-muted);
  background: #f4f7f5;
  border-left: 3px solid var(--mb-green);
  border-radius: 0 8px 8px 0;
  padding: 8px 10px;
}
.mb-btn-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.mb-btn {
  min-height: 44px;
  border: 1px solid var(--mb-green);
  background: var(--mb-green);
  color: #fff;
  border-radius: 10px;
  padding: 9px 12px;
  font: inherit;
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.05s ease, background 0.15s ease;
}
.mb-btn:active {
  transform: scale(0.98);
}
.mb-btn:disabled {
  opacity: 0.55;
  cursor: wait;
}
.mb-btn.primary {
  background: var(--mb-green-dark);
  border-color: var(--mb-green-dark);
}
.mb-btn.secondary,
.mb-btn.ghost {
  background: #edf2ef;
  color: var(--mb-green-dark);
  border-color: var(--mb-line);
}
.mb-btn.small {
  min-height: 36px;
  padding: 6px 12px;
  font-size: 12.5px;
  border-radius: 8px;
}
.mb-btn.ghost {
  min-height: 38px;
  padding: 7px 14px;
  white-space: nowrap;
}
.mb-message {
  margin: 12px 0 0;
  padding: 10px 12px;
  border-radius: 10px;
  background: #eef6f1;
  border: 1px solid #b9dcc7;
  color: var(--mb-green-dark);
  font-size: 13px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.mb-message.error {
  background: #fdeaea;
  border-color: #e6b8b6;
  color: var(--mb-danger);
}
.mb-modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgb(15 30 25 / 45%);
  display: grid;
  place-items: center;
  padding: 16px;
  z-index: 60;
}
.mb-modal {
  width: min(480px, 100%);
  max-height: 90dvh;
  overflow-y: auto;
  background: #fff;
  border-radius: 16px;
  padding: 20px;
  box-shadow: 0 24px 60px rgb(12 32 26 / 28%);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.mb-modal h3 {
  margin: 0;
  font-size: 18px;
  color: var(--mb-green-dark);
}
.mb-modal-context {
  margin: 0;
  font-size: 12.5px;
  color: var(--mb-muted);
}
.mb-field {
  display: grid;
  gap: 5px;
  font-size: 13px;
  font-weight: 600;
}
.mb-field input,
.mb-field select {
  width: 100%;
  border: 1px solid #9eafa4;
  border-radius: 8px;
  padding: 9px 10px;
  font: inherit;
  font-weight: 400;
  background: #fff;
  color: var(--mb-ink);
}
.mb-check {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 13px;
  font-weight: 600;
}
.mb-check input {
  width: 18px;
  height: 18px;
}
.mb-modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 4px;
}
:focus-visible {
  outline: 3px solid #ab6e29;
  outline-offset: 2px;
}
@media (max-width: 640px) {
  .mb-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .mb-metrics {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .mb-btn-grid {
    grid-template-columns: 1fr;
  }
  .mb-return-item,
  .mb-reschedule-item {
    flex-direction: column;
  }
  .mb-item-actions {
    justify-content: stretch;
  }
  .mb-item-actions .mb-btn {
    flex: 1;
  }
  .mb-timeline li {
    grid-template-columns: 64px 46px 1fr;
    gap: 6px;
  }
  .mb-head {
    flex-direction: column;
  }
}
</style>

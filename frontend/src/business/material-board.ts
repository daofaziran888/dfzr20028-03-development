/**
 * 复壮工程 · 现场材料领用板（领料板）领域引擎。
 *
 * 业务主线（木料库 M7 唯一一袋）：
 * 1. 按复壮措施维护本周额度 / 周预留 / 补救单需求；
 * 2. 申请号只代表需求登记，不锁定库存；手机签收是本机凭证，延迟回传期间不构成出库；
 * 3. 仓门扫描袋码是唯一权威放行点：同一袋码最多放行一次，两组不可能都领走 M7；
 * 4. 放行后的数量必须能落到「树下施用」与「余料退回（凭养护记录交回）」；
 * 5. 库管可拆甲组周预留应急发给乙组，或守住甲组份额；被拆 / 冲突 / 放弃的一方进入本周补排。
 *
 * 数据持久化在 localStorage 的独立键里（与通用模块台账同浏览器、同站点），
 * 养护记录复用 data/local-store 的 `maintain` 模块，余料退回必须关联养护记录。
 */
import { listRows, saveRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

export const BOARD_STORAGE_KEY = 'ancient-tree-patrol:material-board:v1'
export const WAREHOUSE_CODE = 'WH-WOOD'
export const WAREHOUSE_NAME = '木料库'
export const GATE_CODE = 'GATE-01'
export const M7_CODE = 'M7'

/* ------------------------------------------------------------------ 类型 */

export type GroupId = string

export interface WorkGroup {
  id: GroupId
  name: string
  leader: string
  site: string
}

export interface Material {
  code: string
  name: string
  unit: string
  /** 按袋/件逐码跟踪的物料（M7 整袋） */
  bagged?: boolean
  /** 当前库房在库数量（随仓门放行 / 余料退回变动） */
  stockQty: number
}

export type BagStatus = '在库' | '已放行' | '余料在库'

export interface Bag {
  code: string
  materialCode: string
  status: BagStatus
  /** 当前归属组（周预留或库管拆配后写入） */
  earmarkGroup?: GroupId
  releaseId?: string
  note?: string
}

export type KeeperDecision = '待定' | '拆预留' | '守份额'

export interface MeasureQuota {
  id: string
  weekKey: string
  measureCode: string
  measure: string
  treeCode: string
  groupId: GroupId
  materialCode: string
  /** 本周常规额度；应急补救措施为 0，需求挂在 remedialId 上 */
  quota: number
  emergency?: boolean
  remedialId?: string
  note?: string
}

export type ReservationStatus = '有效' | '已装车' | '已拆改' | '已取消'

export interface Reservation {
  id: string
  weekKey: string
  groupId: GroupId
  materialCode: string
  qty: number
  bagCode?: string
  quotaId?: string
  status: ReservationStatus
  createdAt: string
  note?: string
}

export interface RemedialOrder {
  id: string
  weekKey: string
  groupId: GroupId
  treeCode: string
  measure: string
  materialCode: string
  qty: number
  reason: string
  orderNo: string
  receivedAt: string
  decision: KeeperDecision
  decidedBy?: string
  decidedAt?: string
}

export type RequisitionStatus = '已申请' | '已签收' | '已放行' | '已放弃' | '已拒绝'

export interface Requisition {
  id: string
  /** 申请号，例如 SQ2026W50-001；只拿到申请号不锁库存 */
  applicationNo: string
  weekKey: string
  groupId: GroupId
  measureCode: string
  materialCode: string
  qty: number
  source: '周预留' | '补救单' | '临时'
  reservationId?: string
  remedialId?: string
  status: RequisitionStatus
  signer?: string
  createdAt: string
  updatedAt: string
}

export type ReceiptSyncState = 'pending' | 'synced' | 'conflict'

export interface Receipt {
  id: string
  receiptNo: string
  requisitionId?: string
  applicationNo?: string
  groupId: GroupId
  materialCode: string
  bagCode?: string
  qty: number
  signer: string
  deviceId: string
  signedAt: string
  /** pending = 手机已签收但延迟回传，尚未进入对账 */
  syncState: ReceiptSyncState
  syncedAt?: string
  conflictReason?: string
  matchedReleaseId?: string
}

export interface GateRelease {
  id: string
  releaseNo: string
  weekKey: string
  bagCode: string
  materialCode: string
  qty: number
  groupId: GroupId
  requisitionId?: string
  receiptId?: string
  gate: string
  operator: string
  scannedAt: string
  truckNo?: string
  loaded: boolean
}

export interface TreeUsage {
  id: string
  releaseId: string
  treeCode: string
  measureCode: string
  qtyUsed: number
  applicator: string
  appliedAt: string
  maintainRecordId?: number
}

export interface LeftoverReturn {
  id: string
  returnNo: string
  releaseId: string
  materialCode: string
  bagCode?: string
  qtyReturned: number
  /** 余料交回必须关联养护记录（maintain 模块行 id） */
  maintainRecordId: number
  keeper: string
  returnedAt: string
  note?: string
}

export type RescheduleReason = '预留被拆' | '签收冲突' | '申请放弃' | '应急被拒' | '未放行离开'

export interface RescheduleItem {
  id: string
  weekKey: string
  groupId: GroupId
  groupName: string
  measureCode: string
  measure: string
  materialCode: string
  materialName: string
  qty: number
  reason: RescheduleReason
  detail: string
  status: '待补排' | '已补排'
  createdAt: string
}

export interface BoardEvent {
  id: string
  at: string
  type: '申请' | '签收' | '回传' | '放行' | '施用' | '退回' | '裁定' | '补排' | '基础'
  message: string
  actor?: string
}

export interface BoardState {
  version: number
  weekKey: string
  warehouse: { code: string; name: string; gate: string }
  keeper: string
  groups: WorkGroup[]
  materials: Material[]
  bags: Bag[]
  quotas: MeasureQuota[]
  reservations: Reservation[]
  remedialOrders: RemedialOrder[]
  requisitions: Requisition[]
  receipts: Receipt[]
  releases: GateRelease[]
  usages: TreeUsage[]
  returns: LeftoverReturn[]
  reschedules: RescheduleItem[]
  events: BoardEvent[]
  seq: number
}

export interface BoardResult<T = undefined> {
  ok: boolean
  code?: string
  message: string
  data?: T
}

export interface MeasureBoardRow {
  rowId: string
  measureCode: string
  measure: string
  treeCode: string
  groupId: GroupId
  groupName: string
  materialCode: string
  materialName: string
  unit: string
  weekKey: string
  /** 本周额度 */
  quota: number
  /** 补救单应急需求量（不占常规额度） */
  emergencyDemand: number
  decision: KeeperDecision
  /** 有效周预留（尚未装车） */
  reserved: number
  /** 本周可领：当前能在仓门扫走的数量（有效预留 + 剩余额度中受在库约束的部分） */
  available: number
  /** 装车量：仓门实际放行 */
  loaded: number
  /** 树下施用量（养护记录核销） */
  applied: number
  /** 余料已退回量 */
  returned: number
  /** 已施用但尚未交回的余料（需要找养护记录交回） */
  pendingReturn: number
  /** 已放行但还没登记树下施用的数量 */
  awaitingApply: number
  stockOnHand: number
  pickableBagCodes: string[]
  alerts: string[]
  flowBalanced: boolean
}

export interface PendingReturnItem {
  releaseId: string
  releaseNo: string
  bagCode?: string
  materialCode: string
  materialName: string
  unit: string
  groupId: GroupId
  groupName: string
  treeCode: string
  measureCode: string
  measure: string
  releasedQty: number
  appliedQty: number
  returnedQty: number
  pendingQty: number
  maintainRecordId?: number
  maintainRecord: { id: number; date: string; treeCode: string; content: string; materials: string } | null
  hint: string
}

export interface ReleaseFlow {
  release: GateRelease
  groupName: string
  measureCode: string
  measure: string
  treeCode: string
  usedQty: number
  returnedQty: number
  awaitingApply: number
  pendingReturn: number
  maintainRecordIds: number[]
}

export interface ReconciliationCheck {
  key: string
  label: string
  ok: boolean
  detail: string
}

export interface ReconciliationReport {
  ok: boolean
  checks: ReconciliationCheck[]
  issues: string[]
}

export interface NextClaimant {
  canTake: boolean
  bagCode?: string
  qty?: number
  groupId?: GroupId
  groupName?: string
  source: '周预留' | '应急批准' | '申请队列' | '在库无主' | '无库存'
  refId?: string
  message: string
}

export interface BoardSummary {
  measureRows: number
  m7PickableBags: number
  m7Loaded: number
  pendingReturnCount: number
  pendingReturnKinds: number
  rescheduleCount: number
  conflictCount: number
  pendingReceiptCount: number
}

export interface BoardView {
  weekKey: string
  weekLabel: string
  weekRange: string
  warehouseName: string
  gate: string
  keeper: string
  rows: MeasureBoardRow[]
  flows: ReleaseFlow[]
  pendingReturns: PendingReturnItem[]
  reschedules: RescheduleItem[]
  conflicts: Receipt[]
  pendingReceipts: Receipt[]
  timeline: BoardEvent[]
  nextClaimant: NextClaimant
  summary: BoardSummary
  reconciliation: ReconciliationReport
}

/* ------------------------------------------------------------------ 周历 */

export function isoWeekKey(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`
}

export function isoWeekNumber(date: Date = new Date()): number {
  return Number(isoWeekKey(date).split('-W')[1])
}

export function weekRangeLabel(date: Date = new Date()): string {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  const fmt = (x: Date) => `${x.getMonth() + 1}/${x.getDate()}`
  return `${fmt(monday)}–${fmt(sunday)}`
}

export function weekLabel(date: Date = new Date()): string {
  return `${date.getFullYear()}年第${isoWeekNumber(date)}周`
}

/** 某周 M7 整袋的扫码袋码，例如 2026-W50 -> M7-BAG-W50-01。 */
export function m7BagCode(weekKey: string, seq = 1): string {
  const week = weekKey.includes('-W') ? weekKey.split('-')[1] : weekKey
  return `${M7_CODE}-BAG-${week}-${String(seq).padStart(2, '0')}`
}

export function formatQty(value: number): string {
  const rounded = round3(value)
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
}

export function formatTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000
}

function nowIso(): string {
  return new Date().toISOString()
}

/* ------------------------------------------------------------------ 种子 */

function hoursAgoIso(now: Date, hours: number): string {
  return new Date(now.getTime() - hours * 3_600_000).toISOString()
}

function daysAgoDate(now: Date, days: number): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  d.setDate(d.getDate() - days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function buildSeed(now: Date): BoardState {
  const weekKey = isoWeekKey(now)
  const compactWeek = weekKey.replace('-', '')
  const bagFirst = m7BagCode(weekKey, 0) // 本周早前已放行的一袋
  const bagLast = m7BagCode(weekKey, 1) // 木料库仅剩的一袋（甲组周预留）
  const t = (h: number) => hoursAgoIso(now, h)

  const state: BoardState = {
    version: 1,
    weekKey,
    warehouse: { code: WAREHOUSE_CODE, name: WAREHOUSE_NAME, gate: GATE_CODE },
    keeper: '库管·周师傅',
    groups: [
      { id: 'A', name: '甲组（潭柘寺复壮班）', leader: '王建国', site: 'TREE-001 银杏' },
      { id: 'B', name: '乙组（景山应急班）', leader: '李明辉', site: 'TREE-002 国槐' },
      { id: 'C', name: '丙组（土壤养护班）', leader: '张土壤', site: 'TREE-003 侧柏' },
    ],
    materials: [
      { code: 'M7', name: 'M7根系复壮营养袋', unit: '袋', bagged: true, stockQty: 1 },
      { code: 'YF-01', name: '腐熟有机肥', unit: '袋', stockQty: 6 },
      { code: 'ZCH-01', name: '杉木支撑杆', unit: '根', stockQty: 8 },
      { code: 'XB-01', name: '环保树洞修补剂', unit: '桶', stockQty: 1 },
      { code: 'SW-01', name: '管氏肿腿蜂菌盒', unit: '盒', stockQty: 5 },
    ],
    bags: [
      {
        code: bagFirst,
        materialCode: 'M7',
        status: '已放行',
        earmarkGroup: 'A',
        releaseId: 'REL-SEED-M7-00',
        note: '本周首袋，已装车并树下施用',
      },
      {
        code: bagLast,
        materialCode: 'M7',
        status: '在库',
        earmarkGroup: 'A',
        note: '木料库仅剩的一袋 M7；甲组周预留，尚未装车',
      },
    ],
    quotas: [
      {
        id: `Q-${weekKey}-ROOT`,
        weekKey,
        measureCode: 'MS-ROOT',
        measure: '根系复壮',
        treeCode: 'TREE-001',
        groupId: 'A',
        materialCode: 'M7',
        quota: 2,
        note: 'M7 按根系复壮措施下达本周额度 2 袋',
      },
      {
        id: `Q-${weekKey}-REM`,
        weekKey,
        measureCode: 'MS-REM',
        measure: '根系急救补救',
        treeCode: 'TREE-002',
        groupId: 'B',
        materialCode: 'M7',
        quota: 0,
        emergency: true,
        remedialId: `REM-B-${weekKey}`,
        note: '乙组补救单应急需求 1 袋，不占常规周额度；库管可拆甲组周预留或守住甲份额',
      },
      {
        id: `Q-${weekKey}-SOIL`,
        weekKey,
        measureCode: 'MS-SOIL',
        measure: '树穴土壤改良',
        treeCode: 'TREE-003',
        groupId: 'C',
        materialCode: 'YF-01',
        quota: 4,
      },
      {
        id: `Q-${weekKey}-SUPPORT`,
        weekKey,
        measureCode: 'MS-SUPPORT',
        measure: '树冠支撑加固',
        treeCode: 'TREE-002',
        groupId: 'B',
        materialCode: 'ZCH-01',
        quota: 20,
      },
      {
        id: `Q-${weekKey}-CAVITY`,
        weekKey,
        measureCode: 'MS-CAVITY',
        measure: '树洞修补',
        treeCode: 'TREE-001',
        groupId: 'A',
        materialCode: 'XB-01',
        quota: 2,
      },
      {
        id: `Q-${weekKey}-BIO`,
        weekKey,
        measureCode: 'MS-BIO',
        measure: '病虫害生物防治',
        treeCode: 'TREE-002',
        groupId: 'B',
        materialCode: 'SW-01',
        quota: 4,
      },
    ],
    reservations: [
      {
        id: `RSV-A-${weekKey}-01`,
        weekKey,
        groupId: 'A',
        materialCode: 'M7',
        qty: 1,
        bagCode: bagFirst,
        quotaId: `Q-${weekKey}-ROOT`,
        status: '已装车',
        createdAt: t(30),
        note: '本周首袋周预留，已仓门放行装车',
      },
      {
        id: `RSV-A-${weekKey}-02`,
        weekKey,
        groupId: 'A',
        materialCode: 'M7',
        qty: 1,
        bagCode: bagLast,
        quotaId: `Q-${weekKey}-ROOT`,
        status: '有效',
        createdAt: t(5),
        note: '甲组尚未装车的周预留，对应木料库最后一袋 M7',
      },
    ],
    remedialOrders: [
      {
        id: `REM-B-${weekKey}`,
        weekKey,
        groupId: 'B',
        treeCode: 'TREE-002',
        measure: '根系急救补救',
        materialCode: 'M7',
        qty: 1,
        orderNo: `BJ-${compactWeek}-07`,
        reason: '国槐 TREE-002 根系暴露、槐尺蠖危害后树势衰弱，持补救单申请 M7 应急 1 袋',
        receivedAt: t(2),
        decision: '待定',
      },
    ],
    requisitions: [],
    receipts: [],
    releases: [
      {
        id: 'REL-SEED-M7-00',
        releaseNo: `PM${compactWeek}-01`,
        weekKey,
        bagCode: bagFirst,
        materialCode: 'M7',
        qty: 1,
        groupId: 'A',
        gate: GATE_CODE,
        operator: WAREHOUSE_KEEPER,
        scannedAt: t(26),
        truckNo: '京A·复壮01',
        loaded: true,
      },
      {
        id: 'REL-SEED-YF-01',
        releaseNo: `PM${compactWeek}-02`,
        weekKey,
        bagCode: '',
        materialCode: 'YF-01',
        qty: 2,
        groupId: 'C',
        gate: GATE_CODE,
        operator: WAREHOUSE_KEEPER,
        scannedAt: t(10),
        truckNo: '京A·养护03',
        loaded: true,
      },
      {
        id: 'REL-SEED-ZCH-01',
        releaseNo: `PM${compactWeek}-03`,
        weekKey,
        bagCode: '',
        materialCode: 'ZCH-01',
        qty: 12,
        groupId: 'B',
        gate: GATE_CODE,
        operator: WAREHOUSE_KEEPER,
        scannedAt: t(8),
        truckNo: '京A·支撑02',
        loaded: true,
      },
      {
        id: 'REL-SEED-XB-01',
        releaseNo: `PM${compactWeek}-04`,
        weekKey,
        bagCode: '',
        materialCode: 'XB-01',
        qty: 1,
        groupId: 'A',
        gate: GATE_CODE,
        operator: WAREHOUSE_KEEPER,
        scannedAt: t(6),
        loaded: true,
      },
      {
        id: 'REL-SEED-SW-01',
        releaseNo: `PM${compactWeek}-05`,
        weekKey,
        bagCode: '',
        materialCode: 'SW-01',
        qty: 2,
        groupId: 'B',
        gate: GATE_CODE,
        operator: WAREHOUSE_KEEPER,
        scannedAt: t(4),
        loaded: true,
      },
    ],
    usages: [
      {
        id: 'USE-SEED-M7-00',
        releaseId: 'REL-SEED-M7-00',
        treeCode: 'TREE-001',
        measureCode: 'MS-ROOT',
        qtyUsed: 1,
        applicator: '王建国',
        appliedAt: t(20),
        maintainRecordId: 2,
      },
      {
        id: 'USE-SEED-YF-01',
        releaseId: 'REL-SEED-YF-01',
        treeCode: 'TREE-003',
        measureCode: 'MS-SOIL',
        qtyUsed: 1.5,
        applicator: '张土壤',
        appliedAt: t(7),
        maintainRecordId: 3,
      },
      {
        id: 'USE-SEED-ZCH-01',
        releaseId: 'REL-SEED-ZCH-01',
        treeCode: 'TREE-002',
        measureCode: 'MS-SUPPORT',
        qtyUsed: 12,
        applicator: '李明辉',
        appliedAt: t(6),
      },
      {
        id: 'USE-SEED-XB-01',
        releaseId: 'REL-SEED-XB-01',
        treeCode: 'TREE-001',
        measureCode: 'MS-CAVITY',
        qtyUsed: 1,
        applicator: '王建国',
        appliedAt: t(5),
      },
      {
        id: 'USE-SEED-SW-01',
        releaseId: 'REL-SEED-SW-01',
        treeCode: 'TREE-002',
        measureCode: 'MS-BIO',
        qtyUsed: 2,
        applicator: '李明辉',
        appliedAt: t(3),
      },
    ],
    returns: [],
    reschedules: [],
    events: [
      { id: 'EVT-SEED-1', at: t(32), type: '基础', message: `${weekLabel(now)}领料板已按复壮措施下达额度，数据来自复壮方案与本周用料计划`, actor: WAREHOUSE_KEEPER },
      { id: 'EVT-SEED-2', at: t(26), type: '放行', message: `甲组首袋 M7（${bagFirst}）仓门扫描放行并装车（${'京A·复壮01'}）`, actor: WAREHOUSE_KEEPER },
      { id: 'EVT-SEED-3', at: t(20), type: '施用', message: `甲组在 TREE-001 银杏树下施用 M7 一袋，关联养护记录 #2`, actor: '王建国' },
      { id: 'EVT-SEED-4', at: t(10), type: '放行', message: `丙组领取腐熟有机肥 2 袋装车，树下施用 1.5 袋，余料 0.5 袋待凭养护记录 #3 交回`, actor: WAREHOUSE_KEEPER },
      { id: 'EVT-SEED-5', at: t(5), type: '基础', message: `甲组第二袋 M7（${bagLast}）形成周预留，袋在木料库但尚未装车`, actor: WAREHOUSE_KEEPER },
      { id: 'EVT-SEED-6', at: t(2), type: '申请', message: `乙组持补救单 ${`BJ-${compactWeek}-07`} 到库，申请 M7 应急 1 袋，等待库管裁定`, actor: '李明辉' },
    ],
    seq: 1000,
  }
  return state
}

const WAREHOUSE_KEEPER = '库管·周师傅'

/* ------------------------------------------------------------------ 存储 */

let cache: BoardState | null = null

function cloneState(state: BoardState): BoardState {
  return JSON.parse(JSON.stringify(state)) as BoardState
}

function readStorage(): BoardState {
  const fallback = buildSeed(new Date())
  if (typeof window === 'undefined' || !window.localStorage) return fallback
  const raw = window.localStorage.getItem(BOARD_STORAGE_KEY)
  if (!raw) {
    try {
      window.localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify(fallback))
    } catch {
      /* 存储不可用时退化为内存态 */
    }
    return fallback
  }
  try {
    return JSON.parse(raw) as BoardState
  } catch {
    try {
      window.localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify(fallback))
    } catch {
      /* ignore */
    }
    return fallback
  }
}

/** 读取当前领料板台账（单例缓存，动作函数会落盘）。 */
export function loadBoard(): BoardState {
  if (cache === null) cache = readStorage()
  return cache
}

/** 直接读取台账快照（测试 / 调试用）。 */
export function getBoardState(): BoardState {
  return loadBoard()
}

function persist(state: BoardState): void {
  cache = state
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify(state))
    } catch {
      /* 配额满或隐私模式：内存态仍可完成本次操作 */
    }
  }
}

/** 恢复本周演示初始数据。 */
export function resetMaterialBoard(now: Date = new Date()): BoardState {
  const seed = buildSeed(now)
  persist(seed)
  return cloneState(seed)
}

export function boardStorageKey(): string {
  return BOARD_STORAGE_KEY
}

/* ------------------------------------------------------------------ 小工具 */

function genId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function nextNo(state: BoardState, prefix: string, existing: string[], pad = 3): string {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  let max = 0
  for (const code of existing) {
    const match = code.match(new RegExp(`${escaped}-(\\d+)$`))
    if (match) max = Math.max(max, Number(match[1]))
  }
  const n = max + 1
  const code = `${prefix}-${String(n).padStart(pad, '0')}`
  const used = new Set(existing)
  if (!used.has(code)) return code
  let fallback = n + 1
  while (used.has(`${prefix}-${String(fallback).padStart(pad, '0')}`)) fallback += 1
  return `${prefix}-${String(fallback).padStart(pad, '0')}`
}

function pushEvent(state: BoardState, type: BoardEvent['type'], message: string, actor?: string): BoardEvent {
  const event: BoardEvent = { id: genId('EVT'), at: nowIso(), type, message, actor }
  state.events.unshift(event)
  return event
}

function groupName(state: BoardState, groupId?: GroupId): string {
  if (!groupId) return '未知班组'
  return state.groups.find((g) => g.id === groupId)?.name ?? groupId
}

function materialName(state: BoardState, code: string): string {
  return state.materials.find((m) => m.code === code)?.name ?? code
}

function fail<T = undefined>(code: string, message: string, data?: T): BoardResult<T> {
  return { ok: false, code, message, data }
}

function ok<T>(message: string, data?: T): BoardResult<T> {
  return { ok: true, message, data }
}

function addReschedule(
  state: BoardState,
  input: { groupId: GroupId; measureCode: string; measure: string; materialCode: string; qty: number; reason: RescheduleReason; detail: string },
): RescheduleItem {
  const item: RescheduleItem = {
    id: genId('RSH'),
    weekKey: state.weekKey,
    groupId: input.groupId,
    groupName: groupName(state, input.groupId),
    measureCode: input.measureCode,
    measure: input.measure,
    materialCode: input.materialCode,
    materialName: materialName(state, input.materialCode),
    qty: input.qty,
    reason: input.reason,
    detail: input.detail,
    status: '待补排',
    createdAt: nowIso(),
  }
  state.reschedules.unshift(item)
  pushEvent(state, '补排', `补排任务：${item.groupName}「${item.measure}」${input.reason}，需补排 ${formatQty(input.qty)}${state.materials.find((m) => m.code === input.materialCode)?.unit ?? ''} ${input.materialCode}`, input.groupId)
  return item
}

function findRemedial(state: BoardState, input: { remedialId?: string; groupId?: GroupId; materialCode?: string }): RemedialOrder | undefined {
  if (input.remedialId) return state.remedialOrders.find((r) => r.id === input.remedialId)
  return state.remedialOrders
    .filter((r) => (input.groupId ? r.groupId === input.groupId : true) && (input.materialCode ? r.materialCode === input.materialCode : true))
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))[0]
}

function findQuota(state: BoardState, groupId: GroupId, materialCode: string): MeasureQuota | undefined {
  return state.quotas.find((q) => q.weekKey === state.weekKey && q.groupId === groupId && q.materialCode === materialCode)
}

function resolveRequisition(
  state: BoardState,
  input: { requisitionId?: string; applicationNo?: string },
): Requisition | undefined {
  if (input.requisitionId) return state.requisitions.find((r) => r.id === input.requisitionId)
  if (input.applicationNo) return state.requisitions.find((r) => r.applicationNo === input.applicationNo)
  return undefined
}

/* ------------------------------------------------------------------ 养护记录联动 */

/** 读取养护记录，可按树木编号 / 材料关键词过滤，供余料交回选择。 */
export function listMaintainCandidates(treeCode?: string, materialKeyword?: string): EntryRow[] {
  return listRows('maintain').filter((row) => {
    if (treeCode && String(row['树木编号'] ?? '') !== treeCode) return false
    if (materialKeyword && !String(row['使用材料'] ?? '').includes(materialKeyword) && !String(row['养护内容'] ?? '').includes(materialKeyword)) {
      return false
    }
    return true
  })
}

/** 从领料板直接生成一条养护记录（余料交回前「找养护记录」）。 */
export function createMaintainRecord(input: {
  treeCode: string
  content: string
  materials: string
  operator?: string
  date?: string
}): number {
  const rows = listRows('maintain')
  const id = Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1
  const today = new Date()
  const date = input.date ?? `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const entry: EntryRow = {
    id,
    status: '已确认',
    pending: false,
    abnormal: false,
    '树木编号': input.treeCode,
    '养护日期': date,
    '养护内容': input.content,
    '养护人员': input.operator ?? '现场养护组',
    '使用材料': input.materials,
    '工时': '',
    '备注': '由复壮领料板余料交回联动生成',
  }
  saveRows('maintain', [...rows, entry])
  return id
}

function maintainBrief(id: number): PendingReturnItem['maintainRecord'] {
  const row = listRows('maintain').find((r) => Number(r.id) === id)
  if (!row) return null
  return {
    id,
    date: String(row['养护日期'] ?? ''),
    treeCode: String(row['树木编号'] ?? ''),
    content: String(row['养护内容'] ?? ''),
    materials: String(row['使用材料'] ?? ''),
  }
}

/* ------------------------------------------------------------------ 动作：申请号 */

export interface CreateRequisitionInput {
  groupId: GroupId
  measureCode: string
  materialCode: string
  qty?: number
  source?: Requisition['source']
  remedialId?: string
  reservationId?: string
  signer?: string
}

/**
 * 开具领料申请并发放申请号。
 * 注意：申请号只登记需求，不预占库存、不构成放行；离开现场未扫描则下一组仍可取袋。
 */
export function createRequisition(input: CreateRequisitionInput): BoardResult<Requisition> {
  const state = loadBoard()
  const group = state.groups.find((g) => g.id === input.groupId)
  if (!group) return fail('GROUP_NOT_FOUND', `班组 ${input.groupId} 不在领料板台账中`)
  const material = state.materials.find((m) => m.code === input.materialCode)
  if (!material) return fail('MATERIAL_NOT_FOUND', `物料 ${input.materialCode} 不在木料库台账中`)
  const quota = state.quotas.find((q) => q.measureCode === input.measureCode && q.materialCode === input.materialCode)
  if (!quota) return fail('MEASURE_NOT_FOUND', `措施 ${input.measureCode} 未在本周领料板登记额度`)
  const qty = round3(input.qty ?? 1)
  if (qty <= 0) return fail('BAD_QTY', '申请数量必须大于 0')

  const compact = state.weekKey.replace('-', '')
  const applicationNo = nextNo(
    state,
    `SQ${compact}`,
    state.requisitions.map((r) => r.applicationNo),
  )
  const now = nowIso()
  const requisition: Requisition = {
    id: genId('REQ'),
    applicationNo,
    weekKey: state.weekKey,
    groupId: input.groupId,
    measureCode: input.measureCode,
    materialCode: input.materialCode,
    qty,
    source: input.source ?? '临时',
    remedialId: input.remedialId,
    reservationId: input.reservationId,
    status: '已申请',
    signer: input.signer,
    createdAt: now,
    updatedAt: now,
  }
  state.requisitions.push(requisition)
  pushEvent(
    state,
    '申请',
    `${group.name}就「${quota.measure}」申请 ${material.name} ${formatQty(qty)}${material.unit}，申请号 ${applicationNo} 已发放（申请号不锁库存，以仓门扫描放行为准）`,
    group.leader,
  )
  persist(state)
  return ok(`已生成申请号 ${applicationNo}；该号只代表需求，未放行前不占用 M7 袋。`, requisition)
}

/** 持申请号离开现场、未完成仓门放行：申请作废并生成该组本周补排任务。 */
export function abandonRequisition(
  applicationNoOrId: string,
  reason = '仅取得申请号即离开现场，未在仓门扫描取袋',
): BoardResult<Requisition> {
  const state = loadBoard()
  const req =
    state.requisitions.find((r) => r.applicationNo === applicationNoOrId) ??
    state.requisitions.find((r) => r.id === applicationNoOrId)
  if (!req) return fail('REQUISITION_NOT_FOUND', `找不到申请 ${applicationNoOrId}`)
  if (req.status === '已放行') return fail('ALREADY_RELEASED', `申请 ${req.applicationNo} 已仓门放行，不能按放弃处理`)
  if (req.status === '已放弃') return ok(`申请 ${req.applicationNo} 已是放弃状态`, req)
  req.status = '已放弃'
  req.updatedAt = nowIso()
  const quota = state.quotas.find((q) => q.measureCode === req.measureCode && q.materialCode === req.materialCode)
  addReschedule(state, {
    groupId: req.groupId,
    measureCode: req.measureCode,
    measure: quota?.measure ?? req.measureCode,
    materialCode: req.materialCode,
    qty: req.qty,
    reason: '申请放弃',
    detail: `${groupName(state, req.groupId)}持申请号 ${req.applicationNo} 离开现场且未完成仓门放行（${reason}）；下一组可继续取袋，该组本周用料需补排`,
  })
  pushEvent(state, '申请', `申请 ${req.applicationNo} 被放弃：${reason}；库存袋未被锁定`, groupName(state, req.groupId))
  persist(state)
  return ok(`申请 ${req.applicationNo} 已标记离开；M7 袋仍在库，下一组可扫描取袋，${groupName(state, req.groupId)}需补排本周用料。`, req)
}

/* ------------------------------------------------------------------ 动作：手机签收 / 延迟回传 */

export interface SignReceiptInput {
  requisitionId?: string
  applicationNo?: string
  groupId: GroupId
  materialCode: string
  bagCode?: string
  qty?: number
  signer?: string
  deviceId?: string
}

/**
 * 手机端签收：先写入本机签收凭证（syncState=pending），模拟「延迟手机回传」。
 * 签收不等同放行：不改动袋状态、不扣库存、不产生权威出库。
 */
export function signReceipt(input: SignReceiptInput): BoardResult<Receipt> {
  const state = loadBoard()
  const group = state.groups.find((g) => g.id === input.groupId)
  if (!group) return fail('GROUP_NOT_FOUND', `班组 ${input.groupId} 不存在`)
  const material = state.materials.find((m) => m.code === input.materialCode)
  if (!material) return fail('MATERIAL_NOT_FOUND', `物料 ${input.materialCode} 不存在`)
  if (input.bagCode && !state.bags.some((b) => b.code === input.bagCode && b.materialCode === input.materialCode)) {
    return fail('BAG_NOT_FOUND', `袋码 ${input.bagCode} 不在台账中`)
  }
  const req = resolveRequisition(state, input)
  const qty = round3(input.qty ?? (material.bagged && input.bagCode ? 1 : 1))
  const receiptNo = nextNo(
    state,
    `QS${state.weekKey.replace('-', '')}`,
    state.receipts.map((r) => r.receiptNo),
  )
  const receipt: Receipt = {
    id: genId('RCP'),
    receiptNo,
    requisitionId: req?.id,
    applicationNo: req?.applicationNo ?? input.applicationNo,
    groupId: input.groupId,
    materialCode: input.materialCode,
    bagCode: input.bagCode,
    qty,
    signer: input.signer ?? group.leader,
    deviceId: input.deviceId ?? `phone-${input.groupId.toLowerCase()}-01`,
    signedAt: nowIso(),
    syncState: 'pending',
  }
  state.receipts.push(receipt)
  if (req && req.status === '已申请') {
    req.status = '已签收'
    req.signer = receipt.signer
    req.updatedAt = receipt.signedAt
  }
  pushEvent(
    state,
    '签收',
    `${receipt.signer} 在手机上签收 ${material.name} ${formatQty(qty)}${material.unit}${input.bagCode ? `（袋码 ${input.bagCode}）` : ''}，凭证 ${receiptNo} 已暂存本机、等待延迟回传`,
    receipt.signer,
  )
  persist(state)
  return ok(`乙组手机签收已登记（凭证 ${receiptNo}），但回传队列未同步：签收不占袋，权威放行以仓门扫描为准。`, receipt)
}

export interface SyncReceiptResult {
  total: number
  synced: number
  conflict: number
  results: BoardResult<Receipt>[]
}

/**
 * 回传手机签收队列并与仓门放行对账。
 * 同一袋码已由别的组仓门扫描放行时，迟到的签收判为冲突并生成补排任务。
 */
export function syncReceipts(): SyncReceiptResult {
  const state = loadBoard()
  const pending = state.receipts
    .filter((r) => r.syncState === 'pending')
    .sort((a, b) => a.signedAt.localeCompare(b.signedAt))
  const results: BoardResult<Receipt>[] = []
  let synced = 0
  let conflict = 0

  for (const receipt of pending) {
    let match: GateRelease | undefined
    if (receipt.bagCode) match = state.releases.find((r) => r.bagCode === receipt.bagCode)
    if (!match && receipt.requisitionId) match = state.releases.find((r) => r.requisitionId === receipt.requisitionId)
    if (!match) {
      match = state.releases.find((r) => r.groupId === receipt.groupId && r.materialCode === receipt.materialCode)
    }
    receipt.syncedAt = nowIso()

    if (match && match.groupId !== receipt.groupId) {
      receipt.syncState = 'conflict'
      receipt.matchedReleaseId = match.id
      receipt.conflictReason = `签收袋码 ${receipt.bagCode ?? receipt.materialCode} 已由${groupName(state, match.groupId)}在仓门扫描放行（放行单 ${match.releaseNo}，${formatTime(match.scannedAt)}）；同一袋 M7 不能由两组领走`
      conflict += 1
      const quota = findQuota(state, receipt.groupId, receipt.materialCode)
      addReschedule(state, {
        groupId: receipt.groupId,
        measureCode: quota?.measureCode ?? 'MS-REM',
        measure: quota?.measure ?? '根系急救补救',
        materialCode: receipt.materialCode,
        qty: receipt.qty,
        reason: '签收冲突',
        detail: `${groupName(state, receipt.groupId)} 先在手机签收但延迟回传；回传时同一袋已由${groupName(state, match.groupId)}仓门扫描放行（${match.releaseNo}）。该组未取得 M7，本周用料需补排`,
      })
      pushEvent(state, '回传', `签收凭证 ${receipt.receiptNo} 回传对账冲突：${receipt.conflictReason}`, receipt.signer)
      results.push(fail('RECEIPT_CONFLICT', receipt.conflictReason, receipt))
    } else if (match) {
      receipt.syncState = 'synced'
      receipt.matchedReleaseId = match.id
      synced += 1
      pushEvent(state, '回传', `签收凭证 ${receipt.receiptNo} 回传并与放行单 ${match.releaseNo} 对账一致`, receipt.signer)
      results.push(ok(`签收 ${receipt.receiptNo} 回传一致`, receipt))
    } else {
      receipt.syncState = 'synced'
      synced += 1
      pushEvent(state, '回传', `签收凭证 ${receipt.receiptNo} 已回传；暂无仓门放行记录，等待扫描放行`, receipt.signer)
      results.push(ok(`签收 ${receipt.receiptNo} 已回传，尚未匹配到仓门放行`, receipt))
    }
  }

  persist(state)
  return { total: pending.length, synced, conflict, results }
}

/* ------------------------------------------------------------------ 动作：库管裁定 */

export interface DecideEmergencyInput {
  remedialId?: string
  groupId?: GroupId
  materialCode?: string
  /** 库管裁定：中文业务值或英文别名均可 */
  decision: '拆预留' | '守份额' | 'split' | 'hold'
  keeper?: string
}

/**
 * 库管对乙组补救单行使裁定权：
 * - split（拆预留）：把甲组有效周预留对应的在库袋改配给乙组，甲组进入补排；
 * - hold（守份额）：维持甲组份额，乙组应急单不予发放，乙组进入补排。
 */
export function decideEmergency(input: DecideEmergencyInput): BoardResult<{ remedialId: string; reassignedBagCode?: string; rescheduleId?: string }> {
  const state = loadBoard()
  const keeper = input.keeper ?? state.keeper
  const remedial = findRemedial(state, { remedialId: input.remedialId, groupId: input.groupId, materialCode: input.materialCode ?? M7_CODE })
  if (!remedial) return fail('REMEDIAL_NOT_FOUND', '找不到待裁定的补救单')
  if (remedial.decision !== '待定') {
    return fail('DECISION_EXISTS', `补救单 ${remedial.orderNo} 已裁定为「${remedial.decision}」，不能重复裁定`)
  }

  const decision: Exclude<KeeperDecision, '待定'> =
    input.decision === 'split' || input.decision === '拆预留' ? '拆预留' : '守份额'

  remedial.decision = decision
  remedial.decidedBy = keeper
  remedial.decidedAt = nowIso()
  const quota = state.quotas.find((q) => q.remedialId === remedial.id)

  if (decision === '守份额') {
    const item = addReschedule(state, {
      groupId: remedial.groupId,
      measureCode: quota?.measureCode ?? 'MS-REM',
      measure: remedial.measure,
      materialCode: remedial.materialCode,
      qty: remedial.qty,
      reason: '应急被拒',
      detail: `库管 ${keeper} 裁定守住甲组 M7 周预留份额，乙组补救单 ${remedial.orderNo}（${remedial.reason}）不予拆发；乙组本周 ${remedial.measure} 用料需补排`,
    })
    pushEvent(state, '裁定', `库管 ${keeper} 裁定：守住甲组份额，乙组补救单 ${remedial.orderNo} 暂不发放，转补排`, keeper)
    persist(state)
    return ok(`已守住甲组 M7 周预留份额；乙组 ${remedial.orderNo} 未获发放，需补排本周用料。`, { remedialId: remedial.id, rescheduleId: item.id })
  }

  // split：找一组同物料的有效周预留（优先甲组、且有在库袋码）
  const candidates = state.reservations
    .filter((r) => r.status === '有效' && r.materialCode === remedial.materialCode && r.qty >= remedial.qty)
    .sort((a, b) => {
      const aBag = a.bagCode ? state.bags.find((x) => x.code === a.bagCode && x.status === '在库') : undefined
      const bBag = b.bagCode ? state.bags.find((x) => x.code === b.bagCode && x.status === '在库') : undefined
      return Number(Boolean(bBag)) - Number(Boolean(aBag))
    })
  const source = candidates[0]
  if (!source) return fail('NO_RESERVATION_TO_SPLIT', `没有可拆的 ${remedial.materialCode} 有效周预留，无法应急发放`)

  source.status = '已拆改'
  const bag = source.bagCode ? state.bags.find((b) => b.code === source.bagCode) : undefined
  if (bag) bag.earmarkGroup = remedial.groupId

  const splitReservation: Reservation = {
    id: genId('RSV'),
    weekKey: state.weekKey,
    groupId: remedial.groupId,
    materialCode: remedial.materialCode,
    qty: remedial.qty,
    bagCode: source.bagCode,
    quotaId: quota?.id,
    status: '有效',
    createdAt: nowIso(),
    note: `库管拆 ${groupName(state, source.groupId)} 周预留 ${source.id} 应急转入补救单 ${remedial.orderNo}`,
  }
  state.reservations.push(splitReservation)

  const sourceQuota = state.quotas.find((q) => q.groupId === source.groupId && q.materialCode === remedial.materialCode)
  const item = addReschedule(state, {
    groupId: source.groupId,
    measureCode: sourceQuota?.measureCode ?? 'MS-ROOT',
    measure: sourceQuota?.measure ?? '根系复壮',
    materialCode: remedial.materialCode,
    qty: source.qty,
    reason: '预留被拆',
    detail: `库管 ${keeper} 拆 ${groupName(state, source.groupId)} 周预留 ${source.id}（${source.bagCode ? `袋 ${source.bagCode}` : `${formatQty(source.qty)}${materialName(state, remedial.materialCode)}`}）应急发给${groupName(state, remedial.groupId)}补救单 ${remedial.orderNo}；原措施本周用料需补排`,
  })
  pushEvent(
    state,
    '裁定',
    `库管 ${keeper} 裁定拆周预留应急发放：${source.bagCode ?? remedial.materialCode} 改配${groupName(state, remedial.groupId)}；${groupName(state, source.groupId)} 本周用料转补排`,
    keeper,
  )
  persist(state)
  return ok(
    `已拆 ${groupName(state, source.groupId)} 周预留应急给${groupName(state, remedial.groupId)}；该袋待乙组仓门扫描放行，${groupName(state, source.groupId)}需补排本周用料。`,
    { remedialId: remedial.id, reassignedBagCode: source.bagCode, rescheduleId: item.id },
  )
}

/* ------------------------------------------------------------------ 动作：仓门扫描放行（权威） */

export interface ScanGateInput {
  bagCode: string
  groupId: GroupId
  requisitionId?: string
  applicationNo?: string
  receiptId?: string
  gate?: string
  operator?: string
  truckNo?: string
  loaded?: boolean
}

/** 判断某组对某袋当前是否有放行权益（有效周预留 / 已批准的应急拆配）。 */
export function findEntitlement(state: BoardState, groupId: GroupId, materialCode: string, bagCode?: string): { kind: '周预留' | '应急批准'; refId: string } | null {
  const reservation = state.reservations.find(
    (r) => r.status === '有效' && r.groupId === groupId && r.materialCode === materialCode && (!bagCode || !r.bagCode || r.bagCode === bagCode),
  )
  if (reservation) return { kind: '周预留', refId: reservation.id }
  const remedial = state.remedialOrders.find((r) => r.decision === '拆预留' && r.groupId === groupId && r.materialCode === materialCode)
  if (remedial) return { kind: '应急批准', refId: remedial.id }
  return null
}

/**
 * 仓门扫描袋码放行：领料板可领数落到仓门实际放行的唯一权威动作。
 * 同一袋码已有放行记录时一律拒绝——两组不能都领走同一袋 M7。
 */
export function scanGateRelease(input: ScanGateInput): BoardResult<GateRelease> {
  const state = loadBoard()
  const bag = state.bags.find((b) => b.code === input.bagCode)
  if (!bag) return fail('BAG_NOT_FOUND', `扫描袋码 ${input.bagCode} 不在木料库台账中，不能放行`)

  const already = state.releases.find((r) => r.bagCode === bag.code)
  if (already) {
    return fail(
      'BAG_ALREADY_RELEASED',
      `袋 ${bag.code} 已由${groupName(state, already.groupId)}于 ${formatTime(already.scannedAt)} 在${already.gate}扫描放行（放行单 ${already.releaseNo}）。同一袋 M7 只能放行一次，${groupName(state, input.groupId)}不能再领。`,
      already,
    )
  }

  const entitlement = findEntitlement(state, input.groupId, bag.materialCode, bag.code)
  if (!entitlement) {
    if (bag.earmarkGroup && bag.earmarkGroup !== input.groupId) {
      return fail(
        'BAG_EARMARKED_OTHER',
        `袋 ${bag.code} 的周预留/应急归属是${groupName(state, bag.earmarkGroup)}；库管未改配前，${groupName(state, input.groupId)}扫描不予放行。`,
      )
    }
    return fail(
      'NO_ENTITLEMENT',
      `${groupName(state, input.groupId)}对 ${bag.code} 没有有效周预留或库管批准的应急发放；申请号与手机签收都不是仓门放行依据。`,
    )
  }

  const group = state.groups.find((g) => g.id === input.groupId)
  const material = state.materials.find((m) => m.code === bag.materialCode)
  const qty = material?.bagged ? 1 : 1
  const releaseNo = nextNo(
    state,
    `PM${state.weekKey.replace('-', '')}`,
    state.releases.map((r) => r.releaseNo),
    2,
  )
  const now = nowIso()
  const release: GateRelease = {
    id: genId('REL'),
    releaseNo,
    weekKey: state.weekKey,
    bagCode: bag.code,
    materialCode: bag.materialCode,
    qty,
    groupId: input.groupId,
    requisitionId: resolveRequisition(state, input)?.id,
    receiptId: input.receiptId,
    gate: input.gate ?? state.warehouse.gate,
    operator: input.operator ?? state.keeper,
    scannedAt: now,
    truckNo: input.truckNo,
    loaded: input.loaded !== false,
  }
  state.releases.push(release)

  bag.status = '已放行'
  bag.releaseId = release.id
  if (material) material.stockQty = round3(material.stockQty - release.qty)

  const reservation = state.reservations.find(
    (r) => r.status === '有效' && r.bagCode === bag.code && r.groupId === input.groupId,
  )
  if (reservation) reservation.status = '已装车'

  const req = resolveRequisition(state, input)
  if (req) {
    req.status = '已放行'
    req.updatedAt = now
  }
  if (input.receiptId) {
    const receipt = state.receipts.find((r) => r.id === input.receiptId)
    if (receipt) receipt.matchedReleaseId = release.id
  }

  pushEvent(
    state,
    '放行',
    `仓门扫描放行：${groupName(state, input.groupId)}扫走 ${bag.materialCode} 袋码 ${bag.code}（放行单 ${releaseNo}${input.truckNo ? `，装车 ${input.truckNo}` : ''}）；可领数同步核减`,
    release.operator,
  )
  persist(state)
  return ok(`仓门扫描成功：${bag.code} 已放行并计入${group?.name ?? input.groupId}装车量（${releaseNo}），该袋库存可领数归零。`, release)
}

/* ------------------------------------------------------------------ 动作：树下施用 / 余料退回 */

export interface RecordUsageInput {
  releaseId: string
  treeCode: string
  measureCode?: string
  qtyUsed: number
  applicator?: string
  maintainRecordId?: number
}

/** 登记树下施用（可关联养护记录）；用量不得超过该放行单数量。 */
export function recordTreeApplication(input: RecordUsageInput): BoardResult<TreeUsage> {
  const state = loadBoard()
  const release = state.releases.find((r) => r.id === input.releaseId)
  if (!release) return fail('RELEASE_NOT_FOUND', `放行单 ${input.releaseId} 不存在`)
  const qtyUsed = round3(input.qtyUsed)
  if (!(qtyUsed > 0)) return fail('BAD_QTY', '树下施用量必须大于 0')
  const used = round3(state.usages.filter((u) => u.releaseId === release.id).reduce((s, u) => s + u.qtyUsed, 0))
  if (round3(used + qtyUsed) > round3(release.qty) + 1e-6) {
    return fail('QTY_EXCEEDS_RELEASE', `累计施用 ${formatQty(used + qtyUsed)} 超过放行量 ${formatQty(release.qty)}`)
  }
  if (input.maintainRecordId != null) {
    const row = listRows('maintain').find((r) => Number(r.id) === Number(input.maintainRecordId))
    if (!row) return fail('MAINTAIN_NOT_FOUND', `养护记录 #${input.maintainRecordId} 不存在，请先在养护记录模块登记`)
  }
  const quota = findQuota(state, release.groupId, release.materialCode)
  const usage: TreeUsage = {
    id: genId('USE'),
    releaseId: release.id,
    treeCode: input.treeCode,
    measureCode: input.measureCode ?? quota?.measureCode ?? '',
    qtyUsed,
    applicator: input.applicator ?? state.groups.find((g) => g.id === release.groupId)?.leader ?? '现场养护人员',
    appliedAt: nowIso(),
    maintainRecordId: input.maintainRecordId,
  }
  state.usages.push(usage)
  pushEvent(
    state,
    '施用',
    `${usage.applicator}在 ${input.treeCode} 树下施用 ${materialName(state, release.materialCode)} ${formatQty(qtyUsed)}${state.materials.find((m) => m.code === release.materialCode)?.unit ?? ''}${input.maintainRecordId ? `，关联养护记录 #${input.maintainRecordId}` : '，尚未关联养护记录'}`,
    usage.applicator,
  )
  persist(state)
  const leftover = round3(release.qty - used - qtyUsed)
  return ok(
    leftover > 1e-6
      ? `已登记树下施用 ${formatQty(qtyUsed)}；该批尚有余料 ${formatQty(leftover)}，需凭养护记录交回木料库。`
      : `已登记树下施用 ${formatQty(qtyUsed)}，该放行单数量已全部施用闭环。`,
    usage,
  )
}

export interface ReturnLeftoverInput {
  releaseId: string
  qtyReturned: number
  /** 必须关联一条养护记录（可由 createMaintainRecord 新建） */
  maintainRecordId: number
  keeper?: string
  note?: string
}

/** 余料退回入库：必须找到/新建养护记录作为交回凭证。 */
export function returnLeftover(input: ReturnLeftoverInput): BoardResult<LeftoverReturn> {
  const state = loadBoard()
  const release = state.releases.find((r) => r.id === input.releaseId)
  if (!release) return fail('RELEASE_NOT_FOUND', `放行单 ${input.releaseId} 不存在`)
  if (input.maintainRecordId == null || Number.isNaN(Number(input.maintainRecordId))) {
    return fail('MAINTAIN_RECORD_REQUIRED', '余料退回必须关联一条养护记录：请选择已有养护记录，或在领料板上新建养护记录')
  }
  const maintain = listRows('maintain').find((r) => Number(r.id) === Number(input.maintainRecordId))
  if (!maintain) return fail('MAINTAIN_NOT_FOUND', `养护记录 #${input.maintainRecordId} 不存在`)

  const used = round3(state.usages.filter((u) => u.releaseId === release.id).reduce((s, u) => s + u.qtyUsed, 0))
  const returned = round3(state.returns.filter((x) => x.releaseId === release.id).reduce((s, x) => s + x.qtyReturned, 0))
  const pending = round3(release.qty - used - returned)
  const qtyReturned = round3(input.qtyReturned)
  if (!(qtyReturned > 0)) return fail('BAD_QTY', '退回数量必须大于 0')
  if (qtyReturned > pending + 1e-6) {
    return fail('RETURN_QTY_EXCEEDS', `可交回余料为 ${formatQty(pending)}，不能退回 ${formatQty(qtyReturned)}`)
  }

  const unit = state.materials.find((m) => m.code === release.materialCode)?.unit ?? ''
  const record: LeftoverReturn = {
    id: genId('RTN'),
    returnNo: nextNo(state, `TL${state.weekKey.replace('-', '')}`, state.returns.map((r) => r.returnNo)),
    releaseId: release.id,
    materialCode: release.materialCode,
    bagCode: release.bagCode || undefined,
    qtyReturned,
    maintainRecordId: Number(input.maintainRecordId),
    keeper: input.keeper ?? state.keeper,
    returnedAt: nowIso(),
    note: input.note,
  }
  state.returns.push(record)
  const material = state.materials.find((m) => m.code === release.materialCode)
  if (material) material.stockQty = round3(material.stockQty + qtyReturned)
  if (release.bagCode) {
    const bag = state.bags.find((b) => b.code === release.bagCode)
    if (bag && bag.status === '已放行') bag.status = '余料在库'
  }
  pushEvent(
    state,
    '退回',
    `余料退回：${materialName(state, release.materialCode)} ${formatQty(qtyReturned)}${unit} 凭养护记录 #${input.maintainRecordId}（${String(maintain['养护内容'] ?? '')}）交回木料库，退回单 ${record.returnNo}`,
    record.keeper,
  )
  persist(state)
  const remaining = round3(pending - qtyReturned)
  return ok(
    remaining > 1e-6
      ? `余料 ${formatQty(qtyReturned)}${unit} 已凭养护记录 #${input.maintainRecordId} 交回；仍有待退 ${formatQty(remaining)}${unit}。`
      : `余料已全部凭养护记录 #${input.maintainRecordId} 交回，仓门放行 → 树下施用 → 余料退回链路闭环。`,
    record,
  )
}

/** 标记补排任务完成（本周用料已补排）。 */
export function completeReschedule(id: string): BoardResult<RescheduleItem> {
  const state = loadBoard()
  const item = state.reschedules.find((r) => r.id === id)
  if (!item) return fail('RESCHEDULE_NOT_FOUND', `补排任务 ${id} 不存在`)
  item.status = '已补排'
  pushEvent(state, '补排', `${item.groupName}「${item.measure}」本周用料已完成补排`, item.groupName)
  persist(state)
  return ok(`补排任务 ${item.id} 已标记完成`, item)
}

/* ------------------------------------------------------------------ 查询：下一组取袋 / 补排 / 对账 */

/**
 * 查下一组能不能取袋：以在库整袋 + 有效周预留 / 已批准应急为准；
 * 申请队列与无主袋兜底。申请号、未回传签收都不会让某个组成为下一个取袋人。
 */
export function getNextClaimant(materialCode: string = M7_CODE): NextClaimant {
  const state = loadBoard()
  const material = state.materials.find((m) => m.code === materialCode)
  const bag = state.bags.find((b) => b.materialCode === materialCode && b.status === '在库')

  if (bag) {
    const reservation = state.reservations.find(
      (r) => r.status === '有效' && r.materialCode === materialCode && r.bagCode === bag.code,
    )
    if (reservation) {
      return {
        canTake: true,
        bagCode: bag.code,
        groupId: reservation.groupId,
        groupName: groupName(state, reservation.groupId),
        source: '周预留',
        refId: reservation.id,
        message: `${groupName(state, reservation.groupId)}的周预留袋 ${bag.code} 尚未装车，下一组可在仓门扫描取袋。`,
      }
    }
    const remedial = state.remedialOrders.find((r) => r.decision === '拆预留' && r.materialCode === materialCode)
    if (remedial) {
      return {
        canTake: true,
        bagCode: bag.code,
        groupId: remedial.groupId,
        groupName: groupName(state, remedial.groupId),
        source: '应急批准',
        refId: remedial.id,
        message: `库管已拆预留批准${groupName(state, remedial.groupId)}应急领取袋 ${bag.code}，可在仓门扫描。`,
      }
    }
    if (bag.earmarkGroup) {
      return {
        canTake: true,
        bagCode: bag.code,
        groupId: bag.earmarkGroup,
        groupName: groupName(state, bag.earmarkGroup),
        source: '周预留',
        message: `袋 ${bag.code} 已归属${groupName(state, bag.earmarkGroup)}，可由其仓门扫描。`,
      }
    }
    const queued = state.requisitions
      .filter((r) => r.materialCode === materialCode && (r.status === '已申请' || r.status === '已签收'))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
    if (queued) {
      return {
        canTake: true,
        bagCode: bag.code,
        groupId: queued.groupId,
        groupName: groupName(state, queued.groupId),
        source: '申请队列',
        refId: queued.applicationNo,
        message: `袋 ${bag.code} 在库；申请队列中下一组为${groupName(state, queued.groupId)}（申请号 ${queued.applicationNo}），扫描放行前需库管确认额度。`,
      }
    }
    return {
      canTake: true,
      bagCode: bag.code,
      source: '在库无主',
      message: `袋 ${bag.code} 在库但无周预留 / 批准归属，需库管现场裁定后放行。`,
    }
  }

  if (material && material.stockQty > 1e-6) {
    return {
      canTake: true,
      qty: round3(material.stockQty),
      source: '无库存',
      message: `${materialCode} 无在库整袋，但有散料 / 余料 ${formatQty(material.stockQty)}${material.unit}，可按数量发放。`,
    }
  }

  return {
    canTake: false,
    source: '无库存',
    message: `${materialCode} 已无在库袋 / 数量，下一组不能取袋；相关班组需补排本周用料。`,
  }
}

/** 台账对账：袋码唯一性、放行-施用-退回数量闭环、库存非负。 */
export function reconcileState(state: BoardState = loadBoard()): ReconciliationReport {
  const checks: ReconciliationCheck[] = []
  const issues: string[] = []

  // 1. 每个袋码最多一次权威放行（两组不能都领走同一袋）
  const byBag = new Map<string, GateRelease[]>()
  for (const r of state.releases) {
    if (!r.bagCode) continue
    const list = byBag.get(r.bagCode) ?? []
    list.push(r)
    byBag.set(r.bagCode, list)
  }
  const duplicateBags = [...byBag.entries()].filter(([, list]) => list.length > 1)
  checks.push({
    key: 'bag-release-unique',
    label: '同一袋码仅一次仓门放行',
    ok: duplicateBags.length === 0,
    detail: duplicateBags.length === 0 ? '所有袋码均只有一条放行记录' : `重复放行：${duplicateBags.map(([code]) => code).join('、')}`,
  })
  if (duplicateBags.length) issues.push(`袋码重复放行：${duplicateBags.map(([code]) => code).join('、')}`)

  // 2. 每张放行单的数量流向闭环
  let flowOk = true
  const flowDetails: string[] = []
  for (const release of state.releases) {
    const used = round3(state.usages.filter((u) => u.releaseId === release.id).reduce((s, u) => s + u.qtyUsed, 0))
    const returned = round3(state.returns.filter((x) => x.releaseId === release.id).reduce((s, x) => s + x.qtyReturned, 0))
    if (used + returned > release.qty + 1e-6) {
      flowOk = false
      flowDetails.push(`${release.releaseNo}：施用 ${used} + 退回 ${returned} > 放行 ${release.qty}`)
    }
  }
  checks.push({
    key: 'release-flow-balance',
    label: '放行量 ≤ 树下施用 + 余料退回',
    ok: flowOk,
    detail: flowOk ? '各放行单施用与退回合计未超过放行量' : flowDetails.join('；'),
  })
  if (!flowOk) issues.push(...flowDetails)

  // 3. M7 硬约束：当前在库整袋数 + 已放行袋数 = 台账袋数
  const m7Bags = state.bags.filter((b) => b.materialCode === M7_CODE)
  const m7Released = new Set(state.releases.filter((r) => r.materialCode === M7_CODE && r.bagCode).map((r) => r.bagCode))
  const m7ReleasedBags = m7Bags.filter((b) => b.status === '已放行' || m7Released.has(b.code))
  const m7Double = m7Bags.filter((b) => byBag.get(b.code)?.length && (byBag.get(b.code)?.length ?? 0) > 1)
  checks.push({
    key: 'm7-single-ownership',
    label: 'M7 唯一一袋不被两组同时领走',
    ok: m7Double.length === 0 && m7ReleasedBags.length <= m7Bags.length,
    detail: `M7 袋码 ${m7Bags.map((b) => `${b.code}(${b.status})`).join('、')}；已放行 ${m7ReleasedBags.length} 袋`,
  })
  if (m7Double.length) issues.push(`M7 存在双重放行：${m7Double.map((b) => b.code).join('、')}`)

  // 4. 库存非负
  const negative = state.materials.filter((m) => m.stockQty < -1e-6)
  checks.push({
    key: 'stock-nonnegative',
    label: '物料在库数量不为负',
    ok: negative.length === 0,
    detail: negative.length === 0 ? '全部物料库存非负' : `库存为负：${negative.map((m) => `${m.code}=${m.stockQty}`).join('、')}`,
  })
  if (negative.length) issues.push(...negative.map((m) => `${m.code} 库存为负`))

  // 5. 冲突签收都有对应补排任务
  const conflictReceipts = state.receipts.filter((r) => r.syncState === 'conflict')
  const missingReschedule = conflictReceipts.filter((r) => {
    const since = r.syncedAt ?? r.signedAt
    return !state.reschedules.some((x) => x.reason === '签收冲突' && x.groupId === r.groupId && x.createdAt >= since.slice(0, 10))
  })
  checks.push({
    key: 'conflict-has-reschedule',
    label: '回传冲突的组均已生成补排任务',
    ok: missingReschedule.length === 0,
    detail: conflictReceipts.length === 0 ? '暂无冲突签收' : `冲突 ${conflictReceipts.length} 条，缺补排 ${missingReschedule.length} 条`,
  })

  return { ok: checks.every((c) => c.ok), checks, issues }
}

/* ------------------------------------------------------------------ 看板视图组装 */

function buildReleaseFlow(state: BoardState, release: GateRelease): ReleaseFlow {
  const usages = state.usages.filter((u) => u.releaseId === release.id)
  const returns = state.returns.filter((x) => x.releaseId === release.id)
  const usedQty = round3(usages.reduce((s, u) => s + u.qtyUsed, 0))
  const returnedQty = round3(returns.reduce((s, x) => s + x.qtyReturned, 0))
  const hasUsage = usages.length > 0
  const pendingReturn = hasUsage ? Math.max(0, round3(release.qty - usedQty - returnedQty)) : 0
  const awaitingApply = hasUsage ? 0 : Math.max(0, round3(release.qty - usedQty - returnedQty))
  const quota = findQuota(state, release.groupId, release.materialCode)
  const maintainRecordIds = [...new Set(usages.map((u) => u.maintainRecordId).filter((v): v is number => v != null))]
  return {
    release,
    groupName: groupName(state, release.groupId),
    measureCode: quota?.measureCode ?? '',
    measure: quota?.measure ?? '现场领用',
    treeCode: quota?.treeCode ?? usages[0]?.treeCode ?? '',
    usedQty,
    returnedQty,
    awaitingApply,
    pendingReturn,
    maintainRecordIds,
  }
}

function buildPendingReturn(state: BoardState, flow: ReleaseFlow): PendingReturnItem | null {
  if (flow.pendingReturn <= 1e-6) return null
  const usage = state.usages.find((u) => u.releaseId === flow.release.id && u.maintainRecordId != null)
  const maintainId = usage?.maintainRecordId ?? flow.maintainRecordIds[0]
  return {
    releaseId: flow.release.id,
    releaseNo: flow.release.releaseNo,
    bagCode: flow.release.bagCode || undefined,
    materialCode: flow.release.materialCode,
    materialName: materialName(state, flow.release.materialCode),
    unit: state.materials.find((m) => m.code === flow.release.materialCode)?.unit ?? '',
    groupId: flow.release.groupId,
    groupName: flow.groupName,
    treeCode: flow.treeCode,
    measureCode: flow.measureCode,
    measure: flow.measure,
    releasedQty: flow.release.qty,
    appliedQty: flow.usedQty,
    returnedQty: flow.returnedQty,
    pendingQty: flow.pendingReturn,
    maintainRecordId: maintainId,
    maintainRecord: maintainId != null ? maintainBrief(maintainId) : null,
    hint:
      maintainId != null
        ? `已关联养护记录 #${maintainId}，可凭该记录办理余料交回`
        : '余料需找到对应养护记录（登记树下施用）后才能交回',
  }
}

/** 组装手机领料板完整视图模型。 */
export function getBoard(): BoardView {
  const state = loadBoard()

  const rows: MeasureBoardRow[] = state.quotas.map((q) => {
    const group = state.groups.find((g) => g.id === q.groupId)
    const material = state.materials.find((m) => m.code === q.materialCode)
    const remedial = q.emergency ? state.remedialOrders.find((r) => r.id === q.remedialId) : undefined
    const decision: KeeperDecision = remedial?.decision ?? '待定'

    const releases = state.releases.filter(
      (r) => r.weekKey === state.weekKey && r.materialCode === q.materialCode && r.groupId === q.groupId,
    )
    const releaseIds = new Set(releases.map((r) => r.id))
    const loaded = round3(releases.reduce((s, r) => s + r.qty, 0))
    const applied = round3(
      state.usages.filter((u) => releaseIds.has(u.releaseId)).reduce((s, u) => s + u.qtyUsed, 0),
    )
    const returned = round3(
      state.returns.filter((x) => releaseIds.has(x.releaseId)).reduce((s, x) => s + x.qtyReturned, 0),
    )
    const reserved = round3(
      state.reservations
        .filter((r) => r.weekKey === state.weekKey && r.groupId === q.groupId && r.materialCode === q.materialCode && r.status === '有效')
        .reduce((s, r) => s + r.qty, 0),
    )
    const materialReservedTotal = round3(
      state.reservations
        .filter((r) => r.weekKey === state.weekKey && r.materialCode === q.materialCode && r.status === '有效')
        .reduce((s, r) => s + r.qty, 0),
    )
    const emergencyDemand = remedial?.qty ?? 0
    const effectiveQuota = q.quota + (q.emergency && decision === '拆预留' ? emergencyDemand : 0)
    const openQuota = Math.max(0, round3(effectiveQuota - loaded - reserved))
    const stockOnHand = round3(material?.stockQty ?? 0)
    const stockFree = Math.max(0, round3(stockOnHand - materialReservedTotal))
    const openBacked = Math.min(openQuota, stockFree)
    const available = round3(reserved + openBacked)

    // 余料待退只统计「已登记树下施用」的放行单；未施用的计入待施用
    const flows = releases.map((r) => buildReleaseFlow(state, r))
    const pendingReturn = round3(flows.reduce((s, f) => s + f.pendingReturn, 0))
    const awaitingApply = round3(flows.reduce((s, f) => s + f.awaitingApply, 0))

    const pickableBagCodes = state.bags
      .filter((b) => b.materialCode === q.materialCode && b.status === '在库')
      .map((b) => b.code)

    const alerts: string[] = []
    if (q.emergency && decision === '待定') {
      alerts.push('补救单待库管裁定：可拆甲组周预留应急发放，也可守住甲组份额')
    }
    if (q.emergency && decision === '守份额') {
      alerts.push('库管已守住甲组份额，本补救单未发放，需补排本周用料')
    }
    if (q.emergency && decision === '拆预留') {
      alerts.push('库管已拆甲组周预留应急转入，等待乙组仓门扫描')
    }
    for (const rsh of state.reschedules.filter((r) => r.status === '待补排' && r.groupId === q.groupId && r.measureCode === q.measureCode)) {
      alerts.push(`${rsh.reason}：${rsh.groupName}需补排 ${formatQty(rsh.qty)}${material?.unit ?? ''}`)
    }
    const conflictForGroup = state.receipts.some((r) => r.syncState === 'conflict' && r.groupId === q.groupId && r.materialCode === q.materialCode)
    if (conflictForGroup) alerts.push('手机签收延迟回传与仓门放行冲突，该组未取得物料')
    if (awaitingApply > 0) alerts.push(`已放行 ${formatQty(awaitingApply)}${material?.unit ?? ''} 待登记树下施用`)
    if (pendingReturn > 0) alerts.push(`余料 ${formatQty(pendingReturn)}${material?.unit ?? ''} 待凭养护记录交回`)

    const flowBalanced = Math.abs(loaded - applied - returned - pendingReturn - awaitingApply) < 1e-6

    return {
      rowId: q.id,
      measureCode: q.measureCode,
      measure: q.measure,
      treeCode: q.treeCode,
      groupId: q.groupId,
      groupName: group?.name ?? q.groupId,
      materialCode: q.materialCode,
      materialName: material?.name ?? q.materialCode,
      unit: material?.unit ?? '',
      weekKey: state.weekKey,
      quota: q.quota,
      emergencyDemand,
      decision,
      reserved,
      available,
      loaded,
      applied,
      returned,
      pendingReturn,
      awaitingApply,
      stockOnHand,
      pickableBagCodes,
      alerts,
      flowBalanced,
    }
  })

  const flows = state.releases
    .slice()
    .sort((a, b) => b.scannedAt.localeCompare(a.scannedAt))
    .map((r) => buildReleaseFlow(state, r))
  const pendingReturns = flows
    .map((f) => buildPendingReturn(state, f))
    .filter((item): item is PendingReturnItem => item !== null)

  const conflicts = state.receipts.filter((r) => r.syncState === 'conflict')
  const pendingReceipts = state.receipts.filter((r) => r.syncState === 'pending')
  const reschedules = state.reschedules.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const timeline = state.events.slice().sort((a, b) => b.at.localeCompare(a.at))
  const nextClaimant = getNextClaimant(M7_CODE)
  const reconciliation = reconcileState(state)
  const m7Row = rows.find((r) => r.materialCode === M7_CODE && r.groupId === 'A')

  return {
    weekKey: state.weekKey,
    weekLabel: weekLabel(new Date()),
    weekRange: weekRangeLabel(new Date()),
    warehouseName: state.warehouse.name,
    gate: state.warehouse.gate,
    keeper: state.keeper,
    rows,
    flows,
    pendingReturns,
    reschedules,
    conflicts,
    pendingReceipts,
    timeline,
    nextClaimant,
    summary: {
      measureRows: rows.length,
      m7PickableBags: state.bags.filter((b) => b.materialCode === M7_CODE && b.status === '在库').length,
      m7Loaded: m7Row?.loaded ?? 0,
      pendingReturnCount: pendingReturns.reduce((s, item) => s + 1, 0),
      pendingReturnKinds: pendingReturns.length,
      rescheduleCount: reschedules.filter((r) => r.status === '待补排').length,
      conflictCount: conflicts.length,
      pendingReceiptCount: pendingReceipts.length,
    },
    reconciliation,
  }
}

/** 便捷场景断言：返回 M7 剧情关键事实，供测试与演示页使用。 */
export function getM7ScenarioFacts(): {
  bagCode: string
  stockBags: number
  releases: GateRelease[]
  receipts: Receipt[]
  conflicts: Receipt[]
  reschedules: RescheduleItem[]
  nextClaimant: NextClaimant
  balanced: boolean
} {
  const state = loadBoard()
  const bagCode = m7BagCode(state.weekKey, 1)
  return {
    bagCode,
    stockBags: state.bags.filter((b) => b.materialCode === M7_CODE && b.status === '在库').length,
    releases: state.releases.filter((r) => r.materialCode === M7_CODE),
    receipts: state.receipts.filter((r) => r.materialCode === M7_CODE),
    conflicts: state.receipts.filter((r) => r.materialCode === M7_CODE && r.syncState === 'conflict'),
    reschedules: state.reschedules.filter((r) => r.materialCode === M7_CODE && r.status === '待补排'),
    nextClaimant: getNextClaimant(M7_CODE),
    balanced: reconcileState(state).ok,
  }
}

/* ------------------------------------------------ 对外别名与一键剧情 */

/** getBoard 的语义化别名：读取领料板完整视图。 */
export function getMaterialBoard(): BoardView {
  return getBoard()
}

/** 本周补排计划（谁、哪个措施、为什么、补多少）。 */
export function getReschedulePlan(): RescheduleItem[] {
  return getBoard().reschedules.filter((item) => item.status === '待补排')
}

/** 查询下一组能否取某物料的袋（默认 M7）。 */
export function queryNextGroup(materialCode: string = M7_CODE): NextClaimant {
  return getNextClaimant(materialCode)
}

export interface M7RaceReport {
  bagCode: string
  applicationNo?: string
  receiptNo?: string
  /** 乙签收时可领袋数（应仍为 1） */
  availableAtSign: number
  /** 甲仓门扫描结果 */
  scanA: BoardResult<GateRelease>
  /** 延迟回传对账结果 */
  sync: SyncReceiptResult
  /** 甲扫描后 M7 在库整袋数（应为 0） */
  stockBagsAfterScan: number
  /** 同一袋的放行记录数（必须为 1） */
  releasesForBag: number
  conflicts: Receipt[]
  rescheduleOwners: string[]
  nextClaimant: NextClaimant
  balanced: boolean
  /** 两组是否都拿到了 M7（必须为 false） */
  doubleIssued: boolean
}

/**
 * 一键执行题目所述核心剧情（在当前台账上顺序操作，不自动重置）：
 * 乙组取申请号 → 乙手机签收（延迟回传）→ 甲组仓门扫描同一袋 → 回传对账。
 * 调用前可先 `resetMaterialBoard()` 回到初始数据。
 */
export function runM7RaceScenario(): M7RaceReport {
  const state = loadBoard()
  const bagCode = m7BagCode(state.weekKey, 1)

  const apply = createRequisition({
    groupId: 'B',
    measureCode: 'MS-REM',
    materialCode: M7_CODE,
    qty: 1,
    source: '补救单',
    remedialId: `REM-B-${state.weekKey}`,
  })
  const receipt = signReceipt({
    requisitionId: apply.data?.id,
    applicationNo: apply.data?.applicationNo,
    groupId: 'B',
    materialCode: M7_CODE,
    bagCode,
    qty: 1,
    signer: '李明辉（乙组）',
    deviceId: 'phone-B-01',
  })

  const availableAtSign = getBoard().rows.find((r) => r.measureCode === 'MS-ROOT')?.available ?? 0

  const scanA = scanGateRelease({
    bagCode,
    groupId: 'A',
    gate: state.warehouse.gate,
    operator: state.keeper,
    truckNo: '京A·复壮02',
  })

  const sync = syncReceipts()
  const facts = getM7ScenarioFacts()
  const releasesForBag = loadBoard().releases.filter((r) => r.bagCode === bagCode)
  const ownerGroups = new Set(releasesForBag.map((r) => r.groupId))

  return {
    bagCode,
    applicationNo: apply.data?.applicationNo,
    receiptNo: receipt.data?.receiptNo,
    availableAtSign,
    scanA,
    sync,
    stockBagsAfterScan: facts.stockBags,
    releasesForBag: releasesForBag.length,
    conflicts: facts.conflicts,
    rescheduleOwners: facts.reschedules.map((r) => `${r.groupName}（${r.reason}）`),
    nextClaimant: facts.nextClaimant,
    balanced: facts.balanced,
    doubleIssued: releasesForBag.length > 1 || ownerGroups.size > 1,
  }
}

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp, nextTick } from 'vue'

import MaterialBoardPanel from '@/components/MaterialBoardPanel.vue'
import { resetMaterialBoard } from '@/business'

function mountPanel(): { host: HTMLDivElement; unmount: () => void } {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const app = createApp(MaterialBoardPanel)
  app.mount(host)
  return {
    host,
    unmount: () => {
      app.unmount()
      host.remove()
    },
  }
}

function click(testId: string): void {
  const el = document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)
  if (!el) throw new Error(`找不到 data-testid=${testId} 的元素`)
  el.click()
}

function text(testId: string): string {
  return document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.textContent?.trim() ?? ''
}

describe('MaterialBoardPanel 手机领料板 UI 剧情', () => {
  let panel: ReturnType<typeof mountPanel>

  beforeEach(() => {
    resetMaterialBoard()
    document.body.innerHTML = ''
    panel = mountPanel()
  })

  afterEach(() => {
    panel.unmount()
  })

  it('首屏按措施展示 M7 可领 1、装车 1 与余料交回区块', async () => {
    await nextTick()
    expect(text('mb-board')).toContain('手机领料板')
    expect(text('mb-available-MS-ROOT')).toBe('1')
    expect(text('mb-loaded-MS-ROOT')).toBe('1')
    expect(text('mb-summary-m7-available')).toBe('1')
    expect(document.querySelector('[data-testid="mb-returns"]')?.textContent).toContain('凭养护记录交回')
    expect(document.querySelector('[data-testid="mb-next-message"]')?.textContent).toContain('甲组')
  })

  it('通过按钮走完乙延迟签收→甲扫同一袋→回传冲突，且不双重领取', async () => {
    await nextTick()

    click('mb-btn-b-sign')
    await nextTick()
    // 签收延迟回传期间可领数不变
    expect(text('mb-available-MS-ROOT')).toBe('1')
    expect(text('mb-message')).toContain('延迟回传')

    click('mb-btn-a-scan')
    await nextTick()
    expect(text('mb-available-MS-ROOT')).toBe('0')
    expect(text('mb-loaded-MS-ROOT')).toBe('2')
    expect(text('mb-summary-m7-available')).toBe('0')
    expect(text('mb-message')).toContain('扫描同一袋成功')

    // 重复扫描入口由引擎拒绝；再点一次甲扫描按钮应展示拒绝文案
    click('mb-btn-a-scan')
    await nextTick()
    expect(text('mb-message')).toContain('仓门扫描被拒')
    expect(text('mb-message')).toContain('同一袋 M7 只能放行一次')

    click('mb-btn-sync')
    await nextTick()
    expect(text('mb-message')).toContain('冲突 1')
    const reschedule = document.querySelector('[data-testid="mb-reschedule"]')?.textContent ?? ''
    expect(reschedule).toContain('签收冲突')
    expect(reschedule).toContain('乙组')
    expect(text('mb-timeline')).toContain('回传对账冲突')
    expect(text('mb-timeline')).toContain('同一袋')

    // 对账区显示通过（袋码唯一性等检查）
    expect(text('mb-reconciliation')).toContain('对账：通过')
  })

  it('库管守住份额后甲仍可扫描；拆预留后下一组变为乙', async () => {
    await nextTick()
    click('mb-btn-keeper-hold')
    await nextTick()
    expect(document.querySelector('[data-testid="mb-row-MS-REM"]')?.textContent).toContain('守份额')
    click('mb-btn-a-scan')
    await nextTick()
    expect(text('mb-available-MS-ROOT')).toBe('0')

    // 重置后走拆配分支
    click('mb-btn-reset')
    await nextTick()
    expect(text('mb-available-MS-ROOT')).toBe('1')
    click('mb-btn-keeper-split')
    await nextTick()
    expect(text('mb-available-MS-REM')).toBe('1')
    expect(text('mb-next-message')).toContain('乙组')
    const boardText = text('mb-board')
    expect(boardText).toContain('预留被拆')
  })

  it('重置按钮恢复初始剧情', async () => {
    await nextTick()
    click('mb-btn-a-scan')
    await nextTick()
    expect(text('mb-summary-m7-available')).toBe('0')
    click('mb-btn-reset')
    await nextTick()
    expect(text('mb-summary-m7-available')).toBe('1')
    expect(text('mb-message')).toContain('已恢复本周初始剧情')
  })

  it('弹窗完成树下施用 0.8 → 新建养护记录 → 余料 0.2 交回闭环', async () => {
    await nextTick()
    click('mb-btn-a-scan')
    await nextTick()

    const applyBtn = document.querySelector<HTMLElement>('[data-testid^="mb-btn-apply-"]')!
    const releaseId = applyBtn.getAttribute('data-testid')!.replace('mb-btn-apply-', '')
    applyBtn.click()
    await nextTick()
    expect(document.querySelector('[data-testid="mb-modal"]')).not.toBeNull()

    const qtyInput = document.querySelector<HTMLInputElement>('[data-testid="mb-modal-qty"]')!
    qtyInput.value = '0.8'
    qtyInput.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    document.querySelector<HTMLButtonElement>('[data-testid="mb-modal-submit"]')!.click()
    await nextTick()
    expect(text('mb-message')).toContain('尚有余料 0.2')
    expect(document.querySelector('[data-testid="mb-modal"]')).toBeNull()
    expect(text('mb-pending-return-MS-ROOT')).toBe('0.2')

    // 从余料交回区块打开退回弹窗，选择「新建养护记录」
    const returnBtn = document.querySelector<HTMLElement>(`[data-testid="mb-btn-return-${releaseId}"]`)!
    returnBtn.click()
    await nextTick()
    const createCheck = document.querySelector<HTMLInputElement>('[data-testid="mb-modal-create"]')!
    createCheck.checked = true
    createCheck.dispatchEvent(new Event('change', { bubbles: true }))
    await nextTick()
    document.querySelector<HTMLButtonElement>('[data-testid="mb-modal-submit"]')!.click()
    await nextTick()

    expect(text('mb-message')).toContain('链路闭环')
    expect(document.querySelector('[data-testid="mb-modal"]')).toBeNull()
    expect(text('mb-returned-MS-ROOT')).toBe('0.2')
    expect(text('mb-pending-return-MS-ROOT')).toBe('0')
    expect(document.querySelector(`[data-testid="mb-return-item-${releaseId}"]`)).toBeNull()
    expect(text('mb-reconciliation')).toContain('对账：通过')
  })
})

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp, nextTick } from 'vue'

import WorkbenchView from '@/views/WorkbenchView.vue'
import { resetMaterialBoard } from '@/business'

function mountWorkbench(moduleKey: string): { host: HTMLDivElement; unmount: () => void } {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const app = createApp(WorkbenchView, { moduleKey })
  app.mount(host)
  return {
    host,
    unmount: () => {
      app.unmount()
      host.remove()
    },
  }
}

describe('复壮工程工作台的领料板入口', () => {
  const mounted: Array<{ unmount: () => void }> = []

  beforeEach(() => {
    resetMaterialBoard()
    document.body.innerHTML = ''
  })

  afterEach(() => {
    while (mounted.length) mounted.pop()!.unmount()
  })

  it('restore 模块出现「现场领料板」页签，切换后渲染完整领料板', async () => {
    const workbench = mountWorkbench('restore')
    mounted.push(workbench)
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 30))

    expect(document.querySelector('[data-testid="restore-tabs"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="tab-restore-ledger"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="tab-restore-board"]')).not.toBeNull()
    // 默认仍是复壮方案台账
    expect(document.querySelector('[data-testid="row-1"]')).not.toBeNull()

    document.querySelector<HTMLElement>('[data-testid="tab-restore-board"]')!.click()
    await nextTick()

    expect(document.querySelector('[data-testid="mb-board"]')).not.toBeNull()
    expect(document.querySelector<HTMLElement>('[data-testid="mb-available-MS-ROOT"]')?.textContent?.trim()).toBe('1')
    expect(document.querySelector('[data-testid="mb-btn-a-scan"]')).not.toBeNull()

    // 在嵌入的面板里跑剧情
    document.querySelector<HTMLElement>('[data-testid="mb-btn-b-sign"]')!.click()
    await nextTick()
    document.querySelector<HTMLElement>('[data-testid="mb-btn-a-scan"]')!.click()
    await nextTick()
    expect(document.querySelector<HTMLElement>('[data-testid="mb-available-MS-ROOT"]')?.textContent?.trim()).toBe('0')
    document.querySelector<HTMLElement>('[data-testid="mb-btn-sync"]')!.click()
    await nextTick()
    expect(document.querySelector('[data-testid="mb-reschedule"]')?.textContent).toContain('签收冲突')
  })

  it('非 restore 模块不显示领料板页签，保持原台账行为', async () => {
    const workbench = mountWorkbench('tree')
    mounted.push(workbench)
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 30))

    expect(document.querySelector('[data-testid="restore-tabs"]')).toBeNull()
    expect(document.querySelector('[data-testid="mb-board"]')).toBeNull()
    expect(document.querySelector('[data-testid="row-1"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="open-create"]')).not.toBeNull()
  })
})

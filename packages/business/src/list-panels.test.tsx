import { useState } from 'react'
import { afterEach, it, expect, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FilterEditor, ColumnEditor } from './list-panels'
import { UI, type Kit } from './ui'
import type { Row } from '@opsli/shared'
import type { SavedFilter } from './list-preferences'

afterEach(cleanup)
const fields = [
  { key: 'status', label: '状态', choices: [{ value: '1', label: '启用' }] },
  { key: 'keyword', label: '名称' },
  { key: 'time_BEGIN', label: '开始' },
  { key: 'time_END', label: '结束' },
]
const approved = vi.fn(async () => true)
const kit: Pick<Kit, 'Button' | 'Panel' | 'confirm'> = {
  Panel: ({ children, save }) => (
    <div>
      {children}
      {save && <button onClick={save}>保存</button>}
    </div>
  ),
  Button: ({ children, submit, onClick }) => (
    <button type={submit ? 'submit' : 'button'} onClick={onClick}>
      {children}
    </button>
  ),
  confirm: approved,
}
const apply = vi.fn()
function Editor({ draft, initial = [] }: { draft: Row; initial?: SavedFilter[] }) {
  const [items, update] = useState(initial)
  return (
    <UI.Provider value={kit as Kit}>
      <FilterEditor
        draft={draft}
        fields={fields}
        items={items}
        update={update}
        apply={apply}
        close={() => {}}
      />
    </UI.Provider>
  )
}
function click(label: string) {
  fireEvent.click(screen.getByRole('button', { name: label }))
}
function name(value: string) {
  fireEvent.change(screen.getByLabelText('方案名称'), { target: { value } })
}
it('方案新建和重命名检查重名与空名，应用时恢复值', () => {
  render(<Editor draft={{ status: '1', keyword: '周' }} />)
  expect(screen.getByText('暂无筛选方案')).toBeTruthy()
  click('保存方案')
  expect(screen.getByRole('alert').textContent).toContain('请填写')
  name('一')
  click('保存方案')
  name('一')
  click('保存方案')
  expect(screen.getByRole('alert').textContent).toContain('已存在')
  name('二')
  click('保存方案')
  click('重命名一')
  click('取消')
  click('重命名一')
  name('三')
  click('重命名')
  expect(screen.getByLabelText('应用三').textContent).toContain('状态 启用 · 名称 周')
  click('应用三')
  expect(apply).toHaveBeenCalledWith({ status: '1', keyword: '周' })
})
it('失效方案不能应用，更新可取消，删除最后一条后回到上一页', async () => {
  const initial = Array.from({ length: 5 }, (_, i) => ({ name: String(i), values: { keyword: '旧' } }))
  initial[4].values = { keyword: '' }
  render(<Editor draft={{ keyword: '新' }} initial={initial} />)
  click('下一页')
  expect(screen.getByLabelText('应用4').hasAttribute('disabled')).toBe(true)
  approved.mockResolvedValueOnce(false)
  click('更新4')
  await screen.findByText('条件已失效，请更新或删除')
  click('更新4')
  await screen.findByText('名称 新')
  click('上一页')
  click('更新1')
  await screen.findByText('名称 新')
  click('下一页')
  click('删除4')
  await screen.findByLabelText('应用1')
  expect(screen.queryByLabelText('下一页')).toBeNull()
})
it('禁止保存或覆盖空方案、已失效选项和反向日期，限制方案总数', () => {
  const initial = Array.from({ length: 10 }, (_, i) => ({ name: String(i), values: { keyword: '旧' } }))
  const view = render(<Editor draft={{}} initial={initial} />)
  click('更新0')
  expect(screen.getByRole('alert').textContent).toContain('请先填写')
  name('测试')
  for (const [draft, message] of [
    [{ status: '2' }, '失效'],
    [{ time_BEGIN: '12', time_END: '10' }, '开始时间'],
    [{ keyword: '新' }, '最多保存'],
  ] as const) {
    view.rerender(<Editor draft={draft} initial={initial} />)
    click('保存方案')
    expect(screen.getByRole('alert').textContent).toContain(message)
  }
})
it('树列受保护，跨页移位保留列显隐', () => {
  const save = vi.fn()
  const fields = Array.from({ length: 7 }, (_, i) => ({ key: String(i), label: '列' + i }))
  render(
    <UI.Provider value={kit as Kit}>
      <ColumnEditor fields={fields} pinned="0" layout={{ hidden: ['5'] }} close={() => {}} save={save} />
    </UI.Provider>,
  )
  expect(screen.getByText('固定首列')).toBeTruthy()
  click('下移列5')
  expect((screen.getByLabelText('列5') as HTMLInputElement).checked).toBe(false)
  click('保存')
  expect(save).toHaveBeenCalledWith({ order: ['0', '1', '2', '3', '4', '6', '5'], hidden: ['5'] })
})
it('固定列先显示，最多两列，隐藏时取消固定，恢复默认清除列宽', () => {
  const save = vi.fn()
  render(
    <UI.Provider value={kit as Kit}>
      <ColumnEditor
        fields={fields}
        layout={{ hidden: [], widths: { status: 140 } }}
        close={() => {}}
        save={save}
      />
    </UI.Provider>,
  )
  click('固定名称')
  click('固定状态')
  expect(screen.getByLabelText('固定开始').hasAttribute('disabled')).toBe(true)
  click('上移状态')
  fireEvent.click(screen.getByLabelText('名称'))
  click('保存')
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ frozen: ['status'], hidden: ['keyword'], widths: { status: 140 } }),
  )
  click('恢复默认')
  click('保存')
  expect(save).toHaveBeenLastCalledWith({ hidden: [] })
})

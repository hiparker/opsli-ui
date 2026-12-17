import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import type { ReactNode } from 'react'
import { session, sessionSignal, cache } from '@opsli/core'
import { Active, ViewState, useDelay, useViewState } from './view'
import { UI, type Kit, type MenuAction } from './ui'
import { Actions, useGridFrame, columnWidth, OrgTree, Sort, TableTools } from './table-tools'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
it('表格按可见宽度重新测量，隐藏时停止监听，刷新时禁用旧数据操作', () => {
  const stop = vi.fn()
  let resize: () => void = () => {}
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(update: () => void) {
        resize = update
      }
      observe = vi.fn()
      disconnect = stop
    },
  )
  function Frame({ busy }: { busy: boolean }) {
    const [attach, width] = useGridFrame(busy)
    return (
      <div ref={attach} data-testid="grid">
        {width}
      </div>
    )
  }
  const grid = (active: boolean, busy: boolean) => (
    <Active.Provider value={active}>
      <Frame busy={busy} />
    </Active.Provider>
  )
  const view = render(grid(true, false))
  const el = screen.getByTestId('grid')
  let width = 309
  Object.defineProperty(el, 'clientWidth', { get: () => width })
  act(() => resize())
  expect(el.textContent).toBe('309')
  view.rerender(grid(true, true))
  expect(el.inert).toBe(true)
  width = 0
  act(() => resize())
  expect(el.textContent).toBe('309')
  view.rerender(grid(false, false))
  expect(stop).toHaveBeenCalledOnce()
  width = 412
  view.rerender(grid(true, false))
  expect(el.textContent).toBe('412')
  expect(el.inert).toBe(false)
  view.unmount()
  expect(stop).toHaveBeenCalledTimes(2)
})
it('短请求不闪烁，第二次请求独立延迟', () => {
  vi.useFakeTimers()
  const task = renderHook((active: boolean) => useDelay(active), { initialProps: true })
  act(() => vi.advanceTimersByTime(100))
  task.rerender(false)
  task.rerender(true)
  act(() => vi.advanceTimersByTime(149))
  expect(task.result.current).toBe(false)
  act(() => vi.advanceTimersByTime(1))
  expect(task.result.current).toBe(true)
  task.rerender(false)
  expect(task.result.current).toBe(false)
})
it('标签移出挂载范围后恢复分页，两个列表互不影响', () => {
  const state = new Map<string, unknown>()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ViewState.Provider value={state}>{children}</ViewState.Provider>
  )
  const mount = (key: string) => renderHook(() => useViewState(key, 1), { wrapper })
  const first = mount('role')
  act(() => first.result.current[1]((old) => old + 2))
  first.unmount()
  expect(mount('user').result.current[0]).toBe(1)
  expect(mount('role').result.current[0]).toBe(3)
})
it('即使令牌未变，切换租户也会中断现有请求和清空缓存', () => {
  session('test')
  const old = sessionSignal()
  cache.setQueryData(['list', 'tenant'], [1])
  session('test')
  expect(old.aborted).toBe(true)
  expect(sessionSignal().aborted).toBe(false)
  expect(cache.getQueryData(['list', 'tenant'])).toBeUndefined()
  session('')
})
it('只展示传入的操作，桌面最多两个入口，手机收起次要操作', () => {
  const edit = vi.fn()
  const kit: Pick<Kit, 'Actions'> = { Actions: ({ children }) => <>{children}</> }
  const tree = (compact: boolean) => (
    <UI.Provider value={kit as Kit}>
      <Actions
        compact={compact}
        items={[
          { label: '编辑', run: edit },
          { label: '分配组织', run: vi.fn() },
          { label: '删除', run: vi.fn(), danger: true },
        ]}
      />
    </UI.Provider>
  )
  const view = render(tree(false))
  expect(screen.getAllByRole('button')).toHaveLength(2)
  fireEvent.click(screen.getByText('编辑'))
  expect(edit).toHaveBeenCalledOnce()
  view.rerender(tree(true))
  expect(screen.getAllByRole('button')).toHaveLength(1)
  expect(screen.getByRole('button', { name: '更多' })).toBeTruthy()
  expect(screen.queryByText('重置密码')).toBeNull()
})
it('组织搜索保留父节点，未分配组织与全部组织独立查询', () => {
  const pick = vi.fn()
  render(
    <OrgTree
      value="org_all"
      pick={pick}
      nodes={[
        {
          id: '1',
          orgName: '总部',
          children: [
            { id: '2', orgName: '北京' },
            { id: '3', orgName: '上海' },
          ],
        },
      ]}
    />,
  )
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '北京' } })
  expect(screen.getByText('总部')).toBeTruthy()
  expect(screen.queryByText('上海')).toBeNull()
  fireEvent.click(screen.getByText('未分配组织'))
  fireEvent.click(screen.getByText('全部组织'))
  expect(pick.mock.calls).toEqual([['org_null'], ['org_all']])
})
it('显示列优先采用业务声明宽度，时间字段宽于状态', () => {
  expect(columnWidth({ key: 'id', label: '编号', width: 235 })).toBe(235)
  expect(columnWidth({ key: 'createTime', label: '创建时间' })).toBeGreaterThan(
    columnWidth({ key: 'enable', label: '启用' }),
  )
})
it('隐藏、显示、重置列时至少保留一列，请求中不能再次刷新', () => {
  const reload = vi.fn(),
    hide = vi.fn(),
    setDensity = vi.fn()
  const kit: Pick<Kit, 'Actions' | 'Panel'> = {
    Panel: ({ children, save }) => (
      <div>
        {children}
        <button onClick={save}>保存</button>
      </div>
    ),
    Actions: ({ items }: { items: MenuAction[] }) => (
      <>
        {items.map((v) => (
          <button key={v.label} disabled={v.disabled} onClick={v.run}>
            {v.label}
          </button>
        ))}
      </>
    ),
  }
  const controls = (hidden: string[], loading: boolean) => (
    <UI.Provider value={kit as Kit}>
      <TableTools
        fields={[
          { key: 'name', label: '姓名' },
          { key: 'email', label: '邮箱' },
        ]}
        layout={{ hidden }}
        save={hide}
        density="标准"
        setDensity={setDensity}
        loading={loading}
        reload={reload}
      />
    </UI.Provider>
  )
  const view = render(controls([], false))
  fireEvent.click(screen.getByText('紧凑'))
  expect(setDensity).toHaveBeenCalledWith('紧凑')
  fireEvent.click(screen.getByTitle('刷新表格'))
  fireEvent.click(screen.getByTitle('列设置'))
  fireEvent.click(screen.getByLabelText('邮箱'))
  expect(screen.getByLabelText('姓名').hasAttribute('disabled')).toBe(true)
  expect(hide).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('保存'))
  expect(hide).toHaveBeenCalledWith({ hidden: ['email'] })
  view.rerender(controls(['email'], true))
  fireEvent.click(screen.getByTitle('刷新表格'))
  expect(reload).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByTitle('列设置'))
  fireEvent.click(screen.getByLabelText('邮箱'))
  expect(screen.getByLabelText('姓名').hasAttribute('disabled')).toBe(false)
  fireEvent.click(screen.getByLabelText('上移邮箱'))
  fireEvent.click(screen.getByText('恢复默认'))
  fireEvent.click(screen.getByText('保存'))
  expect(hide.mock.calls).toEqual([[{ hidden: ['email'] }], [{ hidden: [] }]])
  expect(columnWidth({ key: 'email', label: '邮箱' })).toBeGreaterThan(
    columnWidth({ key: 'name', label: '姓名' }),
  )
})
it('排序提示与当前方向一致', () => {
  const change = vi.fn()
  const control = (dir?: string) => <Sort label="编号" change={change} dir={dir} />
  const view = render(control())
  fireEvent.click(screen.getByTitle('点击升序'))
  view.rerender(control('ASC'))
  fireEvent.click(screen.getByTitle('升序，点击降序'))
  view.rerender(control('DESC'))
  fireEvent.click(screen.getByTitle('降序，点击恢复默认'))
  expect(change).toHaveBeenCalledTimes(3)
})

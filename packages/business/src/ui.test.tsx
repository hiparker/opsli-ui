import { act, renderHook, render, screen, fireEvent, cleanup } from '@testing-library/react'
import { it, expect, vi, afterEach } from 'vitest'
import {
  UI,
  Fields,
  Pick,
  useTask,
  State,
  Segments,
  Value,
  useWide,
  passwordChecks,
  utf8Bytes,
  type Kit,
  type ControlProps,
} from './ui'
import { highlightParts } from './table-tools'
import { readTablePref, persist } from './list-preferences'
import { QueryClientProvider } from '@tanstack/react-query'
import { cache } from '@opsli/core'
import { yes, filters } from '@opsli/shared'
afterEach(cleanup)
it('加载、空数据与失败重试', () => {
  const retry = vi.fn()
  const view = render(<State loading />)
  expect(screen.getByRole('status').textContent).toContain('加载中')
  view.rerender(<State />)
  expect(screen.getByText('暂无数据')).toBeTruthy()
  view.rerender(<State error={Error('网络异常')} retry={retry} />)
  fireEvent.click(screen.getByRole('button'))
  expect(retry).toHaveBeenCalledOnce()
})
it('选项键盘语义与字典值', () => {
  const select = vi.fn()
  render(
    <QueryClientProvider client={cache}>
      <Segments items={['账号', '邮箱']} value={0} onChange={select} />
      <Value field={{ key: 'a', label: '启用', choices: yes }} value="1" />
    </QueryClientProvider>,
  )
  expect(screen.getByText('账号').getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByText('邮箱'))
  expect(select).toHaveBeenCalledWith(1)
  expect(screen.getByText('是')).toBeTruthy()
})
it('请求未完成时阻止重复提交，异常后解除锁定', async () => {
  const job = vi.fn(async () => {
    throw new Error('失败')
  })
  const view = renderHook(useTask)
  await act(async () => {
    await Promise.all([view.result.current.run(job), view.result.current.run(job)])
  })
  expect(job).toHaveBeenCalledTimes(1)
  await act(async () => view.result.current.run(job))
  expect(job).toHaveBeenCalledTimes(2)
  expect(view.result.current.busy).toBe(false)
})
it('动态字段只改目标值，多选序列化为字符串', () => {
  const change = vi.fn()
  const kit = {
    Control: ({ field, value, onChange }: ControlProps) => (
      <input aria-label={field.label} value={String(value)} onChange={(e) => onChange(e.target.value)} />
    ),
  } as Kit
  render(
    <QueryClientProvider client={cache}>
      <UI.Provider value={kit}>
        <Fields
          fields={[{ key: 'text', kind: 'textarea', label: '名称', required: true }]}
          row={{ text: 'a', version: 1 }}
          set={change}
        />
        <Pick label="角色" value="1" items={yes} multi onChange={change} />
        <Value field={{ key: 'x', kind: 'bool', label: '可用', choices: yes }} value="0" />
        <Value field={{ key: 'x', label: '说明' }} value={null} />
      </UI.Provider>
    </QueryClientProvider>,
  )
  fireEvent.change(screen.getByLabelText('名称'), { target: { value: 'b' } })
  expect(change).toHaveBeenCalledWith({ version: 1, text: 'b' })
  fireEvent.change(screen.getByLabelText('角色'), { target: { value: '1,2' } })
  expect(change).toHaveBeenCalledWith('1,2')
  expect(screen.getByText('否')).toBeTruthy()
  expect(screen.getByText('—')).toBeTruthy()
})
it('表格随视口变化并释放订阅', () => {
  const media = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }
  vi.stubGlobal('matchMedia', () => media)
  const view = renderHook(useWide)
  expect(view.result.current).toBe(false)
  media.matches = true
  act(() => media.addEventListener.mock.calls[0][1]())
  expect(view.result.current).toBe(true)
  view.unmount()
  expect(media.removeEventListener).toHaveBeenCalledOnce()
  vi.unstubAllGlobals()
})
it('失焦实时校验、密码强度条、UTF-8字节计数与树搜索高亮', () => {
  expect(utf8Bytes('中文ab')).toBe(8)
  expect(passwordChecks('Aa1!56').every((c) => c.ok)).toBe(true)
  expect(highlightParts('System菜单Menu', 'menu')).toEqual([
    { text: 'System菜单', hit: false },
    { text: 'Menu', hit: true },
  ])
  expect(highlightParts('Menu', '')).toEqual([{ text: 'Menu', hit: false }])
  const change = vi.fn()
  const kit = {
    Control: ({ field, value, onChange }: ControlProps) => (
      <input aria-label={field.label} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
    ),
  } as Kit
  const { rerender } = render(
    <QueryClientProvider client={cache}>
      <UI.Provider value={kit}>
        <Fields
          fields={[
            { key: 'email', label: '邮箱', kind: 'email', required: true },
            { key: 'newPassword', label: '新密码', kind: 'password', rule: 'password' },
            { key: 'sign', label: '签名', kind: 'textarea', max: 10 },
          ]}
          row={{ email: 'bad', newPassword: 'ab', sign: '测试签名' }}
          set={change}
        />
      </UI.Provider>
    </QueryClientProvider>,
  )
  expect(screen.getByText('12 / 10 字节')).toBeTruthy()
  expect(screen.getByLabelText('密码强度提示')).toBeTruthy()
  fireEvent.blur(screen.getByLabelText('邮箱'))
  expect(screen.getByText('邮箱格式不正确')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('邮箱'), { target: { value: 'a@b.com' } })
  rerender(
    <QueryClientProvider client={cache}>
      <UI.Provider value={kit}>
        <Fields
          fields={[
            { key: 'email', label: '邮箱', kind: 'email', required: true },
            { key: 'newPassword', label: '新密码', kind: 'password', rule: 'password' },
            { key: 'sign', label: '签名', kind: 'textarea', max: 10 },
          ]}
          row={{ email: 'a@b.com', newPassword: 'ab', sign: '测试' }}
          set={change}
        />
      </UI.Provider>
    </QueryClientProvider>,
  )
  expect(screen.queryByText('邮箱格式不正确')).toBeNull()
})
it('表格列显示与密度偏好本地持久化及异常兜底', () => {
  const key = 'opsli-table-pref:test:users'
  localStorage.removeItem(key)
  expect(readTablePref(key)).toEqual({ hidden: [], density: '标准' })
  persist(key, { hidden: ['remark', 'loginIp'], density: '紧凑' })
  expect(readTablePref(key)).toEqual({ hidden: ['remark', 'loginIp'], density: '紧凑' })
  localStorage.setItem(key, '{bad-json')
  expect(readTablePref(key)).toEqual({ hidden: [], density: '标准' })
  localStorage.setItem(key, JSON.stringify({ hidden: 'invalid', density: '异常值' }))
  expect(readTablePref(key)).toEqual({ hidden: [], density: '标准' })
  localStorage.removeItem(key)
})

it('短字典用单选，较长选项、多选项和查询条件保留下拉', () => {
  const kit = { Control: ({ field }: ControlProps) => <span>{field.kind}</span> } as Kit
  const field = {
    key: 'status',
    label: '状态',
    kind: 'select',
    filter: 'EQ',
    autoRadio: true,
    choices: yes,
  } as const
  render(
    <QueryClientProvider client={cache}>
      <UI.Provider value={kit}>
        <Fields
          fields={[
            field,
            { ...field, key: 'long', choices: [...yes, { label: '超过八个字符的长文本', value: '2' }] },
            {
              ...field,
              key: 'many',
              choices: [...yes, { label: '甲', value: '2' }, { label: '乙', value: '3' }],
            },
            ...filters([field]),
          ]}
          row={{}}
          set={vi.fn()}
        />
      </UI.Provider>
    </QueryClientProvider>,
  )
  expect(screen.getAllByText('radio')).toHaveLength(1)
  expect(screen.getAllByText('select')).toHaveLength(3)
})

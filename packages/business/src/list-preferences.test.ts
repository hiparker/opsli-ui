import { afterEach, expect, it, vi } from 'vitest'
import { arrange, persist, readFilters, readTablePref, restore, snapshot } from './list-preferences'
import { filters, validate } from '@opsli/shared'
import { matchEntries } from './workbench'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})
const fields = [
  { key: 'name', label: '姓名' },
  { key: 'code', label: '工号' },
  { key: 'email', label: '邮箱' },
]
it('列顺序剔除失效和重复列，新增列可见，树表首列不可移动或隐藏', () => {
  const layout = { order: ['gone', 'email', 'email', 'name'], hidden: ['name', 'email', 'gone'] }
  expect(arrange(fields, layout, 'name')).toEqual({
    ordered: [fields[0], fields[2], fields[1]],
    hidden: ['email'],
  })
  expect(arrange(fields, { hidden: ['name', 'code', 'email'] })).toEqual({
    ordered: fields,
    hidden: ['code', 'email'],
  })
  expect(arrange(fields, { hidden: [], order: ['code'] })).toEqual({
    ordered: [fields[1], fields[0], fields[2]],
    hidden: [],
  })
})
it('沿用原有列配置，新配置优先且不改动原键，无账号时不读写', () => {
  const initial = { hidden: ['name'], density: '紧凑' }
  persist('legacy', initial)
  expect(readTablePref('A', 'legacy')).toEqual(initial)
  const next = { hidden: [], density: '标准', order: ['code', 'name'] }
  expect(persist('A', next)).toBe(true)
  expect(readTablePref('A', 'legacy')).toEqual(next)
  expect(readTablePref('B', 'legacy')).toEqual(initial)
  expect(readTablePref('', 'legacy')).toEqual({ hidden: [], density: '标准' })
  expect(persist('', next)).toBe(false)
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error('quota')
  })
  expect(persist('A', [])).toBe(false)
})
it('筛选只恢复合法字段，拒绝旧组织、异常时间范围、伪造条件与对象', () => {
  const filters = [
    ...fields,
    { key: 'orgIdGroup', label: '组织', choices: [{ value: '1', label: '一组' }] },
    { key: 'time_BEGIN', label: '从' },
    { key: 'time_END', label: '至' },
  ]
  const form = { name: '张三', orgIdGroup: '1', code: 0 }
  expect(
    snapshot(filters, { ...form, pageNo: 2, tenantId_EQ: '1', email: ' ', name_ORDER: 'ASC' }),
  ).toEqual(form)
  expect(snapshot(filters, { orgIdGroup: 'org_all' })).toEqual({})
  expect(restore(filters, form)).toEqual(form)
  for (const invalid of [
    {},
    { code: {} },
    { ...form, orgIdGroup: '999' },
    { ...form, tenantId_EQ: '10' },
    { ...form, time_BEGIN: '2026-11-11', time_END: '2025-12-10' },
  ])
    expect(restore(filters, invalid)).toBeNull()
})
it('读取方案忽略损坏、重复和超限记录', () => {
  expect(readFilters('test')).toEqual([])
  const a = { name: '一组', values: { code: 1 } }
  localStorage.setItem('test', JSON.stringify([null, {}, a, { name: '失效', values: [] }, a]))
  expect(readFilters('test')).toEqual([a])
  persist(
    'test',
    Array.from({ length: 11 }, (_, i) => ({ ...a, name: String(i) })),
  )
  expect(readFilters('test')).toHaveLength(10)
})
it('全局搜索优先精确名称，支持多个关键词、大小写、路径和最近访问排序', () => {
  const entries = [
    { group: '系统', label: '角色管理', path: '/roles' },
    { group: '管理', label: '角色', path: '/r' },
    { group: '常用操作', label: '切换主题', path: 'action:切换主题' },
  ]
  expect(matchEntries(entries, '角色', ['/roles'])).toEqual([entries[1], entries[0]])
  expect(matchEntries(entries, '', ['/r'])[0]).toBe(entries[1])
  expect(matchEntries(entries, ' 系统   ROLES ')).toEqual([entries[0]])
  expect(matchEntries(entries, '角色管')).toEqual([entries[0]])
  expect(matchEntries(entries, '色管')).toEqual([entries[0]])
  expect(matchEntries(entries, 'action:')).toEqual([])
  expect(matchEntries(entries, '常用 切换')).toEqual([entries[2]])
})
it('列宽清除错误值并限制范围，左侧固定最多两列，保留其余顺序', () => {
  localStorage.setItem(
    'layout',
    JSON.stringify({
      widths: { name: -5, code: 'bad', email: 999 },
      frozen: ['email', 'email', 'code', 'name'],
    }),
  )
  const pref = readTablePref('layout')
  expect(pref.widths).toEqual({ name: 96, email: 480 })
  expect(pref.frozen).toEqual(['email', 'code'])
  expect(arrange(fields, pref).ordered.map((f) => f.key)).toEqual(['email', 'code', 'name'])
})

it('数值区间按数值校验，保留零，拒绝已失效的参数', () => {
  const fields = ['amount_BEGIN', 'amount_END'].map((key) => ({ key, label: '金额', kind: 'number' }))
  const range = { amount_BEGIN: '2', amount_END: '10' }
  expect(restore(fields, range)).toEqual(range)
  expect(restore(fields, { amount_BEGIN: 0, amount_END: -1 })).toBeNull()
  expect(restore(fields, { ...range, tenantId_EQ: '1' })).toBeNull()
})

it('组合方案兼容单值并逐项验证可选字典、数量上限和字段权限', () => {
  const fields = [
    { key: 'name_LIKE', label: '客户', filter: 'LIKE', alternatives: true },
    {
      key: 'state_EQ',
      label: '状态',
      filter: 'EQ',
      alternatives: true,
      choices: [
        { value: '0', label: '禁用' },
        { value: '1', label: '启用' },
      ],
    },
    { key: 'issued_BEGIN', label: '开票日期从', filter: 'RANGE' },
  ]
  const group = { name_LIKE: ['甲,乙', '丙'], state_EQ: ['0', '1'] }
  expect(restore(fields, group)).toEqual(group)
  expect(restore(fields, { state_EQ: '0' })).toEqual({ state_EQ: '0' })
  expect(restore(fields, { name_LIKE: '甲,乙' })).toEqual({ name_LIKE: '甲,乙' })
  expect(restore(fields, { state_EQ: ['0', '2'] })).toBeNull()
  expect(restore(fields, { issued_BEGIN: ['2026-01-01', '2026-01-02'] })).toBeNull()
  expect(
    restore(
      fields.map((f) => ({ ...f, alternatives: false })),
      group,
    ),
  ).toBeNull()
  expect(restore(fields.slice(1), group)).toBeNull()
  for (const invalid of [
    [],
    ['甲'],
    ['甲', '甲'],
    ['甲', ' '],
    ['%', '乙'],
    ['甲', null],
    [['甲'], '乙'],
    ['甲', 'a'.repeat(129)],
    Array.from({ length: 9 }, (_, i) => String(i)),
  ])
    expect(restore(fields, { name_LIKE: invalid })).toBeNull()
})

it('数字等值支持多个值，范围、日期和未开放字段保持单值', () => {
  const fields = filters(
    [
      { key: 'price', label: '价格', kind: 'number', filter: 'EQ' },
      { key: 'qty', label: '数量', kind: 'number', filter: 'RANGE' },
      { key: 'day', label: '日期', kind: 'date', filter: 'EQ' },
      { key: 'state', label: '状态', kind: 'select', dict: 'states', filter: 'EQ' },
      { key: 'code', label: '编号', filter: 'LIKE' },
    ],
    ['price', 'qty', 'day', 'state'],
  )
  const values = { price_EQ: ['0', '5.95'], state_EQ: ['0', '1'], qty_BEGIN: '1' }
  expect(restore(fields, values)).toEqual(values)
  expect(validate(fields, values)).toBe('')
  for (const key of ['qty_BEGIN', 'qty_END', 'day_EQ', 'code_LIKE'])
    expect(restore(fields, { [key]: ['1', '2'] })).toBeNull()
  expect(restore(fields, { price_EQ: ['1', '2e6'] })).toBeNull()
  expect(validate(fields, { price_EQ: ['1', '无效'] })).toContain('数字')
})

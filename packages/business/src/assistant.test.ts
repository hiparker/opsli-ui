import { it, expect } from 'vitest'
import {
  assistantContext,
  initialAnalysis,
  clarification,
  localIntent,
  nextAnalysis,
  overviewField,
  recommendations,
} from './assistant'
import { records } from './statistics'
const name = { key: 'name', label: '姓名', filter: 'LIKE' }
const type = { key: 'type', label: '分类', filter: 'EQ' }
const date = { key: 'issued', label: '日期', filter: 'RANGE', kind: 'date' }
const fields = [name, type, date]
const base = initialAnalysis(fields)
const money = { id: 'sum.paid', label: '实付合计' }
const metrics = [records, money]
it('概览优先分类，未声明业务时间时不猜日期', () => {
  expect(overviewField(fields)).toBe(type)
  expect(overviewField([name, { ...type, dict: 'options' }]).key).toBe('type')
  expect(overviewField([date])).toBe(date)
  expect(overviewField([name])).toBe(name)
  expect(localIntent('都有啥数据？', base, fields, metrics)).toEqual({ intent: 'overview' })
  expect(localIntent('哪种最多', base, fields, metrics)).toMatchObject({
    intent: 'analyze',
    plan: { metric: 'count', group: 'type' },
  })
  expect(localIntent('只看第二种', base, fields, metrics)).toEqual({ intent: 'detail', index: 2 })
  expect(localIntent('展开第3组', base, fields, metrics)).toEqual({ intent: 'detail', index: 3 })
  expect(localIntent('按月看趋势', base, [name], metrics)).toEqual({ intent: 'clarify', reason: 'date' })
  expect(localIntent('按月看趋势', base, fields, metrics)).toMatchObject({
    plan: { chart: 'line', grain: 'month' },
  })
  expect(localIntent('按金额统计', base, fields, [records])).toMatchObject({
    intent: 'clarify',
    reason: 'metric',
  })
  expect(localIntent('删除所有', base, fields, metrics)).toEqual({
    intent: 'clarify',
    reason: 'unsupported',
  })
  expect(localIntent('分析北京的业务', base, fields, metrics)).toBeUndefined()
})
it('追问沿用指标和附加条件，模型上下文只传已声明的键', () => {
  const step = nextAnalysis(
    { intent: 'filter', filters: { name_LIKE: '敏感值' } },
    '提问原文',
    base,
    fields,
    metrics,
    {},
  )
  const next = nextAnalysis(
    { intent: 'analyze', plan: { metric: money.id, group: 'issued', chart: 'line', grain: 'day' } },
    '按日',
    step,
    fields,
    metrics,
    {},
  )
  expect(next.extra).toEqual({ name_LIKE: '敏感值' })
  const context = assistantContext(next, fields, { tenantId_EQ: '私有', pageNo: 1 })
  expect(context).toEqual({
    keys: ['name_LIKE'],
    editable: ['name_LIKE'],
    plan: { group: 'issued', metric: money.id, grain: 'day', chart: 'line' },
  })
  expect(localIntent('改按姓名', next, fields, metrics)).toMatchObject({
    plan: { group: 'name', metric: money.id },
  })
  expect(localIntent('记录数', next, fields, metrics)).toMatchObject({
    plan: { group: 'issued', grain: 'day', metric: 'count' },
  })
  expect(() =>
    nextAnalysis(
      { intent: 'filter', filters: { issued_END: '2026-01-01' } },
      '查询',
      base,
      fields,
      metrics,
      { issued_BEGIN: '2026-02-01' },
    ),
  ).toThrow('冲突')
  expect(() =>
    nextAnalysis({ intent: 'filter', filters: { tenantId_EQ: '其他' } }, '查询', base, fields, metrics, {}),
  ).toThrow('不匹配')
  expect(() =>
    nextAnalysis({ intent: 'filter', filters: { name_LIKE: '覆盖' } }, '查询', base, fields, metrics, {
      name_LIKE: '既有',
    }),
  ).toThrow('冲突')
})
it('澄清仅展示当前开放字段，不复述模型原文', () => {
  for (const reason of ['date', 'filter', 'index', 'group', 'metric', 'unsupported'] as const) {
    const hint = clarification(reason, fields, metrics, 2)
    expect(hint.message).toBeTruthy()
    for (const option of hint.options) expect(localIntent(option, base, fields, metrics)).toBeDefined()
  }
  expect(clarification('date', [name], metrics, 0).message).toContain('没有')
  expect(clarification('index', [name], metrics, 0).options).toHaveLength(0)
})
it('追加条件、换指标和分组保留兼容的对比周期，显式查看趋势才切换', () => {
  const window = 'issued:year:2026:previous:rise'
  const start = nextAnalysis(
    { intent: 'analyze', plan: { group: 'type', metric: money.id, chart: 'bar', window } },
    '按分类看变化',
    base,
    fields,
    metrics,
    {},
  )
  const focused = nextAnalysis(
    { intent: 'filter', filters: { name_LIKE: '张' } },
    '只看姓张的',
    start,
    fields,
    metrics,
    {},
  )
  expect(focused).toMatchObject({ window, metric: money, view: '柱状图', extra: { name_LIKE: '张' } })
  expect(localIntent('按日期分组', focused, fields, metrics)).toMatchObject({
    plan: { group: 'issued', grain: 'year', window, chart: 'bar' },
  })
  expect(localIntent('记录数', focused, fields, metrics)).toMatchObject({
    plan: { group: 'type', metric: 'count', window },
  })
  expect(localIntent('按月看趋势', focused, fields, metrics)).toEqual({
    intent: 'analyze',
    plan: { group: 'issued', metric: money.id, grain: 'month', chart: 'line' },
  })
})

it('已授权别名直接定位指标，同名歧义要求澄清，推荐不带出分组内容', () => {
  const allowed = [records, { ...money, aliases: ['到账金额', '营业额'] }]
  expect(localIntent('营业额是多少？', base, fields, allowed)).toMatchObject({ plan: { metric: money.id } })
  expect(
    localIntent('看到账金额', base, fields, [
      ...allowed,
      { id: 'avg.paid', label: '平均值', aliases: ['到账金额'] },
    ]),
  ).toEqual({ intent: 'clarify', reason: 'metric' })
  expect(localIntent('营业额', base, fields, [records])).toMatchObject({ intent: 'clarify' })
  const groups = [
    { count: 2, key: 'abc', value: '不应出现的值' },
    { count: 1, key: 'b' },
  ]
  const questions = recommendations(base, fields, allowed, groups)
  expect(questions).toContain('看实付合计')
  expect(questions.join('')).not.toContain(groups[0].value)
  expect(recommendations(base, fields, allowed, [])).toEqual([])
  for (const q of questions) expect(localIntent(q, base, fields, allowed)).toBeDefined()
  const current = { ...base, window: 'issued:month:2026-02:previous:decrease' }
  const next = recommendations(current, fields, allowed, groups, {
    kind: 'fall',
    groups: 0,
    percent: '-40',
  })
  expect(next).toContain('哪组增加最多？')
  expect(localIntent(next[0], current, fields, allowed)).toMatchObject({
    plan: { window: 'issued:month:2026-02:previous:rise' },
  })
  expect(recommendations({ ...base, field: date }, fields, allowed, groups)).toContain('按分类分组')
})
it('关联指标仅接受授权的固定分组，不允许换组、套用对比周期或使用已撤销的授权', () => {
  const related = {
    id: 'related.lines',
    label: '明细金额合计',
    relationGroup: 'type',
    dimension: '类别',
    category: '主子表联合分析',
  }
  const options = [records, related]
  const selected = localIntent('明细金额合计', base, fields, options)
  expect(selected).toEqual({ intent: 'analyze', plan: { group: 'type', metric: related.id, chart: 'bar' } })
  if (selected?.intent !== 'analyze') throw Error()
  const result = nextAnalysis(selected, '明细金额合计', base, fields, options, {})
  expect(result.metric).toEqual(related)
  expect(recommendations(result, fields, options, [{ key: 'a', count: 1 }])).toContain('查看第一组明细')
  expect(() => nextAnalysis(selected, '明细金额合计', base, fields, [records], {})).toThrow('不匹配')
  for (const invalid of [{ group: 'name' }, { window: 'issued:month:2026-02:previous:rise' }]) {
    expect(() =>
      nextAnalysis({ ...selected, plan: { ...selected.plan, ...invalid } }, 'q', base, fields, options, {}),
    ).toThrow('不匹配')
  }
})

it('按提问中的维度统计最多的记录，不沿用上次的姓名分组', () => {
  const current = { ...base, field: name }
  const kind = { ...type, label: '类型' }
  const brand = { key: 'brand', label: '汽车品牌', filter: 'EQ' }
  const available = [name, kind, brand]
  for (const question of [
    '那个类型数据最多',
    '哪个类型的数据最多？',
    '帮我看看，哪种类型的记录数最多啊',
    '数据量最多的是哪一类？',
    '按类型分组，哪组最多',
    '请问什么类别数量最多',
  ]) {
    expect(localIntent(question, current, available, metrics), question).toMatchObject({
      intent: 'analyze',
      plan: { metric: 'count', group: 'type', chart: 'bar' },
    })
  }
  expect(localIntent('哪个品牌的记录最多', current, available, metrics)).toMatchObject({
    plan: { group: 'brand' },
  })
  expect(localIntent('哪个最多', current, available, metrics)).toMatchObject({ plan: { group: 'name' } })
  expect(localIntent('哪个类型最多', current, fields, metrics)).toMatchObject({ plan: { group: 'type' } })
  expect(localIntent('哪个类型最多', current, [name], metrics)).toEqual({
    intent: 'clarify',
    reason: 'group',
  })
  expect(
    localIntent('哪个品牌最多', current, [brand, { ...brand, key: 'other', label: '商品品牌' }], metrics),
  ).toEqual({ intent: 'clarify', reason: 'group' })
  for (const question of [
    '本月哪个类型最多',
    '哪个类型金额最多',
    '哪个类型的数据增加最多',
    '哪个类型最多只看已付',
    '哪个类型最少',
  ]) {
    expect(localIntent(question, current, available, metrics), question).toBeUndefined()
  }
})

it('询问有哪些类型时直接按可见车型分组，歧义时澄清，保留额外条件给模型', () => {
  const car = { ...type, key: 'carType', label: '车型' }
  const brand = { ...type, key: 'brand', label: '汽车品牌' }
  const available = [name, car, brand]
  const current = initialAnalysis(available)
  for (const question of ['有什么类型', '有哪些车型', '车型有哪些？', '都有啥类型']) {
    expect(localIntent(question, current, available, metrics), question).toMatchObject({
      intent: 'analyze',
      plan: { metric: 'count', group: 'carType', chart: 'bar' },
    })
  }
  expect(localIntent('都有什么品牌', current, available, metrics)).toMatchObject({
    plan: { group: 'brand' },
  })
  expect(localIntent('有什么类型', current, [...available, type], metrics)).toEqual({
    intent: 'clarify',
    reason: 'group',
  })
  expect(localIntent('有什么类型的汽车价格超过十万', current, available, metrics)).toBeUndefined()
})

it('追问可新增、并入、替换、移除条件，变更不污染上一步或固定条件', () => {
  const applied = { issued_BEGIN: '2026-01-01', tenantId_EQ: '私有租户' }
  const first = nextAnalysis(
    { intent: 'filter', filters: { name_LIKE: '原始客户', type_EQ: '甲' } },
    '问题一',
    base,
    fields,
    metrics,
    applied,
  )
  const second = nextAnalysis(
    { intent: 'filter', filters: { name_LIKE: '新增客户' }, append: ['name_LIKE'] },
    '问题二',
    first,
    fields,
    metrics,
    applied,
  )
  expect(second.extra).toEqual({ name_LIKE: ['原始客户', '新增客户'], type_EQ: '甲' })
  expect(first.extra).toEqual({ name_LIKE: '原始客户', type_EQ: '甲' })
  expect(assistantContext(second, fields, applied)).toEqual({
    plan: { metric: 'count', group: 'type', chart: 'bar' },
    keys: ['name_LIKE', 'type_EQ', 'issued_BEGIN'],
    editable: ['type_EQ', 'name_LIKE'],
  })
  const third = nextAnalysis(
    {
      intent: 'analyze',
      plan: { group: 'name', metric: 'count', chart: 'pie', filters: { name_LIKE: '乙' } },
      remove: ['type_EQ'],
    },
    '问题三',
    second,
    fields,
    metrics,
    applied,
  )
  expect(third.extra).toEqual({ name_LIKE: '乙' })
  expect(third.view).toBe('占比图')
  expect(localIntent('移除姓名条件', third, fields, metrics)).toEqual({
    intent: 'filter',
    remove: ['name_LIKE'],
  })
  const last = nextAnalysis(
    { intent: 'filter', remove: ['name_LIKE'] },
    '移除',
    third,
    fields,
    metrics,
    applied,
  )
  expect(last.extra).toEqual({})
  expect(last.view).toBe('占比图')
  expect(last.field.key).toBe('name')
  expect(applied.issued_BEGIN).toBe('2026-01-01')
})

it('拒绝移除固定条件、修改租户、冲突操作、类型不符和超出已有组合筛选上限的追加', () => {
  const applied = { issued_BEGIN: '2026-01-01' }
  const start = nextAnalysis(
    { intent: 'filter', filters: { name_LIKE: '原值', issued_END: '2026-02-01' } },
    '只看',
    base,
    fields,
    metrics,
    applied,
  )
  for (const action of [
    { remove: ['issued_BEGIN'] },
    { remove: ['tenantId_EQ'] },
    { remove: ['name_LIKE', 'name_LIKE'] },
    { filters: { name_LIKE: '甲' }, remove: ['name_LIKE'] },
    { append: ['name_LIKE'] },
    { append: ['issued_END'], filters: { issued_END: '2026-03-01' } },
    { append: ['name_LIKE'], filters: { name_LIKE: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] } },
    { filters: { orgId_EQ: '外部' } },
    { filters: { name_LIKE: ['a', {}] } },
    { filters: { name_LIKE: ' ' } },
    { filters: { issued_END: '2025-01-01' } },
    { filters: { statsMetric: 'sum.money' } },
    { filters: JSON.parse('{"__proto__":"x"}') },
  ])
    expect(() =>
      nextAnalysis({ intent: 'filter', ...action }, '输入', start, fields, metrics, applied),
    ).toThrow()
  expect(start.extra).toEqual({ name_LIKE: '原值', issued_END: '2026-02-01' })
})

it('交叉分析在追加条件和换轴时保留多个指标，上下文不带问题、筛选值或汇总数', () => {
  const plan = {
    chart: 'pivot' as const,
    group: 'type',
    column: 'issued',
    columnGrain: 'month' as const,
    metric: 'count',
    extraMetrics: ['sum.paid'],
  }
  const current = nextAnalysis({ intent: 'analyze', plan }, '私有问题', base, fields, metrics, {})
  const filtered = nextAnalysis(
    { intent: 'filter', filters: { name_LIKE: '私有值' } },
    '追问',
    current,
    fields,
    metrics,
    {},
  )
  expect(assistantContext(filtered, fields, {})).toEqual({
    plan,
    keys: ['name_LIKE'],
    editable: ['name_LIKE'],
  })
  expect(recommendations(filtered, fields, metrics, [{ key: 'n', count: 1 }])).toContain('交换行列')
  const swap = localIntent('交换行列', filtered, fields, metrics)
  expect(swap?.intent).toBe('analyze')
  if (swap?.intent !== 'analyze') throw Error()
  const swapped = nextAnalysis(swap, '交换行列', filtered, fields, metrics, {})
  expect(assistantContext(swapped, fields, {}).plan).toEqual({
    chart: 'pivot',
    group: 'issued',
    grain: 'month',
    column: 'type',
    metric: 'count',
    extraMetrics: ['sum.paid'],
  })
  expect(swapped.extra).toEqual(filtered.extra)
  expect(localIntent('改按姓名分组', filtered, fields, metrics)).toMatchObject({
    plan: { ...plan, group: 'name' },
  })
  expect(localIntent('按日期分组', filtered, fields, metrics)).toEqual({
    intent: 'clarify',
    reason: 'group',
  })
  expect(() =>
    nextAnalysis({ intent: 'filter', remove: ['name_LIKE'] }, '权限变化', filtered, fields, [records], {}),
  ).toThrow()
})

it('多指标允许单轴，拒绝隐藏列、重复或越权指标、混入关联或跨期计划', () => {
  const plan = { chart: 'pivot' as const, group: 'type', metric: 'count', extraMetrics: ['sum.paid'] }
  const allowed = [...metrics, { id: 'related.lines', label: '关联', relationGroup: 'type' }]
  const run = (patch: object) =>
    nextAnalysis({ intent: 'analyze', plan: { ...plan, ...patch } }, '汇总', base, fields, allowed, {})
  expect(run({}).pivot?.extraMetrics).toEqual(['sum.paid'])
  expect(run({ column: 'name', extraMetrics: undefined }).pivot?.column).toEqual(name)
  for (const patch of [
    { column: 'tenantId' },
    { column: 'type' },
    { column: 'issued' },
    { columnGrain: 'day' },
    { extraMetrics: [] },
    { extraMetrics: ['count'] },
    { extraMetrics: ['sum.paid', 'sum.paid'] },
    { extraMetrics: ['avg.paid'] },
    { extraMetrics: ['related.lines'] },
    { extraMetrics: 'sql' },
    { chart: 'bar' },
    { window: 'issued:month:2026-12:previous:change' },
  ]) {
    expect(() => run(patch)).toThrow()
  }
})

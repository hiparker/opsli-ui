import { expect, it } from 'vitest'
import { difference, examples, readPlan, type Plan } from './analysis'
import { records } from './statistics'

const fields = [
  { key: 'customer', label: '客户', filter: 'LIKE' },
  { key: 'paid', label: '实付', kind: 'number', filter: 'RANGE' },
  { key: 'issued', label: '开票日期', kind: 'date', filter: 'RANGE' },
]
const metrics = [records, { id: 'sum.paid', label: '实付合计' }]
const plan: Plan = {
  group: 'customer',
  metric: 'sum.paid',
  chart: 'bar',
  filters: { paid_BEGIN: '5' },
  window: 'issued:month:2026-12:previous:decrease',
}
it('只接受当前列表的分组、指标和筛选，不覆盖已生效条件', () => {
  const applied = { customer_LIKE: '甲' }
  const ready = readPlan(plan, '分析', fields, metrics, applied)
  expect(ready.view).toBe('柱状图')
  expect(ready.conditions.map((f) => f.key)).toEqual(['paid_BEGIN'])
  expect(ready.extra).toEqual(plan.filters)
  expect(applied).toEqual({ customer_LIKE: '甲' })
  expect(readPlan(plan, '分析', fields, metrics, { paid_BEGIN: '5' }).extra).toEqual({})
  expect(() => readPlan(plan, '分析', fields, metrics, { paid_BEGIN: '4' })).toThrow('冲突')
  expect(() => readPlan(plan, '分析', fields, metrics, { issued_BEGIN: '2026-12-01' })).toThrow('截断')
  for (const patch of [
    { group: 'tenantId' },
    { metric: 'avg.paid' },
    { filters: { tenantId_EQ: '1' } },
    { filters: { customer_LIKE: {} } },
    { chart: 'line' },
    { chart: 'pie' },
    { grain: 'month' },
    { window: 'bad' },
    { window: 'customer:month:2026-12:previous:rise' },
  ]) {
    expect(() => readPlan({ ...plan, ...patch } as Plan, '分析', fields, metrics, {})).toThrow('不匹配')
  }
})
it('日期趋势、分类占比与示例均来自开放的字段和指标', () => {
  expect(
    readPlan({ group: 'issued', metric: 'count', grain: 'day', chart: 'line' }, '分析', fields, metrics, {})
      .view,
  ).toBe('趋势图')
  expect(
    readPlan({ group: 'customer', metric: 'count', chart: 'pie' }, '分析', fields, metrics, {}).view,
  ).toBe('占比图')
  expect(examples(fields, metrics).join('')).toContain('开票日期')
  expect(examples(fields.slice(0, 1), [records])).toEqual(['按客户统计记录数', '按客户看记录数占比'])
})
it('摘要使用后端精确差额，不从分页数据推算总额', () => {
  expect(difference({ period: '2026-01', amount: '0', delta: '9007199254740993.5' })).toBe(
    '增加 9,007,199,254,740,993.5',
  )
  expect(difference({ period: '2026-01', amount: '10', delta: '-1', percent: '-10' })).toBe(
    '减少 1（-10%）',
  )
  expect(difference({ period: '2026-01', delta: '0' })).toBe('持平')
  expect(difference({ period: '2026-01' })).toBe('无基期')
})

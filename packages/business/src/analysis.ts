import { filters, type Field, type Row } from '@opsli/shared'
import { grains, type Grain, type Metric, type Comparison, formatAmount, changeText } from './statistics'

export type Plan = {
  group: string
  metric: string
  chart: 'bar' | 'line' | 'pie' | 'pivot'
  column?: string
  columnGrain?: Grain
  extraMetrics?: string[]
  grain?: Grain
  window?: string
  filters?: Row
}
export type Analysis = {
  question: string
  pivot?: { column?: Field; columnGrain?: Grain; extraMetrics: string[] }
  field: Field
  metric: Metric
  grain: number
  view: string
  window?: string
  extra: Row
  conditions: Field[]
}
const charts = { bar: '柱状图', line: '趋势图', pie: '占比图', pivot: '透视表' }
const date = (f: Field) => f.kind === 'datetime' || f.kind === 'date'

export function readPlan(
  plan: Plan,
  question: string,
  dimensions: Field[],
  metrics: Metric[],
  applied: Row,
): Analysis {
  const field = dimensions.find((f) => f.key === plan?.group)
  const metric = metrics.find((m) => m.id === plan?.metric)
  const invalid = '分析方案与当前列表不匹配，请检查指标或改用手动统计'
  if (
    !field ||
    !metric ||
    (metric.relationGroup &&
      (plan.group !== metric.relationGroup || plan.window || plan.chart !== 'bar')) ||
    !Object.hasOwn(charts, plan.chart) ||
    (date(field) ? !plan.grain || !grains.includes(plan.grain) : plan.grain !== undefined) ||
    (plan.chart === 'line' && !date(field)) ||
    (plan.chart === 'pie' && metric.id !== 'count')
  )
    throw Error(invalid)
  let pivot: Analysis['pivot']
  if (plan.chart === 'pivot') {
    const column = dimensions.find((f) => f.key === plan.column)
    const extraMetrics = plan.extraMetrics === undefined ? [] : plan.extraMetrics
    if (
      (plan.column !== undefined && (!column || column.key === field.key)) ||
      (column && date(column)
        ? !plan.columnGrain || !grains.includes(plan.columnGrain)
        : plan.columnGrain !== undefined) ||
      !Array.isArray(extraMetrics) ||
      (!column && !extraMetrics.length) ||
      (plan.extraMetrics !== undefined && !extraMetrics.length) ||
      new Set([metric.id, ...extraMetrics]).size !== extraMetrics.length + 1 ||
      extraMetrics.some((id) => !metrics.some((m) => m.id === id && !m.relationGroup))
    )
      throw Error(invalid)
    pivot = { column, columnGrain: plan.columnGrain, extraMetrics }
  } else if (plan.column !== undefined || plan.columnGrain !== undefined || plan.extraMetrics !== undefined)
    throw Error(invalid)
  const extra: Row = {}
  const conditions: Field[] = []
  const allowed = filters(
    dimensions,
    dimensions.map((f) => f.key),
  )
  for (const [key, value] of Object.entries(plan.filters ?? {})) {
    const condition = allowed.find((f) => f.key === key)
    if (
      !condition ||
      !(
        typeof value === 'string' ||
        (Array.isArray(value) && value.length > 1 && value.every((v) => typeof v === 'string'))
      )
    )
      throw Error(invalid)
    if (applied[key] != null && applied[key] !== '') {
      if (JSON.stringify(applied[key]) !== JSON.stringify(value))
        throw Error(condition.label + '与列表条件冲突，请先调整列表筛选')
      continue
    }
    extra[key] = value
    conditions.push(condition)
  }
  if (plan.window !== undefined) {
    const [key, grain] = plan.window.split(':')
    if (
      !/^[A-Za-z]\w*:(day|month|year):\d{4}(-\d{2}){0,2}:(previous|yearAgo):(decrease|rise|change)$/.test(
        plan.window,
      ) ||
      !dimensions.some((f) => f.key === key && date(f)) ||
      plan.chart !== 'bar' ||
      (date(field) && (field.key !== key || plan.grain !== grain))
    )
      throw Error(invalid)
    if (
      Object.keys({ ...applied, ...extra }).some(
        (k) =>
          k.startsWith(key + '_') &&
          !k.endsWith('_ORDER') &&
          (extra[k] ?? applied[k]) != null &&
          (extra[k] ?? applied[k]) !== '',
      )
    )
      throw Error('当前日期条件可能截断对比周期，请先清除该日期筛选')
  }
  return {
    question,
    field,
    metric,
    grain: grains.indexOf(plan.grain ?? 'month'),
    view: charts[plan.chart],
    pivot,
    window: plan.window,
    extra,
    conditions,
  }
}

export function examples(dimensions: Field[], metrics: Metric[]) {
  const time = dimensions.find(date)
  const group = dimensions.find((f) => !date(f) && f.kind !== 'number') ?? dimensions[0]
  const metric =
    metrics.find((m) => m.id.startsWith('sum.')) ??
    metrics.find((m) => m.id !== 'count' && !m.id.endsWith('.' + group.key))
  const label = metric?.label ?? '记录数'
  return [
    '按' + group.label + '统计' + label,
    ...(time ? ['按' + time.label + '看每月' + label + '趋势'] : ['按' + group.label + '看记录数占比']),
    ...(time && time !== group
      ? ['按' + time.label + '比较本月和上月，哪些' + group.label + '的' + label + '减少最多？']
      : []),
  ]
}

export function difference(c: Comparison) {
  if (c.delta == null) return changeText(c)
  if (Number(c.delta) === 0) return '持平'
  const change = c.delta.startsWith('-') ? '减少 ' : '增加 '
  return (
    change +
    formatAmount(c.delta.replace(/^-/, '')) +
    (c.percent == null ? '' : '（' + changeText(c) + '）')
  )
}

export type Grain = 'day' | 'month' | 'year'
export type Metric = {
  id: string
  label: string
  aliases?: string[]
  description?: string
  relationGroup?: string
  dimension?: string
  category?: string
}
export type Insight = { kind: 'rise' | 'fall' | 'share'; groups: number; percent: string }
export type Comparison = {
  period: string
  amount?: string | null
  percent?: string | null
  delta?: string | null
}
export type Group = {
  key: string
  value?: string | null
  count: number
  amount?: string | null
  previous?: Comparison | null
  yearAgo?: Comparison | null
}
export type Numbers = (string | null)[]
export type Header = Pick<Group, 'key' | 'value'> & { totals: Numbers }
export type PivotTable = {
  ids: string[]
  column?: string | null
  columnGrain?: Grain | null
  columns: Header[]
  moreColumns: boolean
  rows: { totals: Numbers; cells: Numbers[] }[]
  totals: Numbers
}
export type Statistics = {
  pivot?: PivotTable | null
  field: string
  detailKey?: string | null
  groups: Group[]
  more: boolean
  metrics?: Metric[]
  insights?: Insight[]
  metric?: string
  amount?: string | null
  grain?: Grain
  compared?: boolean
  window?: {
    field: string
    grain: Grain
    current: string
    baseline: string
    mode: string
    sort: string
  } | null
  baseline?: Comparison | null
}
export const records: Metric = { id: 'count', label: '记录数' }
export const grains: Grain[] = ['day', 'month', 'year']

export function formatAmount(value?: string | number | null) {
  if (value == null) return '—'
  const [whole, fraction] = String(value).split('.')
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction ? '.' + fraction : '')
}

export function changeText(change?: Comparison | null) {
  if (!change || change.amount == null) return '无基期'
  if (Number(change.amount) === 0) return '基期为零'
  if (change.percent == null) return '—'
  return (Number(change.percent) > 0 ? '+' : '') + change.percent + '%'
}

export function chartPoints(groups: Group[], count: boolean, trend: boolean, label: (g: Group) => string) {
  const rows = trend ? groups.filter((g) => g.value != null).reverse() : groups
  return rows.map((group) => ({
    group,
    name: label(group),
    value: count ? Number(group.count) : group.amount == null ? null : Number(group.amount),
  }))
}

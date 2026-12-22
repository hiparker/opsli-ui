import { filters, type Field, type Row } from '@opsli/shared'
import { readPlan, type Analysis, type Plan } from './analysis'
import { grains, records, type Metric, type Group, type Insight } from './statistics'
import { groupIssue, reversedRange } from './list-preferences'

export type Reason = 'metric' | 'group' | 'date' | 'filter' | 'unsupported' | 'index' | 'unavailable'
type Changes = { append?: string[]; remove?: string[] }
export type Intent =
  | { intent: 'overview' }
  | ({ intent: 'analyze'; plan: Plan } & Changes)
  | ({ intent: 'filter'; filters?: Row } & Changes)
  | { intent: 'detail'; index: number }
  | { intent: 'clarify'; reason: Reason }

export const isTime = (f: Field) => f.kind === 'date' || f.kind === 'datetime'

export function overviewField(fields: Field[]) {
  return (
    fields.find((f) => f.dict || f.choices) ??
    fields.find((f) => !isTime(f) && /类型|分类|状态|品牌|类别|地区|渠道|部门|行业/.test(f.label)) ??
    fields.find((f) => !isTime(f) && f.kind !== 'number') ??
    fields.find(isTime) ??
    fields[0]
  )
}

export function initialAnalysis(fields: Field[]): Analysis {
  return {
    field: overviewField(fields),
    metric: records,
    grain: 1,
    view: '表格',
    question: '',
    extra: {},
    conditions: [],
  }
}

// Never serialize the question history, group labels, row keys or filter values.
export function assistantContext(current: Analysis, dimensions: Field[], applied: Row) {
  const plan: Plan = {
    group: current.field.key,
    metric: current.metric.id,
    ...(current.pivot?.column ? { column: current.pivot.column.key } : {}),
    ...(current.pivot?.columnGrain ? { columnGrain: current.pivot.columnGrain } : {}),
    ...(current.pivot?.extraMetrics.length ? { extraMetrics: current.pivot.extraMetrics } : {}),
    chart: current.pivot
      ? 'pivot'
      : current.view === '趋势图'
        ? 'line'
        : current.view === '占比图'
          ? 'pie'
          : 'bar',
    ...(isTime(current.field) ? { grain: grains[current.grain] } : {}),
    ...(current.window ? { window: current.window } : {}),
  }
  const values = { ...applied, ...current.extra }
  const keys = filters(dimensions)
    .map((f) => f.key)
    .filter((k) => values[k] != null && values[k] !== '')
  // Preserve the order of edits so an elliptical follow-up can refer to the last field.
  const editable = Object.keys(current.extra).filter(
    (k) => keys.includes(k) && (applied[k] == null || applied[k] === ''),
  )
  return { plan, keys, editable }
}

function groupPlan(field: Field, metric: Metric, grain = 1, window?: string): Intent {
  const [timeKey, period] = window?.split(':') ?? []
  if (window && (!isTime(field) || timeKey === field.key)) {
    const plan: Plan = { metric: metric.id, group: field.key, chart: 'bar', window }
    if (isTime(field)) plan.grain = grains.find((g) => g === period)
    return { intent: 'analyze', plan }
  }
  return {
    intent: 'analyze',
    plan: {
      metric: metric.id,
      group: field.key,
      ...(isTime(field) ? { grain: grains[grain], chart: 'line' as const } : { chart: 'bar' as const }),
    },
  }
}

const normalize = (value: string) => value.replace(/[\s？?。！!，,]/g, '')

// 只接管明确的分组和计数排名，带时间、金额或其他限制的问题交给模型。
function countByDimension(question: string, current: Analysis, dimensions: Field[]): Intent | undefined {
  const text = question
    .replace(/^(?:请问|帮我看看|帮我看下|帮我查一下|我想知道|看看)/, '')
    .replace(/[啊呀呢嘛]$/, '')
    .replace(/^(?:数据量?|记录数?|数量)最多的?是(.+)$/, '$1最多')
    .replace(/^[哪那]一?([个种类组])/, '哪$1')
    .replace(/^按(.+?)(?:分组|统计)(?:哪组|哪个|哪种)/, '哪个$1')
  const match = /^(哪个|哪种|哪类|哪组|什么)(.*?)的?(?:数据量?|记录数?|数量|条数)?最多$/.exec(text)
  const list = /^(?:都有|有)(?:哪些|什么|啥)(.+)$|^(.+?)(?:都有|有)(?:哪些|什么|啥)$/.exec(text)
  if (!match && !list) return
  const label = match?.[2] ?? list?.[1] ?? list?.[2]
  const fields = dimensions.filter((f) => !isTime(f))
  if (current.window) return
  const byCount = (field?: Field): Intent =>
    !field ? { intent: 'clarify', reason: 'group' } : groupPlan(field, records)
  if (!label || label === '分组') {
    if (match?.[1] === '哪类') return category()
    if (current.metric.relationGroup) return { intent: 'clarify', reason: 'metric' }
    return byCount(fields.find((f) => f.key === current.field.key) ?? overviewField(fields))
  }
  const exact = fields.filter((f) => normalize(f.label) === label)
  if (exact.length) return byCount(exact.length === 1 ? exact[0] : undefined)
  if (/^(?:类型|分类|类别|车型)$/.test(label)) return category()
  // 例如“品牌”可以匹配“汽车品牌”，有多个候选时必须澄清。
  const candidates = fields.filter((f) => label.length >= 2 && normalize(f.label).endsWith(label))
  if (candidates.length) return byCount(candidates.length === 1 ? candidates[0] : undefined)

  function category() {
    const candidates = fields.filter((f) => /(?:类型|分类|类别|车型)$/.test(normalize(f.label)))
    return byCount(candidates.length === 1 ? candidates[0] : undefined)
  }
}

export function localIntent(
  text: string,
  current: Analysis,
  dimensions: Field[],
  metrics: Metric[],
): Intent | undefined {
  const q = normalize(text)
  if (current.conditions.length && ['清除附加条件', '清空附加条件', '移除附加条件'].includes(q))
    return { intent: 'filter', remove: Object.keys(current.extra) }
  const removed = current.conditions.filter((field) =>
    ['移除', '取消', '去掉'].some((prefix) =>
      [prefix + field.label, prefix + field.label + '条件'].includes(q),
    ),
  )
  if (removed.length === 1) return { intent: 'filter', remove: [removed[0].key] }
  if (
    /^(?:我想看看|我想看|帮我看看|看看)?(?:这里|当前|现在|这个列表)?(?:都有啥数据|有啥数据|都有哪些数据|都有什么数据|有什么数据|有哪些数据|数据概览|概览|看看数据|总共多少条|有多少条记录)$/.test(
      q,
    )
  )
    return { intent: 'overview' }
  const ordinal =
    /^(?:只看|看看|看|查看|展开|打开|只要|把)?第([一二三四五六七八九十两]|\d{1,3})(?:种|组|项|个|类|名|条)?(?:的)?(?:明细|展开|详情|展开看看)?$/.exec(
      q,
    )
  if (ordinal)
    return {
      intent: 'detail',
      index: ordinal[1] === '两' ? 2 : Number(ordinal[1]) || '一二三四五六七八九十'.indexOf(ordinal[1]) + 1,
    }
  if (current.pivot?.column && ['交换行列', '行列互换', '互换行列'].includes(q)) {
    const { column, columnGrain } = current.pivot
    return {
      intent: 'analyze',
      plan: {
        ...assistantContext(current, dimensions, {}).plan,
        group: column.key,
        grain: columnGrain,
        column: current.field.key,
        columnGrain: isTime(current.field) ? grains[current.grain] : undefined,
      },
    }
  }
  const grouping = countByDimension(q, current, dimensions)
  if (grouping) return grouping
  if (
    !current.metric.relationGroup &&
    /^(?:按|改按|换成|看)?(?:月|每月|按月|日|每日|年|每年)?(?:看)?(?:趋势|走势|趋势图)$/.test(q)
  ) {
    const dates = dimensions.filter(isTime)
    const field = isTime(current.field) ? current.field : dates.length === 1 ? dates[0] : undefined
    return field
      ? groupPlan(field, current.metric, q.includes('日') ? 0 : q.includes('年') ? 2 : 1)
      : { intent: 'clarify', reason: 'date' }
  }
  if (current.window && !isTime(current.field) && ['哪组减少最多', '哪组增加最多'].includes(q)) {
    const sort = q.includes('减少') ? 'decrease' : 'rise'
    return groupPlan(
      current.field,
      current.metric,
      current.grain,
      current.window.replace(/:[^:]+$/, ':' + sort),
    )
  }
  const matches = metrics.filter((m) =>
    [m.label, ...(m.aliases ?? [])].some((label) => {
      const name = normalize(label)
      return [name, '改看' + name, '看' + name, name + '是多少', name + '多少', '统计' + name].includes(q)
    }),
  )
  if (matches.length > 1) return { intent: 'clarify', reason: 'metric' }
  if (matches.length === 1 && matches[0].relationGroup) {
    const metric = matches[0]
    const field = dimensions.find((f) => f.key === metric.relationGroup)
    if (!field || current.window) return { intent: 'clarify', reason: 'group' }
    return groupPlan(field, metric)
  }
  if (matches.length === 1) return groupPlan(current.field, matches[0], current.grain, current.window)
  if (
    /^(?:按|改按|换成|看看|看)?(?:金额|销售额|营业额|收入|利润)(?:合计|是多少|有多少|多少|排名|统计|总计)?$/.test(
      q,
    ) &&
    !metrics.some((m) => q.includes(m.label.replace(/合计|平均值|最大值|最小值/g, '')))
  )
    return { intent: 'clarify', reason: 'metric' }
  if (/^(?:帮我|请|我要)?(?:删除|导出|修改|新增|发送|更新|分配|切换租户)/.test(q))
    return { intent: 'clarify', reason: 'unsupported' }
  const by = dimensions.filter((f) =>
    [
      '按' + normalize(f.label),
      '改按' + normalize(f.label),
      '按' + normalize(f.label) + '分组',
      '改按' + normalize(f.label) + '分组',
      '按' + normalize(f.label) + '统计',
    ].includes(q),
  )
  if (by.length === 1 && current.metric.relationGroup && current.metric.relationGroup !== by[0].key)
    return { intent: 'clarify', reason: 'metric' }
  if (by.length === 1 && current.pivot) {
    if (by[0].key === current.pivot.column?.key) return { intent: 'clarify', reason: 'group' }
    return {
      intent: 'analyze',
      plan: {
        ...assistantContext(current, dimensions, {}).plan,
        group: by[0].key,
        grain: isTime(by[0]) ? grains[current.grain] : undefined,
      },
    }
  }
  if (by.length === 1) return groupPlan(by[0], current.metric, current.grain, current.window)
}

// Recommendations only use declared fields and visible groups. Never put row values in the question.
export function recommendations(
  current: Analysis,
  dimensions: Field[],
  metrics: Metric[],
  groups: Group[],
  insight?: Insight,
) {
  if (!groups.length) return current.question ? ['数据概览'] : []
  if (current.pivot) return [...(current.pivot.column ? ['交换行列'] : []), '查看第一组明细', '数据概览']
  const ideas: string[] = []
  const temporal = isTime(current.field)
  if (current.metric.relationGroup) {
    if (groups[0].count) ideas.push('查看第一组明细')
    return [...ideas, '数据概览']
  }
  if (current.window && !temporal) {
    ideas.push(current.window.endsWith(':decrease') ? '哪组增加最多？' : '哪组减少最多？')
  } else if (!temporal && current.metric.id === 'count' && current.view === '表格' && groups.length > 1) {
    ideas.push('哪种最多？')
  }
  if (groups[0].count > 0) ideas.push('查看第一组明细')
  if (temporal || insight?.kind === 'rise' || insight?.kind === 'fall') {
    const group = overviewField(dimensions.filter((f) => !isTime(f) && f.kind !== 'number'))
    if (group && group.key !== current.field.key) ideas.push('按' + group.label + '分组')
  }
  const next =
    metrics.find((m) => m.id.startsWith('sum.') && m.id !== current.metric.id) ??
    metrics.find((m) => m.id !== current.metric.id && !m.id.endsWith('.' + current.field.key))
  if (next) ideas.push('看' + next.label)
  if (!current.window && !temporal && dimensions.some(isTime)) ideas.push('按月看趋势')
  if (groups.length > 1 && groups[1].count > 0) ideas.push('只看第二组')
  return ideas.slice(0, 4)
}

export function nextAnalysis(
  intent: Extract<Intent, { intent: 'analyze' | 'filter' | 'overview' }>,
  question: string,
  current: Analysis,
  dimensions: Field[],
  metrics: Metric[],
  applied: Row,
): Analysis {
  const base = intent.intent === 'filter' ? current : initialAnalysis(dimensions)
  const plan: Plan = intent.intent === 'analyze' ? intent.plan : assistantContext(base, dimensions, {}).plan
  const extra = { ...current.extra }
  const patch = (intent.intent === 'filter' ? intent.filters : plan.filters) ?? {}
  const remove = intent.intent === 'overview' ? [] : (intent.remove ?? [])
  const append = intent.intent === 'overview' ? [] : (intent.append ?? [])
  const allowed = filters(
    dimensions,
    dimensions.map((f) => f.key),
  )
  const invalid = '条件变更与当前对话不匹配，请重新提问'
  if (
    !Array.isArray(remove) ||
    !Array.isArray(append) ||
    new Set([...remove, ...append]).size !== remove.length + append.length ||
    (intent.intent === 'filter' && !Object.keys(patch).length && !remove.length)
  )
    throw Error(invalid)
  for (const key of [...remove, ...append]) {
    if (
      typeof key !== 'string' ||
      !Object.hasOwn(current.extra, key) ||
      !allowed.some((f) => f.key === key) ||
      (applied[key] != null && applied[key] !== '') ||
      Object.hasOwn(patch, key) !== append.includes(key)
    )
      throw Error(invalid)
  }
  for (const key of remove) delete extra[key]
  for (const [key, value] of Object.entries(patch)) {
    const field = allowed.find((f) => f.key === key)
    if (!field) throw Error('分析方案与当前列表不匹配，请检查筛选字段')
    if (applied[key] != null && applied[key] !== '') {
      if (JSON.stringify(applied[key]) === JSON.stringify(value)) continue
      throw Error(field.label + '与列表条件冲突，请先调整列表筛选')
    }
    if (typeof value === 'string' ? !value.trim() : !Array.isArray(value) || groupIssue(field, value))
      throw Error(invalid)
    let updated = value
    if (append.includes(key)) {
      if (!field.alternatives) throw Error(invalid)
      const values = [...new Set([current.extra[key], value].flat())]
      const issue = values.length > 1 && groupIssue(field, values)
      if (issue) throw Error(issue)
      updated = values.length === 1 ? values[0] : values
    }
    delete extra[key]
    extra[key] = updated
  }
  const next = readPlan({ ...plan, filters: extra }, question, dimensions, metrics, applied)
  if (reversedRange(filters(dimensions), { ...applied, ...next.extra }))
    throw Error('起止条件冲突，请调整列表筛选或重新开始')
  if (intent.intent !== 'analyze') next.view = base.view
  return next
}

export function clarification(reason: Reason, dimensions: Field[], metrics: Metric[], length: number) {
  const groups = dimensions.slice(0, 4).map((f) => '按' + f.label + '分组')
  const dates = dimensions.filter(isTime).map((f) => '按' + f.label + '分组')
  const names = metrics.slice(0, 5).map((m) => m.label)
  switch (reason) {
    case 'unavailable':
      return {
        message: '当前无法调用模型解析这句话，可以先选一个字段查看统计',
        options: ['数据概览', ...groups],
      }
    case 'index':
      return {
        message: length
          ? '本页有 ' + length + ' 个分组，请选择本页已有的序号'
          : '当前没有可展开的分组，请先调整筛选',
        options: length ? ['查看第一组'] : [],
      }
    case 'date':
      return dates.length
        ? { message: '想按哪个日期查看趋势？', options: dates.slice(0, 4) }
        : { message: '当前列表没有可分析的日期，可以按以下字段分组', options: groups }
    case 'metric':
      return { message: '请从当前可用的指标中选择，想看哪一个？', options: names }
    case 'group':
      return { message: '想按哪个字段分组？', options: groups }
    case 'filter':
      return {
        message: '请说明想调整哪个条件。对话中添加的条件可以直接移除，原列表筛选需在列表中修改',
        options: ['数据概览'],
      }
    default:
      return {
        message: '当前助手只支持本列表的查询和统计，可以换一种方式提问',
        options: ['数据概览', ...groups.slice(0, 2)],
      }
  }
}

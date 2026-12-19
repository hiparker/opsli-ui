import { fieldTypes, type DraftField, type DraftTable, type Scope, type TableDraft } from './design-draft'

export const switches = { required: '必填', query: '查询', inList: '列表', inForm: '表单' }
const properties = { label: '字段描述', type: '类型', ...switches, dictionary: '字典' }
type Property = keyof typeof properties
export type Change = {
  scope?: Scope
  kind: '新增' | '修改' | '删除'
  field: DraftField
  details: string[]
}

function display(field: DraftField, key: Property) {
  if (key === 'type') return fieldTypes[field.type][0]
  const value = field[key]
  return typeof value === 'boolean' ? (value ? '是' : '否') : value || '无'
}

function optionsText(field: DraftField) {
  return field.options?.map((o) => o.label + ' (' + o.value + ')').join('、') || '无'
}

function describe(field: DraftField) {
  const enabled = (Object.keys(switches) as (keyof typeof switches)[]).filter((k) => field[k])
  return [
    display(field, 'type'),
    ...enabled.map((k) => switches[k]),
    field.dictionary && '字典 ' + field.dictionary,
    field.options?.length ? '选项 ' + optionsText(field) : '',
  ].filter(Boolean)
}

// 按英文名对齐，忽略返回顺序。展示修改前后的属性，新增与删除显示整列配置。
export function compareDrafts(base: TableDraft, next: TableDraft): Change[] {
  if (!base.detail && !next.detail) return compareFields(base, next)
  if (!base.detail || !next.detail || base.detail.foreignKey !== next.detail.foreignKey)
    throw Error('关联关系已变化，请重新预览')
  return [
    ...compareFields(base, next).map((change) => ({ ...change, scope: 'main' as const })),
    ...compareFields(base.detail, next.detail).map((change) => ({ ...change, scope: 'detail' as const })),
  ]
}

function compareFields(base: DraftTable, next: DraftTable): Change[] {
  if (base.tableName !== next.tableName || base.comments !== next.comments)
    throw Error('表信息已变化，请重新预览')
  const remaining = new Map(next.fields.map((f) => [f.name, f]))
  const changes: Change[] = []
  for (const before of base.fields) {
    const after = remaining.get(before.name)
    if (!after) {
      changes.push({ kind: '删除', field: before, details: describe(before) })
      continue
    }
    remaining.delete(before.name)
    const details = (Object.keys(properties) as Property[])
      .filter((key) => before[key] !== after[key])
      .map((key) => properties[key] + ' ' + display(before, key) + ' → ' + display(after, key))
    if (optionsText(before) !== optionsText(after))
      details.push('选项 ' + optionsText(before) + ' → ' + optionsText(after))
    if (details.length) changes.push({ kind: '修改', field: after, details })
  }
  for (const field of remaining.values()) changes.push({ kind: '新增', field, details: describe(field) })
  return changes
}

export function changeId({ scope, field }: Change) {
  return scope ? scope + ':' + field.name : field.name
}

export function mergeDraft(base: TableDraft, changes: Change[], selected: Set<string>): TableDraft {
  function merge(table: DraftTable, scope?: Scope) {
    const fields = new Map(table.fields.map((f) => [f.name, f]))
    for (const change of changes) {
      if (change.scope !== scope || !selected.has(changeId(change))) continue
      const { field, kind } = change
      if (kind === '删除') fields.delete(field.name)
      else fields.set(field.name, field)
    }
    return [...fields.values()]
  }
  if (!base.detail) return { ...base, fields: merge(base) }
  return {
    ...base,
    fields: merge(base, 'main'),
    detail: { ...base.detail, fields: merge(base.detail, 'detail') },
  }
}

type Snapshot = { draft: TableDraft; scope?: Scope; offset?: number; instruction?: string }
export type History = { entries: Snapshot[]; index: number }
export const emptyHistory: History = { entries: [], index: -1 }

// 相同输入框连续输入只保留一个撤销点。撤销后另作编辑时丢弃原恢复分支。
export function recordDraft(history: History, entry: Snapshot, coalesce = false): History {
  const end = history.index + (coalesce ? 0 : 1)
  const entries = [...history.entries.slice(0, end).slice(-30), entry]
  return { entries, index: entries.length - 1 }
}

export function travel(history: History, direction: -1 | 1): History {
  const index = history.index + direction
  return history.entries[index] ? { ...history, index } : history
}

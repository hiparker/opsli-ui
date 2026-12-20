export type ID = string
// 由服务端字典、生成模板和自定义表动态决定的行字段
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>
export type User = Row & {
  id: string
  realName: string
  username: string
  perms: string[]
  roles: string[]
}
export interface Result<T> {
  code: number
  msg: string
  data: T
}
export interface Page<T> {
  total: number
  rows: T[]
}
export interface Menu {
  path: string
  name?: string
  component?: string
  children?: Menu[]
  meta?: { title?: string; icon?: string }
  title?: string
  hidden?: boolean | string
  redirect?: string
}
export type Choice = { label: string; value: string }
export type FieldRule = 'general' | 'name' | 'integer' | 'money' | 'url' | 'letter' | 'package' | 'password'
export type Field = {
  key: string
  label: string
  kind?: string
  required?: boolean
  choices?: Choice[]
  dict?: string
  autoRadio?: boolean
  max?: number
  min?: number
  maxNum?: number
  rule?: FieldRule
  filter?: string
  alternatives?: boolean
  width?: number
  priority?: number
  group?: string
  span?: 1 | 2
  readonly?: boolean
  readonlyOnEdit?: boolean
  prefix?: string
  hint?: string
}
export interface Resource {
  /** 组合筛选、统计与下钻共用的可查询字段。 */
  smartTable?: string[]
  /** 新模块显式开启自然语言转换，兼容旧模板直接提供字段数组。 */
  aiFilter?: boolean | string[]
  smartImport?: boolean
  detail?: Resource
  ownerField?: string
  ownerId?: string
  title: string
  path: string
  permission: string
  fields: Field[]
  /** Legacy generated resources using page now open in a drawer. */
  editor?: 'drawer' | 'modal' | 'page'
  columns?: string[]
  list?: string
  tree?: string
  readonly?: boolean
  excel?: boolean
  single?: boolean
  defaults?: Row
}
export const yes = [
  { label: '是', value: '1' },
  { label: '否', value: '0' },
]
export const list = (v: unknown): Row[] =>
  Array.isArray(v) ? v : v && typeof v === 'object' && 'rows' in v && Array.isArray(v.rows) ? v.rows : []
export const clean = (obj: Row) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v != null && v !== ''))
export function flatten(nodes: Row[], depth = 0): Row[] {
  return nodes.flatMap((n) => [{ ...n, depth }, ...flatten(list(n.children), depth + 1)])
}
export function choices(nodes: Row[], key: string): Choice[] {
  return flatten(nodes).map((n) => ({
    value: String(n.id),
    label: '　'.repeat(n.depth) + (n[key] || n.name || n.title || n.id),
  }))
}
export function parseFields(def: string): Field[] {
  return def
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => {
      const [id, label, kind, filter] = part.split(':')
      const required = id.endsWith('!'),
        key = id.replace(/!$/, '')
      return {
        key,
        label,
        kind,
        filter,
        required,
        ...(kind === 'bool' ? { choices: yes } : kind?.startsWith('@') ? { dict: kind.slice(1) } : {}),
      }
    })
}
const ruleChecks: Record<FieldRule, [RegExp, string]> = {
  general: [/^\w+$/, '只能为字母、数字或下划线'],
  name: [/^[\u4E00-\u9FA5a-zA-Z0-9_]+$/, '只能为汉字、字母、数字和下划线'],
  integer: [/^-?\d+$/, '须为整数'],
  money: [/^\d+(\.\d+)?$/, '须为有效金额'],
  url: [/^https?:\/\/\S+$/i, '须为有效的 HTTP 或 HTTPS 链接'],
  letter: [/^[a-zA-Z]+$/, '只能为英文字母'],
  package: [/^([a-zA-Z]\w*\.)*[a-zA-Z]\w*$/, '须为合法的包路径'],
  password: [
    /^\S*(?=\S{6,})(?=\S*\d)(?=\S*[A-Z])(?=\S*[a-z])(?=\S*[!@#$%^&*?.])\S*$/,
    '须不少于6位，且包含大小写字母、数字和特殊字符',
  ],
}
export function validate(fields: Field[], row: Row) {
  for (const f of fields) {
    const v = String(row[f.key] ?? '').trim()
    if (!v && f.required) return '请填写' + f.label
    if (!v) continue
    if (f.max && new TextEncoder().encode(v).length > f.max) return f.label + '长度超出限制'
    if (f.kind === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return '邮箱格式不正确'
    if (f.kind === 'mobile' && !/^1\d{10}$/.test(v)) return '手机号格式不正确'
    if (f.kind === 'number') {
      const options = f.alternatives && Array.isArray(row[f.key]) ? row[f.key] : [v]
      if (options.some((option: unknown) => !Number.isFinite(Number(option)))) return f.label + '应为数字'
    }
    if (f.rule) {
      const [pattern, msg] = ruleChecks[f.rule]
      if (!pattern.test(v)) return f.label + msg
    }
    if (f.min != null || f.maxNum != null) {
      const n = Number(v)
      if (!Number.isFinite(n)) return f.label + '应为数字'
      if (f.min != null && n < f.min) return f.label + '不能小于 ' + f.min
      if (f.maxNum != null && n > f.maxNum) return f.label + '不能大于 ' + f.maxNum
    }
  }
  if (row.verifyPassword != null && row.verifyPassword !== (row.newPassword ?? row.password))
    return '两次密码不一致'
  return ''
}
export function validateAll(fields: Field[], row: Row): Record<string, string> {
  const result: Record<string, string> = {}
  for (const f of fields) {
    const msg = validate([f], {
      [f.key]: row[f.key],
      ...(f.key === 'verifyPassword' ? { password: row.password, newPassword: row.newPassword } : {}),
    })
    if (msg) result[f.key] = msg
  }
  return result
}
export function filters(fields: Field[], allowed?: string[]): Field[] {
  return fields.flatMap((f) => {
    if (!f.filter) return []
    const base: Field = {
      key: f.key,
      label: f.label,
      ...(f.kind && f.kind !== 'textarea' && f.kind !== 'password' ? { kind: f.kind } : {}),
      filter: f.filter,
      ...(allowed?.includes(f.key) &&
      (f.filter === 'LIKE' || f.filter === 'EQ') &&
      (!f.kind ||
        ['text', 'textarea'].includes(f.kind) ||
        (f.filter === 'EQ' && (f.kind === 'select' || f.kind === 'number' || !!f.dict)))
        ? { alternatives: true }
        : {}),
      ...(f.choices ? { choices: f.choices } : {}),
      ...(f.dict ? { dict: f.dict } : {}),
      readonly: false,
      required: false,
    }
    return f.filter === 'RANGE'
      ? ['BEGIN', 'END'].map((k, i) => ({
          ...base,
          key: f.key + '_' + k,
          label: f.label + (i ? '至' : '从'),
        }))
      : [{ ...base, key: f.key + '_' + f.filter }]
  })
}

import type { Field, Row } from '@opsli/shared'

export type Layout = {
  hidden: string[]
  order?: string[]
  widths?: Record<string, number>
  frozen?: string[]
}
export const clampWidth = (width: number) => Math.max(96, Math.min(480, Math.round(width)))
export type TablePref = Layout & { density: string }
export type SavedFilter = { name: string; values: Row }
export const maxFilters = 10

function read(key: string) {
  try {
    return key ? JSON.parse(localStorage.getItem(key) || 'null') : null
  } catch {
    return null
  }
}

export function persist(key: string, value: TablePref | SavedFilter[]) {
  if (!key) return false
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function readTablePref(key: string, legacy?: string): TablePref {
  const raw = read(key) ?? (key && legacy ? read(legacy) : null)
  return {
    hidden: Array.isArray(raw?.hidden) ? raw.hidden.map(String) : [],
    ...(Array.isArray(raw?.order) ? { order: raw.order.map(String) } : {}),
    ...(Array.isArray(raw?.frozen)
      ? { frozen: [...new Set<string>(raw.frozen.map(String))].slice(0, 2) }
      : {}),
    ...(raw?.widths && typeof raw.widths === 'object' && !Array.isArray(raw.widths)
      ? {
          widths: Object.fromEntries(
            Object.entries(raw.widths).flatMap(([key, width]) =>
              typeof width === 'number' && Number.isFinite(width) ? [[key, clampWidth(width)]] : [],
            ),
          ),
        }
      : {}),
    density: ['紧凑', '标准', '宽松'].includes(raw?.density) ? raw.density : '标准',
  }
}

// Reconcile stored keys with the live resource, including newly added columns.
export function arrange(fields: Field[], layout: Layout, pinned?: string) {
  const map = new Map(fields.map((field) => [field.key, field]))
  const keys = new Set([
    ...(pinned ? [pinned] : []),
    ...(layout.frozen || []),
    ...(layout.order || []),
    ...map.keys(),
  ])
  const ordered = [...keys].flatMap((key) => map.get(key) || [])
  const hidden = ordered.filter((f) => f.key !== pinned && layout.hidden.includes(f.key)).map((f) => f.key)
  if (hidden.length === ordered.length) hidden.shift()
  return { ordered, hidden }
}

export function reversedRange(fields: Field[], values: Row) {
  return fields.some(({ key, kind }) => {
    if (!key.endsWith('_BEGIN')) return false
    const end = values[key.replace(/_BEGIN$/, '_END')]
    const begin = values[key]
    if (begin == null || begin === '' || end == null || end === '') return false
    return kind === 'number' ? Number(begin) > Number(end) : begin > end
  })
}

export const maxAlternatives = 8

export function groupIssue(field: Field, values: unknown[]) {
  if (!field.alternatives || values.length < 2 || values.length > maxAlternatives)
    return '仅文本、字典和数字等值条件支持 2 至 8 个选项'
  if (values.some((v) => typeof v !== 'string' || !v.trim() || v.length > 128 || /[\p{Cc}]/u.test(v)))
    return '请填写各项或移除空值，每项最多 128 字'
  if (field.kind === 'number' && values.some((v) => !/^-?\d{1,18}(\.\d{1,8})?$/.test(String(v))))
    return '请填写有效数字'
  if (new Set(values).size !== values.length) return '请移除重复的选项'
  if (field.filter === 'LIKE' && values.some((v) => /[%_\\]/.test(String(v)))) return '包含条件不支持通配符'
  if (field.choices && values.some((v) => !field.choices!.some((c) => c.value === v)))
    return '字典选项已失效'
  return ''
}

// Only persist explicit form controls. Never replay paging, sort, parent scope or arbitrary query keys.
export function snapshot(fields: Field[], draft: Row) {
  const values: Row = {}
  for (const field of fields) {
    const { key, choices } = field
    const v = draft[key]
    if (Array.isArray(v)) {
      if (groupIssue(field, v)) return null
      values[key] = [...v]
      continue
    }
    if (v == null || v === '' || (key === 'orgIdGroup' && v === 'org_all')) continue
    if (typeof v !== 'string' && typeof v !== 'number') return null
    if (choices && !choices.some((c) => c.value === String(v))) return null
    if (String(v).trim()) values[key] = v
  }
  return values
}

export function readFilters(key: string): SavedFilter[] {
  const raw = read(key)
  if (!Array.isArray(raw)) return []
  const names = new Set<string>()
  return raw
    .filter((item) => {
      const name = item?.name
      if (typeof name !== 'string' || !name.trim() || name.length > 24 || names.has(name)) return false
      if (!item.values || Array.isArray(item.values) || typeof item.values !== 'object') return false
      names.add(name)
      return true
    })
    .slice(0, maxFilters)
}

export function restore(fields: Field[], saved: Row) {
  const values = snapshot(fields, saved)
  if (
    !values ||
    !Object.keys(values).length ||
    Object.keys(values).length !== Object.keys(saved).length ||
    reversedRange(fields, values)
  )
    return null
  return values
}

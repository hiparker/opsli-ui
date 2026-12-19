import { clean, type Field, type Row } from '@opsli/shared'
import { restore, snapshot } from './list-preferences'

// 只取已生效的表单条件。未向 AI 开放的字段不进入模型消息。
export function filterContext(fields: Field[], allowed: Field[], applied: Row) {
  const before = clean(applied)
  const local: Row = {}
  const current: Record<string, string | string[]> = {}
  const values = snapshot(fields, before)
  if (!values || Object.keys(values).length !== Object.keys(before).length) return null
  const keys = new Set(allowed.map((f) => f.key))
  for (const [key, value] of Object.entries(values)) {
    if (keys.has(key)) current[key] = Array.isArray(value) ? value : String(value)
    else local[key] = value
  }
  return { local, current }
}

export function previewConditions(fields: Field[], result: Row, context: ReturnType<typeof filterContext>) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return null
  // 追问时后端已合并条件。只有显式移除最后一个条件才允许返回空集合。
  const cleared = context && Object.keys(context.current).length && !Object.keys(result).length
  const values = cleared ? {} : restore(fields, result)
  return values && { ...context?.local, ...values }
}

export function changeType(before: unknown, after: unknown) {
  const old = Array.isArray(before) ? JSON.stringify([...before].sort()) : String(before ?? '')
  const next = Array.isArray(after) ? JSON.stringify([...after].sort()) : String(after ?? '')
  if (Array.isArray(before) !== Array.isArray(after) && old && next) return '修改'
  if (old === next) return old ? '保留' : ''
  if (!old) return '新增'
  return next ? '修改' : '移除'
}

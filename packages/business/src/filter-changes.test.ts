import { expect, it } from 'vitest'
import { filterContext, previewConditions, changeType } from './filter-changes'

const ai = ['buyer_LIKE', 'issued_BEGIN', 'issued_END'].map((key) => ({ key, label: key }))
const all = [...ai, { key: 'manual_EQ', label: '手动状态' }]

it('只传白名单条件，保留本地条件，重新查询不继承任何字段', () => {
  const before = { buyer_LIKE: '星河', manual_EQ: 0, issued_END: '', issued_BEGIN: null }
  const context = filterContext(all, ai, before)
  expect(context).toEqual({ current: { buyer_LIKE: '星河' }, local: { manual_EQ: 0 } })
  const next = { issued_BEGIN: '2026-11-01' }
  expect(previewConditions(ai, next, context)).toEqual({ ...next, manual_EQ: 0 })
  expect(previewConditions(ai, next, null)).toEqual(next)
  expect(previewConditions(ai, {}, context)).toEqual({ manual_EQ: 0 })
  expect(before.buyer_LIKE).toBe('星河')
  expect(filterContext(all, ai, { buyer_LIKE: 0 })?.current).toEqual({ buyer_LIKE: '0' })
})

it('拒绝未知上下文、越权返回、逆序区间及首次查询的空对象', () => {
  for (const bad of [{ pageNo: 1 }, { buyer_LIKE: {} }, { tenantId_EQ: '2' }, { buyer_LIKE: ' ' }])
    expect(filterContext(all, ai, bad)).toBeNull()
  const ctx = filterContext(all, ai, { manual_EQ: '1' })
  for (const bad of [
    {},
    [],
    null,
    'a',
    { manual_EQ: '0' },
    { issued_BEGIN: '2026-12-01', issued_END: '2026-11-30' },
  ])
    expect(previewConditions(ai, bad as Record<string, unknown>, ctx)).toBeNull()
  expect(previewConditions(ai, {}, null)).toBeNull()
})

it('手改后即时比较，空值不新增条件，零值有效', () => {
  expect(changeType(undefined, '')).toBe('')
  expect(changeType(null, 0)).toBe('新增')
  expect(changeType('0', 0)).toBe('保留')
  expect(changeType('星河', '青禾')).toBe('修改')
  expect(changeType('星河', undefined)).toBe('移除')
})

it('组合追问和方案保留选项边界，同字段选项顺序不影响差异', () => {
  const fields = [{ ...ai[0], filter: 'LIKE', alternatives: true }, ...ai.slice(1)]
  const group = ['星河,办公', '青禾商贸']
  const params = { buyer_LIKE: group, issued_BEGIN: '2026-12-01' }
  const ctx = filterContext(fields, fields, params)
  expect(ctx?.current).toEqual(params)
  expect(ctx?.current.buyer_LIKE).not.toBe(group)
  expect(previewConditions(fields, params, ctx)).toEqual(params)
  expect(previewConditions(fields, { or: [params] }, ctx)).toBeNull()
  expect(changeType(group, [...group].reverse())).toBe('保留')
  expect(changeType(group, '星河,办公,青禾商贸')).toBe('修改')
  expect(changeType(group, ['星河,办公', '其他'])).toBe('修改')
})

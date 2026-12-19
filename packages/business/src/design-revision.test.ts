import { expect, test } from 'vitest'
import { newField, draftIssue } from './design-draft'
import { changeId, compareDrafts, emptyHistory, mergeDraft, recordDraft, travel } from './design-revision'

const number = { ...newField(), name: 'invoice_no', label: '票号' }
const notes = { ...newField(), name: 'notes', label: '备注', type: 'text' as const }
const base = { tableName: 'biz_invoice', comments: '发票', fields: [number, notes] }
const paid = { ...newField(), name: 'paid', label: '收款额', type: 'decimal' as const }
const changed = { ...number, label: '发票号码', required: true, query: true, dictionary: 'invoice_kind' }

test('按字段名对齐，忽略顺序，保留未选中的改动前配置', () => {
  expect(compareDrafts(base, { ...base, fields: [notes, number] })).toEqual([])
  expect(() => compareDrafts(base, { ...base, tableName: 'biz_other' })).toThrow()
  const changes = compareDrafts(base, { ...base, fields: [changed, paid] })
  expect(changes.map((c) => c.kind)).toEqual(['修改', '删除', '新增'])
  expect(changes[0].details).toEqual([
    '字段描述 票号 → 发票号码',
    '必填 否 → 是',
    '查询 否 → 是',
    '字典 无 → invoice_kind',
  ])
  expect(changes[1].details).toEqual(['长文本', '列表', '表单'])
  expect(mergeDraft(base, changes, new Set(['paid'])).fields).toEqual([number, notes, paid])
  expect(mergeDraft(base, changes, new Set(['notes', 'invoice_no'])).fields).toEqual([changed])
  expect(base.fields).toEqual([number, notes])
})
test('字段改名只采纳新增时避免生成重名属性', () => {
  const original = { ...base, fields: [{ ...number, name: 'item_1' }] }
  const renamed = { ...base, fields: [{ ...number, name: 'item1' }] }
  const changes = compareDrafts(original, renamed)
  expect(draftIssue(mergeDraft(original, changes, new Set(['item1'])))?.message).toContain('字段名重复')
  expect(mergeDraft(original, changes, new Set(['item_1', 'item1']))).toEqual(renamed)
})
test('部分采纳不能清空表或超过三十列', () => {
  const full = { ...base, fields: Array.from({ length: 30 }, (_, i) => ({ ...number, name: 'item_' + i })) }
  const changes = compareDrafts(full, { ...base, fields: [paid] })
  expect(draftIssue(mergeDraft(full, changes, new Set(['paid'])))).toBeDefined()
  expect(draftIssue(mergeDraft(full, changes, new Set(full.fields.map((f) => f.name))))).toBeDefined()
  const typeChanges = compareDrafts(base, {
    ...base,
    fields: [{ ...number, type: 'int', inList: false }, notes],
  })
  expect(typeChanges[0].details).toEqual(['类型 短文本 → 整数', '列表 是 → 否'])
})
test('撤销恢复无副作用，连续输入合并，分支编辑清空恢复栈，最多撤销三十步', () => {
  const initial = recordDraft(emptyHistory, { draft: base, instruction: '发票' })
  const edit = recordDraft(initial, { draft: { ...base, comments: '开' } })
  const manual = recordDraft(edit, { draft: { ...base, comments: '开票' } }, true)
  expect(manual.index).toBe(1)
  const accepted = recordDraft(manual, { draft: { ...base, fields: [paid] }, instruction: '加收款额' })
  const previous = travel(accepted, -1)
  expect(previous.entries[previous.index].draft.comments).toBe('开票')
  expect(travel(previous, 1)).toEqual(accepted)
  expect(travel(initial, -1)).toBe(initial)
  const branch = recordDraft(previous, { draft: base })
  expect(travel(branch, 1)).toBe(branch)
  expect(branch.entries.some((e) => e.instruction === '加收款额')).toBe(false)
  let many = initial
  for (let i = 0; i < 50; i++) many = recordDraft(many, { draft: base })
  expect(many.index).toBe(30)
  expect(many.entries).toHaveLength(31)
})

test('只改选项也展示存储值差异，允许逐项采纳', () => {
  const before = {
    ...changed,
    options: [
      { label: '普通', value: 'A' },
      { label: '专用', value: 'B' },
    ],
  }
  const after = { ...changed, options: [before.options[0], { label: '专用', value: 'C' }] }
  const current = { ...base, fields: [before] }
  const changes = compareDrafts(current, { ...base, fields: [after] })
  expect(changes[0].details).toEqual(['选项 普通 (A)、专用 (B) → 普通 (A)、专用 (C)'])
  expect(mergeDraft(current, changes, new Set()).fields).toEqual([before])
  expect(mergeDraft(current, changes, new Set([before.name])).fields).toEqual([after])
})
test('同名字段独立采纳，撤销恢复保留关联和两表手工修改', () => {
  const pair = {
    ...base,
    detail: { tableName: 'biz_item', comments: '商品明细', foreignKey: 'invoice_id', fields: [notes] },
  }
  const next = {
    ...pair,
    fields: [number, { ...notes, required: true }],
    detail: { ...pair.detail, fields: [{ ...notes, label: '明细备注' }, paid] },
  }
  const changes = compareDrafts(pair, next)
  expect(changes.map(changeId)).toEqual(['main:notes', 'detail:notes', 'detail:paid'])
  const accepted = mergeDraft(pair, changes, new Set(['detail:notes']))
  expect(accepted.fields).toEqual(pair.fields)
  expect(accepted.detail?.fields).toEqual([next.detail.fields[0]])
  const timeline = recordDraft(recordDraft(emptyHistory, { draft: pair }), {
    draft: accepted,
    scope: 'detail',
  })
  const undo = travel(timeline, -1)
  expect(undo.entries[undo.index].draft).toEqual(pair)
  expect(travel(undo, 1)).toEqual(timeline)
  expect(() => compareDrafts(pair, base)).toThrow()
  expect(() =>
    compareDrafts(pair, { ...pair, detail: { ...pair.detail, foreignKey: 'other_id' } }),
  ).toThrow()
  const replace = compareDrafts(pair, { ...pair, detail: { ...pair.detail, fields: [paid] } })
  expect(draftIssue(mergeDraft(pair, replace, new Set(['detail:notes'])))?.scope).toBe('detail')
})

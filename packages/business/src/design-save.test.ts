import { test, expect } from 'vitest'
import { newField } from './design-draft'
import { pairParameters, savedPairMatches, type SavedRelation } from './design-save'

const saved: SavedRelation = {
  main: { id: '2100000000000000011', tableName: 'biz_invoice', comments: '开票 (简版)', tableType: '0' },
  detail: { id: '2100000000000000012', tableName: 'biz_item', comments: '商品明细', tableType: '0' },
  foreignKey: 'invoice_id',
}
test('保存回执必须对应当前两表和关联，保留长整数 ID', () => {
  const draft = {
    ...saved.main,
    fields: [newField()],
    detail: { ...saved.detail, foreignKey: saved.foreignKey, fields: [newField()] },
  }
  expect(savedPairMatches(draft, saved)).toBe(true)
  expect(savedPairMatches(draft, { ...saved, detail: { ...saved.detail, id: saved.main.id } })).toBe(false)
  expect(savedPairMatches(draft, { ...saved, foreignKey: 'other_id' })).toBe(false)
  expect(savedPairMatches(draft, { ...saved, main: { ...saved.main, tableName: 'biz_other' } })).toBe(false)
  expect(savedPairMatches({ ...draft, detail: undefined }, saved)).toBe(false)
})
test('按当前界面选内置模板，生成参数不包含草稿或字典选项', () => {
  expect(pairParameters(saved, 'arco')).toEqual({
    tableId: saved.main.id,
    childTableId: saved.detail.id,
    foreignKey: 'invoice_id',
    tableType: '0',
    authorName: 'OPSLI',
    moduleName: 'biz',
    subModuleName: 'invoice',
    packageName: 'org.opsli.modulars',
    codeTitle: '开票简版',
    codeTitleBrief: '开票简版',
    templateId: '2050101000000000100',
  })
  expect(pairParameters(saved, 'antd').templateId).toBe('2050101000000000200')
  for (const tableName of ['biz_class', 'biz_123', 'biz_1int'])
    expect(pairParameters({ ...saved, main: { ...saved.main, tableName } }, 'antd').subModuleName).toBe(
      'records',
    )
})

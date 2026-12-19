import { afterEach, expect, it } from 'vitest'
import { matchSheet, mappingIssue, savedMapping, errorReport } from './import-mapping'

const columns = [
  { key: 'buyerName', label: '购方名称', kind: '文本', required: true },
  { key: 'invoiceNo', label: '发票号码', kind: '文本', required: false },
]
const sheet = { headers: ['购买方名称', '票号'], columns }
afterEach(() => localStorage.clear())

it('优先中文名或字段名，别名存在歧义时交给用户选择', () => {
  expect(matchSheet(sheet)).toEqual(['buyerName', 'invoiceNo'])
  expect(matchSheet({ headers: ['票号', 'INVOICE_no', ' 购方 名称 *', '购方'], columns })).toEqual([
    '',
    'invoiceNo',
    'buyerName',
    '',
  ])
  expect(matchSheet({ headers: ['票号', '发票号', '购方', '购方'], columns })).toEqual(['', '', '', ''])
  expect(matchSheet({ headers: ['购方'], columns: [columns[0], { ...columns[0], key: 'name' }] })).toEqual([
    '',
  ])
})
it('允许忽略可选列，拦截未知、重复、缺失和数量错误', () => {
  expect(mappingIssue(sheet, ['buyerName', '-'])).toBe('')
  expect(mappingIssue(sheet, ['buyerName'])).toContain('不一致')
  expect(mappingIssue(sheet, ['buyerName', 'tenantId'])).toContain('不一致')
  expect(mappingIssue(sheet, ['buyerName', 'buyerName'])).toContain('重复')
  expect(mappingIssue(sheet, ['', 'invoiceNo'])).toContain('购方名称')
  expect(mappingIssue(sheet, ['-', ''])).toContain('至少')
})
it('映射按当前字段重新验证，损坏或其他范围的方案不复用', () => {
  const mapping = matchSheet(sheet)
  for (const s of ['{', '[1,2]', '["unknown","-"]']) {
    localStorage.setItem('a', s)
    expect(savedMapping('a', sheet)).toBeUndefined()
  }
  localStorage.setItem('a', JSON.stringify(mapping))
  expect(savedMapping('b', sheet)).toBeUndefined()
  expect(savedMapping('a', sheet)).toEqual(mapping)
})
it('错误报告保留原行列并转义引号和公式', () => {
  const csv = errorReport([
    { row: 4, column: 3, field: '  =test', message: '"错误",换行\n内容' },
    { row: 9, column: 0, field: '', message: '@test' },
  ])
  expect(csv.startsWith('\uFEFF原行号')).toBe(true)
  expect(csv).toContain('"4","3","\'  =test","""错误"",换行\n内容"')
  expect(csv).toContain('"9","","","\'@test"')
})

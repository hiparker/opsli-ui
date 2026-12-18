import { expect, it } from 'vitest'
import {
  compareInspections,
  inspectionRows,
  inspectionSummary,
  inspectionMarkdown,
} from './structure-report'

const tables = ['demo_car', 'demo_parts', 'demo_missing', 'demo_old'].map((tableName, i) => ({
  id: String(i + 1),
  tableName,
}))
const report = (tableName: string) => ({
  tableName,
  exists: true,
  configuredCount: 1,
  actualCount: 1,
  differences: [],
})
const results = [
  { id: '1', report: report('demo_car') },
  {
    id: '2',
    report: {
      ...report('demo_parts'),
      differences: Array.from({ length: 9 }, (_, i) => ({
        field: 'part_' + i,
        reason: '类型 | 长度',
        configured: 'varchar(20)',
        actual: 'varchar(30)',
      })),
    },
  },
  {
    id: '3',
    report: {
      ...report('demo_missing'),
      exists: false,
      actualCount: 0,
      differences: [{ field: 'name', reason: '字段不存在' }],
    },
  },
  { id: '4', error: '无权限' },
]

it('按选表顺序统计，缺表与检测失败不会算成字段差异', () => {
  const rows = inspectionRows(tables, results)
  expect(inspectionSummary(rows)).toBe('一致 1 · 差异 1 · 缺表 1 · 失败 1')
  expect(rows.map((row) => row.tableName)).toEqual(tables.map((t) => t.tableName))
  expect(inspectionRows([tables[0]], [{ id: '1' }])[0].error).toBe('无法检测此表')
})

it('拒绝缺失、乱序或重复的结果，不将改名后的结构当作选中表的结构', () => {
  for (const partial of [results.slice(0, 3), [...results].reverse(), [results[1], ...results.slice(1)]])
    expect(() => inspectionRows(tables, partial)).toThrow('检测结果不完整')
  const rows = inspectionRows(tables, [{ id: '1', report: report('wrong_table') }, ...results.slice(1)])
  expect(rows[0]).toMatchObject({
    tableName: 'demo_car',
    status: '失败',
    error: expect.stringContaining('表名已变更'),
  })
  expect(rows[1].status).toBe('差异')
  expect(inspectionMarkdown(rows, 0)).not.toContain('wrong_table')
})

it('报告覆盖全部页，保留表名和失败原因，隔离换行、表格分隔符、图片与 HTML', () => {
  const output = inspectionMarkdown(
    inspectionRows(tables, results),
    0,
    '车辆\r\n## 报告 <script>![图片](url)',
  )
  expect(output).toContain('1970-01-01T00:00:00.000Z')
  expect(output).toContain('生成方案 · 车辆 ## 报告')
  expect(output).not.toMatch(/<script>|!\[|\n## 报告/)
  expect(output).toContain('共 4 张表 · 一致 1 · 差异 1 · 缺表 1 · 失败 1')
  expect(output).toContain('## demo_car · 一致')
  expect(output).toContain('| part_8 | 类型 &#124; 长度 | varchar(20) | varchar(30) |')
  expect(output).toContain('| name | 字段不存在 | — | — |')
  expect(output).toContain('检测失败 · 无权限')
  expect(inspectionMarkdown(inspectionRows([tables[0]], [results[0]]), 0)).not.toContain('生成方案')
})

it('历史对比区分新增、移除、解决、新差异和两侧一起变化', () => {
  const snap = (fields: [string, string, string][]) => ({
    report: report('demo'),
    fields: fields.map(([field, configured, actual]) => ({
      field,
      configured,
      actual,
      reason: configured === actual ? '' : '类型',
    })),
  })
  const old = snap([
    ['a', 'int', 'int'],
    ['b', 'int', 'int'],
    ['c', 'int', 'bigint'],
    ['d', 'int', 'int'],
    ['e', 'int', 'int'],
  ])
  const current = snap([
    ['a', 'int', 'int'],
    ['b', 'int', 'bigint'],
    ['c', 'int', 'int'],
    ['d', 'bigint', 'bigint'],
    ['f', 'text', 'text'],
  ])
  expect(compareInspections(old, current).map((r) => [r.field, r.reason])).toEqual([
    ['b', '新增差异'],
    ['c', '差异已消除'],
    ['d', '定义变化'],
    ['e', '移除字段'],
    ['f', '新增字段'],
  ])
  expect(compareInspections(old, current)[2].actual).toBe('int → bigint')
  expect(compareInspections(current, old)[2].configured).toBe('bigint → int')
  expect(compareInspections(current, current)).toEqual([])
})

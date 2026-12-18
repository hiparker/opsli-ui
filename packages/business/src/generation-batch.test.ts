import { expect, it } from 'vitest'
import { validate } from '@opsli/shared'
import {
  applyPlanItem,
  commonFields,
  planConfig,
  selectBatchPage,
  sharedOptions,
  tableFields,
  tableOptions,
} from './generation-batch'

const table = { id: '101', tableName: 'test_car', tableType: '0', comments: '汽车' }
const shared = { packageName: 'org.example', moduleName: 'car', authorName: '作者', templateId: '123' }

it('个人预设只复制公共字段，不带生成记录和主子表参数', () => {
  expect(
    sharedOptions({
      ...shared,
      id: 'log',
      version: 1,
      tableId: '123',
      subModuleName: 'ignored',
      codeTitle: '标题',
      foreignKey: 'car_id',
      childTableId: 'ignored',
    }),
  ).toEqual(shared)
  expect(validate(commonFields([{ id: '123', tempName: 'React' }]), shared)).toBeFalsy()
  expect(validate(commonFields([]), { ...shared, packageName: '../local' })).toBeTruthy()
})

it('逐表沿用标题和版本零，新表用表名生成默认子模块', () => {
  const initial = tableOptions(table)
  expect(initial).toMatchObject({
    tableId: '101',
    subModuleName: 'testcar',
    codeTitle: '汽车',
    codeTitleBrief: '汽车',
  })
  expect(validate(tableFields, initial)).toBeFalsy()
  const existing = tableOptions(table, {
    id: 'log',
    version: 0,
    codeTitle: '车辆',
    subModuleName: 'vehicle',
    tableId: 'wrong',
  })
  expect(existing).toMatchObject({
    tableId: '101',
    id: 'log',
    version: 0,
    codeTitle: '车辆',
    subModuleName: 'vehicle',
  })
  expect(validate(tableFields, { ...existing, subModuleName: '' })).toBeTruthy()
})

it('筛选、翻页与排序只修改当前页，保留首表和其他页的勾选', () => {
  const a = table
  const b = { ...table, id: '102' }
  const c = { ...table, id: '103' }
  const first = selectBatchPage([], [a, b], [b.id]).tables!
  const next = selectBatchPage(first, [c], [c.id]).tables!
  expect(next).toEqual([b, c])
  expect(selectBatchPage(next, [a, b], [a.id, b.id, b.id]).tables).toEqual([b, c, a])
  expect(selectBatchPage(next, [a, b], []).tables).toEqual([c])
  expect(selectBatchPage(next, [], []).tables).toEqual(next)
  expect(first).toEqual([b])
})

it('勾选跨页总计最多十张同类型表，超限与混选整次拒绝', () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({ ...table, id: String(i + 1) }))
  expect(
    selectBatchPage(
      [],
      rows,
      rows.map((row) => row.id),
    ).tables,
  ).toEqual(rows)
  expect(
    selectBatchPage(
      [table],
      rows,
      rows.map((row) => row.id),
    ).error,
  ).toContain('10')
  expect(selectBatchPage([table], [{ ...rows[0], tableType: '1' }], ['1']).error).toContain('相同')
})

it('生成方案只保存有序配置，复用时保留当前生成记录和版本', () => {
  const second = { ...table, id: '202', tableName: 'test_log' }
  const detail = { codeTitle: '车辆', codeTitleBrief: '车', subModuleName: 'cars' }
  const config = planConfig([table, second], { ...shared, fingerprint: 'old' }, [
    { ...detail, version: 9, id: 'old', selected: '1' },
    tableOptions(second),
  ])
  expect(config).toEqual({
    ...shared,
    tableType: '0',
    tables: [
      { id: table.id, tableName: table.tableName, ...detail },
      {
        id: second.id,
        tableName: second.tableName,
        codeTitle: '汽车',
        codeTitleBrief: '汽车',
        subModuleName: 'testlog',
      },
    ],
  })
  const latest = tableOptions(table, { id: 'current', version: 0 })
  expect(applyPlanItem(latest, config.tables[0])).toEqual({ ...latest, ...detail })
  expect(() => applyPlanItem(latest, config.tables[1])).toThrow('不一致')
  expect(applyPlanItem(latest)).toBe(latest)
})

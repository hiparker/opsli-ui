import { expect, it } from 'vitest'
import { validate } from '@opsli/shared'
import { commonFields, sharedOptions, tableFields, tableOptions } from './generation-batch'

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

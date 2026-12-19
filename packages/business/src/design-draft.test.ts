import { expect, test } from 'vitest'
import {
  suggestOptions,
  optionIssue,
  validationFor,
  draftIssue,
  editField,
  newField,
  wizardValues,
  type DraftField,
} from './design-draft'
import { defaultColumns } from './wizard-rules'

const customer = { ...newField(), name: 'customer_name', label: '客户名称', query: true }
const table = { tableName: 'biz_customer', comments: '客户', fields: [customer] }

test('草稿字段编辑维护列表查询和必填表单的依赖', () => {
  expect(editField(customer, { inList: false }).query).toBe(false)
  expect(editField({ ...customer, inList: false }, { query: true }).inList).toBe(true)
  expect(editField({ ...customer, required: true }, { inForm: false }).required).toBe(false)
  expect(editField({ ...customer, inForm: false }, { required: true }).inForm).toBe(true)
  expect(editField({ ...customer, dictionary: 'industry' }, { type: 'int' }).dictionary).toBe('')
  expect(customer.query).toBe(true)
})

test('草稿逐行定位缺失、重复、系统字段和非法配置', () => {
  expect(draftIssue(table)).toBeUndefined()
  expect(draftIssue({ ...table, comments: ' ' })).toBeDefined()
  expect(draftIssue({ ...table, tableName: 'sys_user' })).toBeDefined()
  expect(draftIssue({ ...table, fields: [] })).toBeDefined()
  expect(draftIssue({ ...table, fields: Array(31).fill(customer) })).toBeDefined()
  for (const changes of [
    {},
    { label: '' },
    { name: 'id' },
    { name: 'tenant_id' },
    { name: 'a;sql' },
    { name: 'extra', dictionary: 'invalid*' },
    { name: 'extra', type: 'unknown' },
  ]) {
    const field = { ...customer, ...changes } as DraftField
    expect(draftIssue({ ...table, fields: [customer, field] })?.index).toBe(1)
  }
})

test('单表向导只继承允许属性并补齐系统列、查询方式和 Java 类型', () => {
  const input = {
    ...table,
    id: 'untrusted',
    fields: [
      { ...customer, izPk: '1', javaType: 'Injected', required: true },
      { ...customer, name: 'industry', dictionary: 'industry' },
      { ...customer, name: 'price', type: 'decimal' as const },
      { ...customer, name: 'day', type: 'date' as const },
      { ...customer, name: 'note', type: 'text' as const, query: false },
    ],
  }
  const values = wizardValues(input)
  expect(values).not.toHaveProperty('id')
  expect(values.columnList.slice(0, 7)).toEqual(defaultColumns)
  expect(values.columnList[0]).not.toBe(defaultColumns[0])
  expect(values.columnList[7]).toMatchObject({
    izPk: '0',
    javaType: 'String',
    queryType: 'LIKE',
    izNotNull: '1',
  })
  expect(values.columnList[8]).toMatchObject({ showType: '2', dictTypeCode: 'industry', queryType: 'EQ' })
  expect(values.columnList[9]).toMatchObject({ javaType: 'BigDecimal', fieldPrecision: 2, queryType: 'EQ' })
  expect(values.columnList[10]).toMatchObject({ showType: '4', queryType: 'RANGE', javaType: 'Date' })
  expect(values.columnList[11]).toMatchObject({ showType: '1', queryType: '', sort: 11 })
})

test('优先保留模型给出的存储值，切换字典、字段类型时不带入旧选项', () => {
  const options = [
    { label: '待出票', value: 'pending' },
    { label: '已出票', value: 'issued' },
  ]
  const status = { ...customer, label: '开票状态', dictionary: 'invoice_status', options }
  expect(suggestOptions(status)).toEqual(options)
  expect(optionIssue('invoice_status', status.label, options)).toBeUndefined()
  expect(optionIssue('tdict_x', status.label, options)).toBeTruthy()
  expect(
    optionIssue('invoice_status', status.label, [options[0], { ...options[1], value: 'PENDING' }]),
  ).toContain('重复')
  expect(
    optionIssue('invoice_status', status.label, [options[0], { ...options[1], value: 'ok,1' }]),
  ).toBeTruthy()
  expect(editField(status, { type: 'date' }).options).toBeUndefined()
  expect(editField(status, { dictionary: 'different' }).options).toBeUndefined()
  expect(suggestOptions(editField(status, { dictionary: '' })).map((o) => o.label)).toEqual([
    '待开票',
    '已开票',
    '已作废',
  ])
  expect(suggestOptions({ ...customer, label: '是否回款' }).map((o) => o.value)).toEqual(['0', '1'])
  expect(optionIssue('unknown', '行业', suggestOptions(customer))).toBeTruthy()
})

test('向导映射枚举等值筛选和可修改的校验规则', () => {
  const status = { ...customer, label: '邮箱', dictionary: 'tdict_status' }
  expect(wizardValues({ ...table, fields: [status] }).columnList.at(-1)).toMatchObject({
    dictTypeCode: 'tdict_status',
    showType: '2',
    queryType: 'EQ',
    validateType: '',
  })
  expect(validationFor({ ...customer, name: 'contact_mobile' })).toBe('IS_MOBILE')
  expect(validationFor({ ...customer, label: '联系人邮箱' })).toBe('IS_EMAIL')
  expect(validationFor({ ...customer, label: '开票金额', type: 'decimal' })).toBe('IS_MONEY')
  expect(validationFor({ ...customer, label: '折扣率', type: 'decimal' })).toBe('')
  expect(validationFor({ ...customer, type: 'int' })).toBe('IS_INTEGER')
})

test('主子表按表定位错误，关联字段隐式提供且不能重复录入', () => {
  const detail = {
    tableName: 'biz_contact',
    comments: '联系人',
    foreignKey: 'customer_id',
    fields: [customer],
  }
  const pair = { ...table, detail }
  expect(draftIssue(pair)).toBeUndefined()
  expect(() => wizardValues(pair)).toThrow()
  expect(
    draftIssue({ ...pair, detail: { ...detail, fields: [{ ...customer, name: 'org_ids' }] } })?.message,
  ).toContain('保留')
  expect(draftIssue({ ...pair, tableName: 'class' })?.target).toBe('tableName')
  for (const foreignKey of ['', 'id', 'org_ids', 'ts', 'class', 'sys_id', 'customer_name', 'a-b']) {
    expect(draftIssue({ ...pair, detail: { ...detail, foreignKey } })).toMatchObject({
      scope: 'detail',
      target: 'foreignKey',
    })
  }
  expect(
    draftIssue({ ...pair, detail: { ...detail, foreignKey: 'c_1', fields: [{ ...customer, name: 'c1' }] } })
      ?.message,
  ).toContain('冲突')
  expect(draftIssue({ ...pair, detail: { ...detail, tableName: 'bizcustomer' } })?.target).toBe('tableName')
  expect(draftIssue({ ...pair, fields: [{ ...customer, required: true, inForm: false }] })).toMatchObject({
    scope: 'main',
    index: 0,
  })
  expect(
    draftIssue({ ...pair, detail: { ...detail, fields: [{ ...customer, inForm: false }] } })?.message,
  ).toContain('可编辑')
  expect(draftIssue({ ...pair, detail: { ...detail, fields: [customer, customer] } })).toMatchObject({
    scope: 'detail',
    index: 1,
  })
})

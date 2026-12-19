import { parseFields, type Field, type Row } from '@opsli/shared'

export const defaultColumns = [
  'id',
  'create_by',
  'create_time',
  'update_by',
  'update_time',
  'version',
  'deleted',
].map((fieldName, sort) => ({
  fieldName,
  fieldComments: ['主键', '创建人', '创建时间', '修改人', '修改时间', '版本', '删除标识'][sort],
  fieldType: fieldName.endsWith('time') ? 'datetime' : sort === 5 ? 'int' : sort === 6 ? 'char' : 'bigint',
  javaType: fieldName.endsWith('time') ? 'Date' : sort === 5 ? 'Integer' : 'String',
  fieldLength: sort < 5 ? 19 : 1,
  izPk: sort === 0 ? '1' : '0',
  izNotNull: '1',
  izShowForm: '0',
  izShowList: '0',
  sort,
}))

export const treeParentColumn: Row = {
  fieldName: 'parent_id',
  fieldComments: '父级主键',
  fieldType: 'bigint',
  javaType: 'String',
  fieldLength: 19,
  fieldPrecision: 0,
  izPk: '0',
  izNotNull: '1',
  izShowForm: '1',
  izShowList: '0',
  showType: '0',
  validateType: '',
  dictTypeCode: '',
  queryType: '',
}

export const wizardSteps = ['数据库表设置', '前端展示设置', '后端实体设置']

const specs = [
  'fieldName!:字段名 fieldComments!:字段描述 fieldType!:数据库类型:@mysql_data_type fieldLength:长度:number fieldPrecision:小数位:number izPk:主键:bool izNotNull:非空:bool sort!:排序:number',
  'izShowForm:显示表单:bool izShowList:显示列表:bool showType:控件类型:@show_type queryType:查询方式:@query_type',
  'javaType!:Java类型:@java_data_type dictTypeCode:字典类型编号 validateType:校验规则:@validate_type',
]

const fieldOverrides: Record<string, Partial<Field>> = {
  fieldName: { rule: 'general' },
  fieldLength: { rule: 'integer', min: 0, maxNum: 20000 },
  fieldPrecision: { rule: 'integer', min: 0, maxNum: 100 },
  sort: { rule: 'integer', min: 0 },
  dictTypeCode: { rule: 'general' },
}

export const wizardGroups = specs.map((spec) =>
  parseFields(spec).map((f) => ({ ...f, ...(fieldOverrides[f.key] || {}) })),
)

export const protectedWizardNames = new Set([...defaultColumns.map((c) => c.fieldName), 'tenant_id'])

export function withTenantColumn(columns: Row[], enabled: boolean, existing = false): Row[] {
  const found = columns.some((c) => c.fieldName === 'tenant_id')
  if (found === enabled) return columns
  if (!enabled) return columns.filter((c) => c.fieldName !== 'tenant_id')
  return [
    ...columns,
    {
      ...defaultColumns[1],
      fieldName: 'tenant_id',
      fieldComments: '租户编号',
      izNotNull: existing ? '0' : '1',
      sort: Math.max(-1, ...columns.map((column) => Number(column.sort) || 0)) + 1,
    },
  ]
}

export function syncTableTypeColumns(columnList: Row[], tableType: string): Row[] {
  const hasParent = columnList.some((c) => c.fieldName === 'parent_id')
  let next = columnList
  if (tableType === '1' && !hasParent) {
    const idIndex = columnList.findIndex((c) => c.fieldName === 'id')
    const insertAt = idIndex >= 0 ? idIndex + 1 : columnList.length
    next = [...columnList.slice(0, insertAt), { ...treeParentColumn }, ...columnList.slice(insertAt)]
  } else if (tableType !== '1' && hasParent) {
    next = columnList.filter((c) => c.fieldName !== 'parent_id')
  }
  return next.map((col, sort) => ({ ...col, sort }))
}

export function applyFieldChange(
  item: Row,
  key: string,
  value: unknown,
  safeTypes?: Record<string, string[]>,
): Row {
  const next: Row = { ...item, [key]: value }
  if (key === 'izPk') next.izNotNull = value === '1' ? '1' : '0'
  if (key === 'fieldType') {
    const types: string[] = safeTypes?.[String(value)] || []
    if (!types.includes(next.javaType)) next.javaType = types[0] || ''
  }
  if (key === 'showType') {
    const st = String(value ?? '')
    if (!st) {
      next.izShowForm = '0'
      next.izShowList = '0'
      next.queryType = ''
      next.dictTypeCode = ''
    } else {
      if (st !== '2') next.dictTypeCode = ''
      if (st === '2') {
        next.javaType = 'String'
        if (String(next.izShowList) === '1') next.queryType = 'EQ'
      } else if ((st === '3' || st === '4') && String(next.izShowList) === '1') {
        next.queryType = 'RANGE'
      }
    }
  }
  if (key === 'izShowList') {
    if (String(value) !== '1') next.queryType = ''
    else if (String(next.showType) === '2') next.queryType = 'EQ'
    else if (String(next.showType) === '3' || String(next.showType) === '4') next.queryType = 'RANGE'
  }
  return next
}

export function resolveWizardControl(f: Field, field: Row, initial?: Row, isTree = false): Field {
  if (field.fieldName === 'tenant_id') return { ...f, readonly: true }
  const isProtected =
    protectedWizardNames.has(String(field.fieldName)) || (isTree && String(field.fieldName) === 'parent_id')
  if (f.key === 'fieldName' && isProtected) return { ...f, readonly: true }
  if (f.key === 'izNotNull' && String(field.izPk) === '1') return { ...f, readonly: true }
  const st = String(field.showType ?? '')
  if ((f.key === 'izShowForm' || f.key === 'izShowList') && !st) return { ...f, readonly: true }
  if (
    f.key === 'queryType' &&
    (!st || String(field.izShowList) !== '1' || st === '2' || st === '3' || st === '4')
  )
    return { ...f, readonly: true }
  if (f.key === 'javaType' && st === '2') {
    const types: string[] | undefined = initial?.safeTypes?.[field.fieldType]
    return {
      ...f,
      readonly: true,
      ...(types?.length ? { dict: undefined, choices: types.map((value) => ({ label: value, value })) } : {}),
    }
  }
  if (f.key === 'dictTypeCode') {
    if (st === '2') return { ...f, required: true, readonly: false }
    return { ...f, readonly: true, required: false }
  }
  const types: string[] | undefined =
    f.key === 'fieldType'
      ? initial?.types
      : f.key === 'javaType'
        ? initial?.safeTypes?.[field.fieldType]
        : undefined
  if (types?.length)
    return { ...f, dict: undefined, choices: types.map((value) => ({ label: value, value })) }
  return f.key === 'validateType' ? { ...f, kind: 'multi' } : f
}

import { defaultColumns, protectedWizardNames } from './wizard-rules'

export const fieldTypes = {
  varchar: ['短文本', 'String', 100, '0'],
  text: ['长文本', 'String', 0, '1'],
  int: ['整数', 'Integer', 11, '0'],
  decimal: ['小数', 'BigDecimal', 10, '0'],
  date: ['日期', 'Date', 0, '4'],
  datetime: ['日期时间', 'Date', 0, '3'],
} as const
export type DraftField = {
  name: string
  label: string
  type: keyof typeof fieldTypes
  required: boolean
  query: boolean
  inList: boolean
  inForm: boolean
  dictionary: string
}
export type TableDraft = { tableName: string; comments: string; fields: DraftField[] }

export function newField(): DraftField {
  return {
    name: '',
    label: '',
    type: 'varchar',
    required: false,
    query: false,
    inList: true,
    inForm: true,
    dictionary: '',
  }
}

export function editField(field: DraftField, change: Partial<DraftField>): DraftField {
  const next = { ...field, ...change }
  if (change.inList === false) next.query = false
  if (change.query) next.inList = true
  if (change.inForm === false) next.required = false
  if (change.required) next.inForm = true
  if (next.type !== 'varchar') next.dictionary = ''
  return next
}

function validName(name: string) {
  return (
    /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(name) && name.length <= 64 && !/^(sys|gen|opsli)_/.test(name)
  )
}

export function draftIssue(draft: TableDraft) {
  if (!draft.comments.trim()) return { message: '请填写表描述' }
  if (!validName(draft.tableName)) return { message: '请用小写字母开头的英文表名，可含数字和单下划线' }
  if (!draft.fields.length || draft.fields.length > 30) return { message: '请配置 1 至 30 个业务字段' }
  const names = new Set<string>()
  for (const [index, field] of draft.fields.entries()) {
    const message = !field.label.trim()
      ? '请填写字段描述'
      : !validName(field.name)
        ? '请填写小写英文的字段名，可含数字和单下划线'
        : protectedWizardNames.has(field.name) || ['tenant_id', 'org_id', 'parent_id'].includes(field.name)
          ? '请更换系统保留字段名'
          : names.has(field.name)
            ? '字段名重复'
            : !Object.hasOwn(fieldTypes, field.type)
              ? '请选择字段类型'
              : field.dictionary && !validName(field.dictionary)
                ? '请检查字典编号'
                : ''
    if (message) return { index, message: '第 ' + (index + 1) + ' 行' + message }
    names.add(field.name)
  }
}

// 仅带入白名单中的业务设置。新表的主键、审计列、同步状态均不能由模型指定。
export function wizardValues(draft: TableDraft) {
  const flag = (value: boolean) => (value ? '1' : '0')
  const columns = draft.fields.map((f, i) => {
    const [, javaType, fieldLength, control] = fieldTypes[f.type]
    const showType = f.dictionary ? '2' : control
    const query =
      showType === '3' || showType === '4'
        ? 'RANGE'
        : showType === '2' || javaType !== 'String'
          ? 'EQ'
          : 'LIKE'
    return {
      fieldName: f.name,
      fieldComments: f.label,
      fieldType: f.type,
      fieldLength,
      javaType,
      showType,
      ...(f.type === 'decimal' ? { fieldPrecision: 2 } : {}),
      izPk: '0',
      izNotNull: flag(f.required),
      izShowList: flag(f.inList),
      izShowForm: flag(f.inForm),
      queryType: f.query ? query : '',
      dictTypeCode: f.dictionary,
      sort: defaultColumns.length + i,
    }
  })
  return {
    tableName: draft.tableName,
    comments: draft.comments,
    jdbcType: 'mysql',
    tableType: '0',
    columnList: [...defaultColumns.map((c) => ({ ...c })), ...columns],
  }
}

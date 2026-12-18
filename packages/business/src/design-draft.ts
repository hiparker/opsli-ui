import type { Choice } from '@opsli/shared'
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
  options?: Choice[]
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
  if (next.dictionary !== field.dictionary || !next.dictionary) delete next.options
  return next
}

export function suggestOptions(field: DraftField): Choice[] {
  if (field.options?.length) return field.options
  const labels = field.label.startsWith('是否')
    ? ['否', '是']
    : field.label.endsWith('性别')
      ? ['男', '女', '未知']
      : /开票状态|发票状态/.test(field.label)
        ? ['待开票', '已开票', '已作废']
        : field.label.endsWith('回款状态')
          ? ['未回款', '部分回款', '已回款']
          : field.label.endsWith('发票类型')
            ? ['普通发票', '专用发票']
            : ['', '']
  return labels.map((label, i) => ({ label, value: String(i) }))
}

export function optionIssue(code: string, name: string, options: Choice[]) {
  if (!validName(code) || code.startsWith('tdict_') || code.length > 58)
    return '编号须以小写字母开头，最多 58 位，请勿包含租户前缀'
  if (!name.trim()) return '请填写字典名称'
  if (options.length < 2 || options.length > 20) return '请填写 2 至 20 个选项'
  const labels = new Set<string>(),
    values = new Set<string>()
  for (const [i, item] of options.entries()) {
    const label = item.label.trim().toLowerCase(),
      value = item.value.toLowerCase()
    if (!label || !value) return '请补全选项 ' + (i + 1) + ' 的名称和值'
    if (!/^[a-z0-9_-]{1,40}$/.test(value))
      return '选项 ' + (i + 1) + ' 的值只支持字母、数字、下划线和短横线'
    if (labels.has(label) || values.has(value)) return '选项 ' + (i + 1) + ' 的名称或值重复'
    labels.add(label)
    values.add(value)
  }
}

export function validationFor(f: DraftField) {
  if (f.dictionary) return ''
  if (f.type === 'int') return 'IS_INTEGER'
  if (f.type === 'decimal' && /金额|单价|价格|费用|税额|价税合计/.test(f.label)) return 'IS_MONEY'
  if (f.type !== 'varchar') return ''
  if (/邮箱|电子邮件/.test(f.label) || /(^|_)e?mail$/.test(f.name)) return 'IS_EMAIL'
  if (/手机号|手机号码|移动电话/.test(f.label) || /(^|_)mobile(_phone)?$/.test(f.name)) return 'IS_MOBILE'
  return ''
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
    // 与后端一致，避免字段名转换成 Java 属性后重名
    const property = field.name.replace(/_(?=[0-9])/g, '')
    const message = !field.label.trim()
      ? '请填写字段描述'
      : !validName(field.name)
        ? '请填写小写英文的字段名，可含数字和单下划线'
        : protectedWizardNames.has(field.name) || ['tenant_id', 'org_id', 'parent_id'].includes(field.name)
          ? '请更换系统保留字段名'
          : names.has(property)
            ? '字段名重复'
            : !Object.hasOwn(fieldTypes, field.type)
              ? '请选择字段类型'
              : field.dictionary && !validName(field.dictionary)
                ? '请检查字典编号'
                : ''
    if (message) return { index, message: '第 ' + (index + 1) + ' 行' + message }
    names.add(property)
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
      validateType: validationFor(f),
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

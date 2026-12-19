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
export type DraftTable = { tableName: string; comments: string; fields: DraftField[] }
export type TableDraft = DraftTable & { detail?: DraftTable & { foreignKey: string } }
export type Scope = 'main' | 'detail'
type Issue = {
  message: string
  index?: number
  control?: 'label' | 'name' | 'type' | 'dictionary'
  target?: 'comments' | 'tableName' | 'foreignKey'
}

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

const reserved = new Set([
  ...protectedWizardNames,
  ...(
    'tenant_id org_id org_id_group parent_id serial_version_uid user_id role_id permissions password token is_admin delected ' +
    'select from where order group index key table limit primary insert update delete join values column desc as by rank ' +
    'abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null'
  ).split(' '),
])
export function subModuleName(tableName: string) {
  const name = tableName
    .replace(/^biz_/, '')
    .replace(/[^a-z]/g, '')
    .slice(0, 40)
  return name && !reserved.has(name) ? name : 'records'
}
const relationReserved = new Set(['ts', 'org_ids'])
const property = (value: string) => value.replace(/_(?=[0-9])/g, '')
const validLabel = (value: string) =>
  /^[\p{Script=Han}a-zA-Z0-9][\p{Script=Han}a-zA-Z0-9 _（）()·-]{0,59}$/u.test(value) &&
  value === value.trim()

export function draftIssue(draft: TableDraft): (Issue & { scope: Scope }) | undefined {
  const child = draft.detail
  const main = tableIssue(draft, !!child)
  if (main) return { ...main, scope: 'main', message: (child ? '主表 · ' : '') + main.message }
  if (!child) return
  const detail = tableIssue(child, true)
  if (detail) return { ...detail, scope: 'detail', message: '子表 · ' + detail.message }
  if (draft.tableName.replaceAll('_', '') === child.tableName.replaceAll('_', ''))
    return { scope: 'detail', target: 'tableName', message: '主子表名转换成 Java 类名后不能相同' }
  const key = child.foreignKey
  if (!key || !validName(key) || reserved.has(key) || relationReserved.has(key))
    return {
      scope: 'detail',
      target: 'foreignKey',
      message: '子表关联字段须为非保留的小写英文名称，可含数字和单下划线',
    }
  if (child.fields.some((f) => property(f.name) === property(key)))
    return { scope: 'detail', target: 'foreignKey', message: '子表关联字段与业务字段冲突，请勿重复添加' }
  if (!child.fields.some((f) => f.inForm))
    return { scope: 'detail', index: 0, message: '子表至少需要一个可编辑的业务字段' }
}

function tableIssue(draft: DraftTable, relations: boolean): Issue | undefined {
  if (!validLabel(draft.comments)) return { target: 'comments', message: '请填写有效的表描述' }
  if (reserved.has(draft.tableName)) return { target: 'tableName', message: '表名为系统保留名，请更换' }
  if (!validName(draft.tableName))
    return { target: 'tableName', message: '请用小写字母开头的英文表名，可含数字和单下划线' }
  if (!draft.fields?.length || draft.fields.length > 30) return { message: '请配置 1 至 30 个业务字段' }
  const names = new Set<string>()
  for (const [index, field] of draft.fields.entries()) {
    // 与后端一致，避免字段名转换成 Java 属性后重名
    const issue = (control: Issue['control'], text: string): Issue => ({
      index,
      control,
      message: '第 ' + (index + 1) + ' 行' + text,
    })
    if (!validLabel(field.label)) return issue('label', '请填写有效的字段描述')
    if (!validName(field.name)) return issue('name', '请填写小写英文的字段名，可含数字和单下划线')
    if (reserved.has(field.name) || (relations && relationReserved.has(field.name)))
      return issue('name', '请更换系统保留字段名')
    if (names.has(property(field.name))) return issue('name', '字段名重复')
    if (!Object.hasOwn(fieldTypes, field.type)) return issue('type', '请选择字段类型')
    if (
      field.dictionary &&
      (field.type !== 'varchar' || !validName(field.dictionary) || reserved.has(field.dictionary))
    )
      return issue('dictionary', '请检查字典编号')
    if ((field.required && !field.inForm) || (field.query && !field.inList))
      return issue('label', '必填字段须显示在表单，查询字段须显示在列表')
    names.add(property(field.name))
  }
}

// 仅带入白名单中的业务设置。新表的主键、审计列、同步状态均不能由模型指定。
export function wizardValues(draft: TableDraft) {
  if (draft.detail) throw Error('主子表不能带入单表向导')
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

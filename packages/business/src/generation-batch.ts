import { choices, parseFields, type Field, type Row } from '@opsli/shared'

export const commonFields = (templates: Row[]): Field[] => [
  { key: 'packageName', label: '包路径', required: true, rule: 'package' },
  { key: 'moduleName', label: '模块名', required: true, rule: 'letter' },
  { key: 'authorName', label: '作者', required: true, rule: 'name' },
  { key: 'templateId', label: '代码模板', choices: choices(templates, 'tempName'), required: true },
]

export const tableFields: Field[] = parseFields(
  'codeTitle!:代码标题 codeTitleBrief!:标题简介 subModuleName!:子模块名',
).map((f) => ({ ...f, rule: f.key === 'subModuleName' ? 'letter' : 'name' }))

export function sharedOptions(row: Row) {
  const { packageName, moduleName, authorName, templateId } = row
  return { packageName, moduleName, authorName, templateId }
}

export function tableOptions(table: Row, last?: Row) {
  const title = table.comments?.trim() || table.tableName
  return {
    tableId: table.id,
    tableType: table.tableType,
    id: last?.id,
    version: last?.version,
    codeTitle: last?.codeTitle || title,
    codeTitleBrief: last?.codeTitleBrief || title,
    subModuleName: last?.subModuleName || table.tableName.replace(/[^a-zA-Z]/g, '').toLowerCase(),
  }
}

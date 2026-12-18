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

// 表格组件只回传当前页勾选项。已有项保持次序，第一张表决定公共参数。
export function selectBatchPage(previous: Row[], page: Row[], keys: string[]) {
  const visible = new Set(page.map((table) => table.id))
  const checked = new Set(keys)
  const tables = previous.filter((table) => !visible.has(table.id) || checked.has(table.id))
  const existing = new Set(tables.map((table) => table.id))
  for (const table of page) {
    if (!checked.has(table.id) || existing.has(table.id)) continue
    tables.push(table)
    existing.add(table.id)
  }
  if (tables.length > 10) return { error: '最多选择 10 张表，请减少勾选或分批生成' } as const
  if (tables.some((table) => table.tableType !== tables[0].tableType))
    return { error: '请选择相同表类型，按类型分批生成' } as const
  return { tables } as const
}

export type PlanItem = {
  id: string
  tableName: string
  codeTitle: string
  codeTitleBrief: string
  subModuleName: string
}
export type Plan = {
  id: string
  name: string
  version: number
  config: ReturnType<typeof sharedOptions> & { tableType: string; tables: PlanItem[] }
}

// 只保存用户配置。生成记录的 id、版本和预览指纹必须由当前表重新获取。
export function planConfig(tables: Row[], common: Row, details: Row[]): Plan['config'] {
  return {
    ...sharedOptions(common),
    tableType: tables[0].tableType,
    tables: tables.map(({ id, tableName }, i) => {
      const { codeTitle, codeTitleBrief, subModuleName } = details[i]
      return { id, tableName, codeTitle, codeTitleBrief, subModuleName }
    }),
  }
}

export function applyPlanItem(current: Row, item?: PlanItem): Row {
  if (!item) return current
  if (item.id !== current.tableId) throw Error('方案中的表与当前清单不一致，请重新载入')
  const { codeTitle, codeTitleBrief, subModuleName } = item
  return { ...current, codeTitle, codeTitleBrief, subModuleName }
}

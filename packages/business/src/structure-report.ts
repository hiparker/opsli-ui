export type Inspection = {
  tableName: string
  exists: boolean
  configuredCount: number
  actualCount: number
  differences: { field: string; actual?: string; configured?: string; reason: string }[]
}
export type InspectionResult = { id: string; report?: Inspection; error?: string; archived?: boolean }
type Table = { id: string; tableName: string }

export function inspectionRows(tables: Table[], results: InspectionResult[]) {
  if (
    !Array.isArray(results) ||
    tables.length !== results.length ||
    tables.some(({ id }, i) => id !== results[i]?.id)
  )
    throw Error('检测结果不完整，请重新检测')
  return tables.map(({ id, tableName }, i) => {
    const { report, error, archived } = results[i]
    if (!report) return { id, tableName, status: '失败', error: error || '无法检测此表' }
    if (report.tableName !== tableName)
      return { id, tableName, status: '失败', error: '表名已变更，请重新核对选表或更新方案' }
    const status = !report.exists ? '缺表' : report.differences.length ? '差异' : '一致'
    return { id, tableName, status, report, archived }
  })
}
type Rows = ReturnType<typeof inspectionRows>

export function inspectionSummary(rows: Rows) {
  return ['一致', '差异', '缺表', '失败']
    .map((label) => label + ' ' + rows.filter((row) => row.status === label).length)
    .join(' · ')
}

// 外部内容只作为单行文本，避免表名、错误消息或字段值改变报告结构。
function cell(value?: string) {
  return (value || '—')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[&<>|\\`*[\]~]/g, (c) => '&#' + c.charCodeAt(0) + ';')
}

export function inspectionMarkdown(rows: Rows, time: number, planName?: string) {
  const lines = [
    '# OPSLI 表结构检测报告',
    '',
    '检测时间（UTC） ' + new Date(time).toISOString(),
    '',
    ...(planName ? ['生成方案 · ' + cell(planName), ''] : []),
    '共 ' + rows.length + ' 张表 · ' + inspectionSummary(rows),
    '',
    '仅比较字段类型、长度、精度、主键和非空约束，未比较索引、默认值、注释和字段顺序',
    '',
  ]
  for (const { tableName, status, report, error } of rows) {
    lines.push('## ' + cell(tableName) + ' · ' + status, '')
    if (!report) {
      lines.push('检测失败 · ' + cell(error), '')
      continue
    }
    lines.push('生成器 ' + report.configuredCount + ' 列 · 数据库 ' + report.actualCount + ' 列', '')
    if (!report.differences.length) continue
    lines.push('| 字段 | 原因 | 生成器 | 数据库 |', '| --- | --- | --- | --- |')
    for (const { field, reason, configured, actual } of report.differences)
      lines.push('| ' + [field, reason, configured, actual].map(cell).join(' | ') + ' |')
    lines.push('')
  }
  return lines.join('\n')
}

type FieldSnapshot = Inspection['differences'][number]
export type InspectionSnapshot = { report: Inspection; fields: FieldSnapshot[] }

export function compareInspections(before: InspectionSnapshot, after: InspectionSnapshot) {
  const old = new Map(before.fields.map((field) => [field.field, field]))
  const current = new Map(after.fields.map((field) => [field.field, field]))
  const fields = new Set([...old.keys(), ...current.keys()])
  const change = (a?: string, b?: string) => (a === b ? b : (a || '—') + ' → ' + (b || '—'))
  const rows: FieldSnapshot[] = []
  for (const field of fields) {
    const a = old.get(field),
      b = current.get(field)
    if (a?.actual === b?.actual && a?.configured === b?.configured && a?.reason === b?.reason) continue
    rows.push({
      field,
      reason: !a
        ? '新增字段'
        : !b
          ? '移除字段'
          : a.reason && !b.reason
            ? '差异已消除'
            : !a.reason && b.reason
              ? '新增差异'
              : '定义变化',
      configured: change(a?.configured, b?.configured),
      actual: change(a?.actual, b?.actual),
    })
  }
  return rows
}

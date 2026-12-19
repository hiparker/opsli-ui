export type ImportColumn = { key: string; label: string; required: boolean; kind: string }
export type Sheet = { headers: string[]; columns: ImportColumn[] }
export type Issue = { row: number; column: number; field: string; message: string }
export type Preview = {
  ticket: string
  preview: {
    total: number
    invalidRows: number
    issues: Issue[]
    samples: { row: number; values: string[] }[]
  }
}

const aliases = [
  ['客户名称', '公司全称', '企业名称', '客户全称', '公司名称'],
  ['联系人', '对接人', '联系人姓名'],
  ['联系电话', '手机号', '手机号码', '电话', '联系方式'],
  ['发票号码', '发票号', '票号'],
  ['购方名称', '购买方名称', '购方', '开票抬头'],
  ['开票日期', '开票时间', '出票日期'],
  ['汽车品牌', '品牌'],
  ['汽车类型', '车型'],
]
const norm = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s_*-]/g, '')

// 精确匹配优先，不用列顺序解决重名和歧义。
export function matchSheet({ headers, columns }: Sheet) {
  const mapping = headers.map(() => '')
  for (const exact of [true, false]) {
    const choices = headers.map((header, i) => {
      if (mapping[i]) return []
      const name = norm(header)
      return columns.filter((c) => {
        if (mapping.includes(c.key) || !name) return false
        if (exact) return name === norm(c.label) || name === norm(c.key)
        return aliases.some((group) => group.includes(name) && group.includes(norm(c.label)))
      })
    })
    choices.forEach((list, i) => {
      if (list.length === 1 && choices.filter((other) => other.includes(list[0])).length === 1)
        mapping[i] = list[0].key
    })
  }
  return mapping
}

export function mappingIssue(sheet: Sheet, keys: string[]) {
  const selected = keys.filter((key) => key && key !== '-')
  if (
    keys.length !== sheet.headers.length ||
    selected.some((key) => !sheet.columns.some((c) => c.key === key))
  )
    return '映射与当前工作表不一致'
  if (!selected.length) return '至少选择一个导入字段'
  if (new Set(selected).size !== selected.length) return '一个字段不能重复映射'
  const missing = sheet.columns.filter((c) => c.required && !selected.includes(c.key))
  return missing.length ? '尚未匹配必填字段「' + missing.map((c) => c.label).join('、') + '」' : ''
}

export function savedMapping(scope: string, sheet: Sheet): string[] | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(scope) || 'null')
    if (Array.isArray(saved) && saved.every((k) => typeof k === 'string') && !mappingIssue(sheet, saved))
      return saved
  } catch {
    // 禁用存储时仍可手动导入
  }
}

export function errorReport(issues: Issue[]) {
  const quote = (value: string | number) => {
    const text = String(value)
    return '"' + (/^\s*[=+\-@]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"'
  }
  return (
    '\uFEFF原行号,原列号,目标字段,错误原因\r\n' +
    issues.map((i) => [i.row, i.column || '', i.field, i.message].map(quote).join(',')).join('\r\n')
  )
}

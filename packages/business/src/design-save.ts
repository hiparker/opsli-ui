import { subModuleName, type TableDraft } from './design-draft'

export type Definition = { id: string; tableName: string; comments: string; tableType: '0' }
export type SavedRelation = { main: Definition; detail: Definition; foreignKey: string }

export const relationTemplates = [
  { id: '2050101000000000100', tempName: 'ReactArcoDesign' },
  { id: '2050101000000000200', tempName: 'ReactAntDesign' },
]

export function savedPairMatches(draft: TableDraft, saved: SavedRelation) {
  return (
    !!draft.detail &&
    !!saved?.main?.id &&
    !!saved.detail?.id &&
    saved.main.id !== saved.detail.id &&
    draft.tableName === saved.main.tableName &&
    draft.detail.tableName === saved.detail.tableName &&
    draft.detail.foreignKey === saved.foreignKey &&
    saved.main.tableType === '0' &&
    saved.detail.tableType === '0'
  )
}

// 使用内置表单模板。生成参数仍可在预览的上一步调整。
export function relationDefaults(main: Pick<Definition, 'tableName' | 'comments'>, edition: string) {
  const title = main.comments.replace(/[^\u4E00-\u9FA5a-zA-Z0-9_]/g, '') || '业务管理'
  return {
    codeTitle: title,
    codeTitleBrief: title,
    authorName: 'OPSLI',
    packageName: 'org.opsli.modulars',
    moduleName: 'biz',
    subModuleName: subModuleName(main.tableName),
    templateId: relationTemplates[edition === 'arco' ? 0 : 1].id,
  }
}

export function pairParameters({ main, detail, foreignKey }: SavedRelation, edition: string) {
  return {
    ...relationDefaults(main, edition),
    tableId: main.id,
    tableType: main.tableType,
    childTableId: detail.id,
    foreignKey,
  }
}

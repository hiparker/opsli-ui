import { ArrowRight } from 'lucide-react'
import type { Scope, TableDraft } from './design-draft'

export function DesignRelation({
  draft,
  scope,
  choose,
  changeKey,
}: {
  draft: TableDraft
  scope: Scope
  choose: (scope: Scope) => void
  changeKey: (value: string, target: EventTarget) => void
}) {
  const detail = draft.detail
  if (!detail) return null
  function node(id: Scope, title: string) {
    const table = id === 'detail' ? draft.detail! : draft
    return (
      <button type="button" className="design-node" aria-pressed={scope === id} onClick={() => choose(id)}>
        <span>
          {title} · {table.fields.length} 个字段
        </span>
        <strong>{table.comments || '未命名'}</strong>
        <span title={table.tableName}>{table.tableName}</span>
      </button>
    )
  }
  return (
    <section aria-label="主子表关联" className="design-relation">
      {node('main', '主表')}
      <div className="design-edge">
        <div aria-label="一对多">
          1 <ArrowRight size={16} /> N
        </div>
        <span>id</span>
        <ArrowRight size={15} />
        <input
          className="native"
          value={detail.foreignKey}
          maxLength={64}
          aria-label="子表关联字段"
          placeholder="子表关联字段"
          onChange={(e) => changeKey(e.target.value, e.target)}
        />
      </div>
      {node('detail', '子表')}
    </section>
  )
}

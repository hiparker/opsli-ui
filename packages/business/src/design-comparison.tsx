import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useUI, useWide } from './ui'
import type { Change } from './design-revision'

export function DesignComparison({
  changes,
  selected,
  select,
}: {
  changes: Change[]
  selected: Set<string>
  select: (next: Set<string>) => void
}) {
  const { Button } = useUI()
  const size = useWide() ? 5 : 2
  const [offset, turn] = useState(0)
  const page = Math.floor(offset / size)
  const pages = Math.ceil(changes.length / size)
  return (
    <section className="design-comparison" aria-label="字段变更对比">
      <div className="design-heading">
        <strong role="status">
          已选 {selected.size} / {changes.length} 项
        </strong>
        <Button
          link
          onClick={() => select(new Set(changes.filter((c) => c.kind !== '删除').map((c) => c.field.name)))}
        >
          只选新增和修改
        </Button>
        <Button link onClick={() => select(new Set())}>
          清空选择
        </Button>
      </div>
      {changes.slice(page * size, (page + 1) * size).map(({ field, kind, details }) => (
        <label key={field.name} className="design-delta">
          <input
            type="checkbox"
            aria-label={kind + ' ' + field.label}
            checked={selected.has(field.name)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.stopPropagation()
            }}
            onChange={(e) => {
              const next = new Set(selected)
              if (e.target.checked) next.add(field.name)
              else next.delete(field.name)
              select(next)
            }}
          />
          <span className={kind === '删除' ? 'danger-text' : 'muted'}>{kind}</span>
          <span>
            <strong>{field.label}</strong> <span className="muted">{field.name}</span>
          </span>
          <span className="design-values">
            {details.map((item) => (
              <span key={item}>{item}</span>
            ))}
          </span>
        </label>
      ))}
      {pages > 1 && (
        <div className="wizard-pager">
          <button type="button" title="上一页变更" disabled={!page} onClick={() => turn((page - 1) * size)}>
            <ChevronLeft size={16} />
          </button>
          <span>
            {page + 1} / {pages}
          </span>
          <button
            type="button"
            title="下一页变更"
            disabled={page + 1 >= pages}
            onClick={() => turn((page + 1) * size)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}
      <p className="design-hint">只修改当前草稿，未勾选的字段保持原样。删除项需单独勾选</p>
    </section>
  )
}

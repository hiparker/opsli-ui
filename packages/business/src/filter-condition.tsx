import { useState } from 'react'
import type { Field, Row } from '@opsli/shared'
import { maxAlternatives } from './list-preferences'
import { Fields, Input } from './ui'

/** 保留原生日期、数字和字典控件。每个备选值单独编辑，不拆分文本中的逗号。 */
export function FilterCondition({ field, row, set }: { field: Field; row: Row; set: (row: Row) => void }) {
  const [page, turn] = useState(0)
  const value = row[field.key]
  const items: string[] = Array.isArray(value) ? value : [String(value ?? '')]
  const count = items.length
  const size = 3
  const current = Math.min(page, Math.ceil(count / size) - 1)
  const start = current * size
  const update = (next: string[]) => set({ ...row, [field.key]: next.length === 1 ? next[0] : next })
  if (!field.alternatives) return <Fields fields={[field]} row={row} set={set} />
  return (
    <div className="filter-options">
      <div className="filter-option-title">
        <span>{field.label}</span>
        <button
          type="button"
          aria-label={field.label + '添加或条件'}
          disabled={count >= maxAlternatives}
          onClick={() => {
            turn(Math.floor(count / size))
            update([...items, ''])
          }}
        >
          + 或
        </button>
      </div>
      {items.slice(start, start + size).map((option, offset) => {
        const i = start + offset
        return (
          <div key={i} className="filter-option">
            {!!i && <span>或</span>}
            <Input
              field={{ ...field, label: i ? field.label + '选项' + (i + 1) : field.label }}
              value={option}
              onChange={(v) => update(items.map((old, j) => (j === i ? String(v ?? '') : old)))}
            />
            {count > 1 && (
              <button
                type="button"
                aria-label={'移除' + field.label + '选项' + (i + 1)}
                onClick={() => update(items.filter((_, j) => j !== i))}
              >
                ×
              </button>
            )}
          </div>
        )
      })}
      {count > size && (
        <div className="pref-pages">
          <button type="button" disabled={current === 0} onClick={() => turn(current - 1)}>
            上一组选项
          </button>
          <span>
            {current + 1} / {Math.ceil(count / size)}
          </span>
          <button type="button" disabled={start + size >= count} onClick={() => turn(current + 1)}>
            下一组选项
          </button>
        </div>
      )}
    </div>
  )
}

import { useState } from 'react'
import { ChevronDown, Maximize2, Minimize2, RotateCcw, Sparkles, Undo2, Redo2, X } from 'lucide-react'
import type { Analysis } from './analysis'
import { Value } from './ui'

// One open drawer, one scope. Keep a short answer, never a row, chart dataset or drill key.
export type Turn = Analysis & { answer?: string }

export function Conversation({
  history,
  metrics,
  position,
  answer,
  move,
  reset,
  full,
  toggle,
  remove,
  ready,
}: {
  history: Turn[]
  metrics: Analysis['metric'][]
  position: number
  answer?: string
  move: (index: number) => void
  reset: () => void
  full: boolean
  toggle: () => void
  remove: (key: string, label: string) => void
  ready: boolean
}) {
  const [expanded, expand] = useState(false)
  const current = history[position]
  const before = history[position - 1]
  const removed = before?.conditions.filter((f) => !Object.hasOwn(current.extra, f.key)) ?? []
  const canReview = (turn: Turn) =>
    ready &&
    [turn.metric.id, ...(turn.pivot?.extraMetrics ?? [])].every((id) => metrics.some((m) => m.id === id))
  const jump = (index: number) => {
    expand(false)
    move(index)
  }
  return (
    <div className="assistant-toolbar">
      <div className="conversation-actions">
        {history.length > 1 ? (
          <button type="button" aria-expanded={expanded} onClick={() => expand(!expanded)}>
            对话记录 · {history.length - 1} <ChevronDown size={14} />
          </button>
        ) : (
          <strong>
            <Sparkles size={16} />
            数据概览
          </strong>
        )}
        <div>
          {position > 0 && (
            <button type="button" onClick={() => jump(position - 1)}>
              <Undo2 size={14} />
              上一步
            </button>
          )}
          {position < history.length - 1 && (
            <button type="button" onClick={() => jump(position + 1)}>
              <Redo2 size={14} />
              重做
            </button>
          )}
          {(history.length > 1 || !ready) && (
            <button
              type="button"
              onClick={() => {
                expand(false)
                reset()
              }}
            >
              <RotateCcw size={14} />
              重新开始
            </button>
          )}
          <button
            type="button"
            aria-label={full ? '退出全屏' : '全屏显示'}
            title={full ? '退出全屏' : '全屏显示'}
            onClick={toggle}
          >
            {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </div>
      {expanded && (
        <ol className="conversation-history" aria-label="本次对话">
          {history.map((turn, i) => (
            <li key={i}>
              <button
                type="button"
                aria-current={position === i ? 'step' : undefined}
                disabled={!canReview(turn)}
                onClick={() => jump(i)}
              >
                {!canReview(turn) ? (
                  '当前无法查看此轮分析'
                ) : (
                  <>
                    <span>{i === 0 ? '初始概览' : turn.question}</span>
                    <small>
                      {turn.metric.label} · 按{turn.metric.dimension || turn.field.label}分组
                      {(position === i ? answer : turn.answer)
                        ? ' · ' + (position === i ? answer : turn.answer)
                        : ''}
                    </small>
                  </>
                )}
              </button>
            </li>
          ))}
        </ol>
      )}
      {current.question && (
        <div className="conversation-turn">
          {!expanded && before?.question && canReview(before) && (
            <button type="button" className="conversation-previous" onClick={() => jump(position - 1)}>
              上轮<span>{before.question}</span>
              {before.answer}
            </button>
          )}
          <div className="conversation-question">{current.question}</div>
          {removed.length > 0 && (
            <div className="conversation-reply">
              {removed.map((f) => (
                <span key={f.key}>已移除{f.label}</span>
              ))}
            </div>
          )}
        </div>
      )}
      {current.conditions.length > 0 && (
        <div className="conversation-filters" aria-label="对话条件">
          {current.conditions.map((field) => {
            const { key, label } = field
            const value = current.extra[key]
            const old = before?.extra[key]
            const changed = JSON.stringify(value) !== JSON.stringify(old)
            return (
              <button
                type="button"
                key={key}
                disabled={!ready}
                aria-label={'移除' + label + '条件'}
                onClick={() => remove(key, label)}
              >
                {changed && (
                  <em>
                    {old == null
                      ? '新增'
                      : Array.isArray(value) && [old].flat().every((v) => value.includes(v))
                        ? '追加'
                        : '替换'}
                  </em>
                )}
                {label}
                {field.filter === 'LIKE' ? '包含' : ' '}
                <Value field={field} value={value} />
                <X size={13} />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

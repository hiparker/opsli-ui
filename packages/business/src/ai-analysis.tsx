import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, BusinessError, call } from '@opsli/api'
import { ArrowUp, LoaderCircle } from 'lucide-react'
import type { Field, Row } from '@opsli/shared'
import { notify } from '@opsli/core'
import { useTask } from './ui'
import {
  assistantContext,
  clarification,
  recommendations,
  localIntent,
  nextAnalysis,
  type Intent,
  type Reason,
} from './assistant'
import type { Analysis } from './analysis'
import type { Metric, Group, Insight } from './statistics'

type Availability = { enabled: boolean; remote: boolean; version: number; reason?: string }
const endpoint = api + 'ai/filter/'
function denied(e: unknown) {
  return e instanceof BusinessError && [403, 100210].includes(e.code)
}
function issue(e: unknown) {
  if (e instanceof BusinessError) {
    if (denied(e)) return '没有此列表的助手权限，请联系管理员核对查询权限'
    if (e.code === 10107) return '模型配置已变更，请重新检查'
    if (e.code === 50181) return e.message
  }
  return '请求失败，未自动重试。请检查服务或使用下方快捷操作'
}

export function AssistantComposer({
  path,
  scope,
  dimensions,
  metrics,
  params,
  current,
  groups,
  insight,
  ready,
  openGroup,
  revision,
  undo,
  redo,
  reset,
  apply,
  editFilters,
  close,
}: {
  path: string
  scope: string
  dimensions: Field[]
  metrics: Metric[]
  params: Row
  current: Analysis
  groups: Group[]
  insight?: Insight
  ready: boolean
  openGroup: (group: Group) => void
  revision: number
  undo?: () => void
  redo?: () => void
  reset: () => void
  apply: (next: Analysis) => void
  editFilters: () => void
  close: () => void
}) {
  const [question, setQuestion] = useState('')
  const [reason, clarify] = useState<Reason>()
  const [error, warn] = useState('')
  const { busy, run } = useTask()
  const pending = useRef<AbortController>()
  const input = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => () => pending.current?.abort(), [revision, groups])
  useEffect(() => {
    clarify(undefined)
    warn('')
    if (revision && !current.question) setQuestion('')
  }, [current.question, revision])
  const status = useQuery({
    queryKey: ['assistant-status', scope, path],
    queryFn: ({ signal }) =>
      call<Availability>(endpoint + 'capabilities', 'get', { resource: path }, undefined, signal),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
  useEffect(() => {
    if (denied(status.error)) {
      notify(issue(status.error), true)
      close()
    }
  }, [status.error, close])
  const enabled = status.data?.enabled && !status.isError && !status.isFetching
  const submit = (raw: string, shortcut = false) =>
    run(async () => {
      const text = raw.trim()
      if (!ready || !text || text.length > 300) return
      warn('')
      clarify(undefined)
      const command = text.replace(/[。！!？?]$/, '')
      if (
        [
          '撤销',
          '撤销上一步',
          '回退',
          '上一步',
          '回到上一步',
          '重做',
          '恢复上一步',
          '重新开始',
          '新对话',
        ].includes(command)
      ) {
        const navigate = ['重新开始', '新对话'].includes(command)
          ? reset
          : ['重做', '恢复上一步'].includes(command)
            ? redo
            : undo
        if (!navigate) return warn('没有可恢复的对话步骤')
        navigate()
        setQuestion('')
        return
      }
      let action = localIntent(text, current, dimensions, metrics)
      if (!action) {
        if (shortcut) {
          clarify('group')
          return
        }
        const cfg = status.data
        if (!enabled || !cfg) {
          clarify('unavailable')
          return
        }
        const abort = new AbortController()
        pending.current = abort
        const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
          n.toString(16).padStart(2, '0'),
        ).join('')
        try {
          action = await call<Intent>(
            endpoint + 'ask',
            'post',
            {
              resource: path,
              text,
              nonce,
              version: cfg.version,
              remote: cfg.remote,
              context: assistantContext(current, dimensions, params),
            },
            undefined,
            abort.signal,
          )
        } catch (e) {
          if (abort.signal.aborted) return
          if (denied(e)) {
            notify(issue(e), true)
            close()
          } else warn(issue(e))
          return
        }
        if (abort.signal.aborted) return
      }
      if (action?.intent === 'clarify') {
        clarify(action.reason)
        return
      }
      if (action?.intent === 'detail') {
        const group = groups[action.index - 1]
        if (!group) {
          clarify('index')
          return
        }
        openGroup(group)
      } else if (action && ['filter', 'analyze', 'overview'].includes(action.intent)) {
        try {
          apply(nextAnalysis(action, text, current, dimensions, metrics, params))
        } catch (e) {
          warn(e instanceof Error ? e.message : '无法应用该方案，请调整问题')
          return
        }
      } else {
        clarify('unsupported')
        return
      }
      if (!shortcut || reason) setQuestion('')
      input.current?.focus()
    })
  const hint = reason ? clarification(reason, dimensions, metrics, groups.length) : null
  const shortcuts = hint?.options ?? recommendations(current, dimensions, metrics, groups, insight)
  return (
    <div className="assistant-composer">
      {hint && <div role="status">{hint.message}</div>}
      {error && <div role="alert">{error}</div>}
      <div className="assistant-shortcuts">
        {Array.from(new Set(shortcuts)).map((q) => (
          <button key={q} type="button" disabled={!ready || busy} onClick={() => void submit(q, true)}>
            {q}
          </button>
        ))}
        <button type="button" disabled={busy} onClick={editFilters}>
          筛选编辑器
        </button>
      </div>
      <div className="assistant-entry">
        <textarea
          ref={input}
          aria-label="向助手提问"
          placeholder={current.question ? '继续追问，或换个问题' : '想了解什么？试试“都有啥数据”'}
          rows={2}
          maxLength={300}
          value={question}
          readOnly={busy}
          onChange={(e) => {
            setQuestion(e.target.value)
            warn('')
            clarify(undefined)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void submit(question)
            }
          }}
        />
        <button
          type="button"
          aria-label="发送问题"
          disabled={!question.trim() || busy || !ready}
          onClick={() => void submit(question)}
        >
          {busy ? <LoaderCircle size={17} /> : <ArrowUp size={18} />}
        </button>
      </div>
      <div className="assistant-notice">
        {status.isFetching ? (
          '正在检查模型状态…'
        ) : enabled ? (
          <span>
            复杂提问最多调用一次{status.data?.remote ? '远程' : '本机'}
            模型，发送本次问题和分析结构。历史对话、筛选值和明细不发送，请勿输入敏感信息
          </span>
        ) : (
          <>
            <span>
              {status.isError ? issue(status.error) : status.data?.reason || '模型暂不可用'}
              ，仍可查询数量、分组排名和明细
            </span>
            <button type="button" disabled={busy} onClick={() => void status.refetch()}>
              重新检查
            </button>
          </>
        )}
      </div>
    </div>
  )
}

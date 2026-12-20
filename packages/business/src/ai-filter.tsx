import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, BusinessError, call } from '@opsli/api'
import { clean, filters, validate, type Resource, type Row } from '@opsli/shared'
import { groupIssue, maxFilters, reversedRange, snapshot, type SavedFilter } from './list-preferences'
import { changeType, filterContext, previewConditions } from './filter-changes'
import { Pick, Value, useFilterChoices, useTask, useUI, useWide } from './ui'
import { FilterCondition } from './filter-condition'

type Status = { enabled: boolean; remote: boolean; version: number; reason?: string | null }
const endpoint = api + 'ai/filter/'

function filterError(error: unknown, checking = false) {
  if (error instanceof BusinessError) {
    if (error.code === 403 || error.code === 100210) return '没有该列表的 AI 筛选权限，请联系管理员核对查询权限'
    if (error.code === 10600) return '当前服务的演示模式限制了 AI 筛选'
    if (error.code === 10107) return '模型配置已变更，请重新打开 AI 筛选'
    if (error.code === 50181) return error.message
  }
  return checking ? '无法获取 AI 筛选状态，请检查网络或稍后重试' : '转换失败，请稍后重试或手动筛选'
}

export function AiFilter({
  resource,
  keys,
  manual,
  editingName,
  startField,
  items,
  applied,
  undo,
  apply,
  close,
}: {
  resource: Resource
  keys: string[]
  manual?: Row
  editingName?: string
  startField: string
  items: SavedFilter[]
  applied: Row
  undo?: () => void
  apply: (values: Row, name: string) => void
  close: () => void
}) {
  const { Panel, Button } = useUI()
  const { busy, run } = useTask()
  const [text, describe] = useState('')
  const [name, rename] = useState(editingName ?? '')
  const [preview, edit] = useState<Row | undefined>(manual)
  const before = clean(applied)
  const hasConditions = Object.keys(before).length > 0
  const [follow, setFollow] = useState(hasConditions)
  const [previous, remember] = useState<{ text: string; follow: boolean; values: Row }>()
  const resume = previous?.text === text.trim() && previous.follow === follow
  const pending = useRef<AbortController>()
  useEffect(() => () => pending.current?.abort(), [])
  const [error, warn] = useState('')
  const limit = useWide() ? 4 : 3
  const status = useQuery({
    enabled: !manual,
    queryKey: ['ai-filter-status', resource.path],
    queryFn: ({ signal }) =>
      call<Status>(endpoint + 'capabilities', 'get', { resource: resource.path }, undefined, signal),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
  const source = resource.fields.filter((f) => keys.includes(f.key))
  const fields = filters(source, keys)
  const all = useFilterChoices(filters(resource.fields, keys), true)
  const context = follow ? filterContext(all, fields, before) : null
  const sending = context && Object.keys(context.current).length > 0
  const firstKey = Object.keys(context?.current ?? {})[0]
  const example = source.find((f) => f.key === firstKey?.replace(/_(LIKE|EQ|BEGIN|END)$/, ''))
  const currentFields = all.filter((f) => Object.hasOwn(before, f.key))
  const ordered = [...all]
    .sort((a, b) => Number(a.filter === 'RANGE') - Number(b.filter === 'RANGE'))
    .map((f) => ({
      ...f,
      label: f.label + (f.filter === 'LIKE' ? '（包含）' : f.filter === 'EQ' ? '（等于）' : ''),
    }))
  const matched = ordered.filter(
    (f) => manual || (preview && (Object.hasOwn(preview, f.key) || Object.hasOwn(before, f.key))),
  )
  const [page, turn] = useState(() =>
    Math.floor(
      Math.max(
        0,
        matched.findIndex((f) => f.key === startField),
      ) / limit,
    ),
  )
  const available = fields.filter((f) => !matched.some((m) => m.key === f.key))
  const cleared = preview && !Object.keys(clean(preview)).length
  const last = Math.max(0, Math.ceil((preview ? matched : currentFields).length / limit) - 1)
  const current = Math.min(page, last)
  const start = current * limit
  const plan = name.trim()
  const updating = !!plan && editingName === plan
  const submit = () => {
    warn('')
    if (preview) {
      for (const [index, field] of matched.entries()) {
        const value = preview[field.key]
        if (!Array.isArray(value)) continue
        const issue = groupIssue(field, value)
        if (issue) {
          turn(Math.floor(index / limit))
          return warn(field.label + '，' + issue)
        }
      }
      const values = snapshot(all, preview)
      if (!values || Object.keys(values).length !== Object.keys(clean(preview)).length)
        return warn('请检查筛选值，清除空白或无效选项')
      if (cleared && (!hasConditions || plan)) return warn('请保留至少一个有效条件')
      const invalid = validate(all, values)
      if (invalid) return warn(invalid)
      if (reversedRange(all, values)) return warn('起始值不能大于结束值')
      if (plan && !updating && items.some((item) => item.name === plan))
        return warn('方案名称已存在，请更换名称')
      if (plan && !updating && items.length >= maxFilters)
        return warn('最多保存 10 个方案，请清空名称或删除旧方案')
      apply(values, plan)
      close()
      return
    }
    const state = status.data
    if (!state?.enabled || status.isError) return
    if (!text.trim()) return warn('请描述想查找的记录')
    if (follow && !context) return warn('当前条件无法用于追问，请调整筛选或选择重新查询')
    if (resume) {
      turn(0)
      edit(previous.values)
      return
    }
    void run(async () => {
      try {
        const controller = new AbortController()
        pending.current = controller
        const result = await call<Row>(
          endpoint + 'parse',
          'post',
          {
            resource: resource.path,
            text: text.trim(),
            version: state.version,
            remote: state.remote,
            ...(sending ? { current: context.current } : {}),
          },
          undefined,
          controller.signal,
        )
        if (controller.signal.aborted) return
        const values = previewConditions(fields, result, context)
        if (!values || validate(all, values)) return warn('返回条件与列表不匹配，请修改描述或手动筛选')
        turn(0)
        edit(values)
      } catch (e) {
        if (pending.current?.signal.aborted) return
        warn(filterError(e))
      }
    })
  }

  const pages = last > 0 && (
    <div className="pref-pages">
      <button type="button" disabled={!current} onClick={() => turn(current - 1)}>
        上一页
      </button>
      <span>
        {current + 1} / {last + 1}
      </span>
      <button type="button" disabled={current === last} onClick={() => turn(current + 1)}>
        下一页
      </button>
    </div>
  )
  return (
    <Panel
      title={manual ? '组合筛选' : preview ? '预览筛选条件' : 'AI 筛选'}
      close={close}
      busy={busy}
      dirty={!!(text.trim() || name !== (editingName ?? '') || (manual && manual !== preview))}
      action={
        preview
          ? plan
            ? updating
              ? '更新并查询'
              : '保存并查询'
            : cleared && hasConditions
              ? '确认清空筛选'
              : '确认查询'
          : resume
            ? '返回预览'
            : '生成条件'
      }
      back={
        !manual && preview
          ? () => {
              remember({ text: text.trim(), follow, values: preview })
              turn(0)
              edit(undefined)
              warn('')
            }
          : undefined
      }
      save={preview || (status.data?.enabled && !status.isError) ? submit : undefined}
    >
      {!preview ? (
        <div className="ai-filter">
          {(hasConditions || undo) && (
            <div className="pref-bar">
              {hasConditions && (
                <div className="ai-modes" role="group" aria-label="查询方式">
                  {['继续筛选', '重新查询'].map((label, i) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={follow === (i === 0)}
                      disabled={busy}
                      onClick={() => {
                        setFollow(i === 0)
                        warn('')
                        turn(0)
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {undo && (
                <button type="button" disabled={busy || !!text || !!previous} onClick={undo}>
                  撤销上次修改
                </button>
              )}
            </div>
          )}
          {hasConditions && follow && (
            <div>
              <div className="pref-bar">
                <span>已生效条件</span>
                {pages}
              </div>
              {currentFields.length > 1 && <p className="pref-note">字段之间为「且」</p>}
              {currentFields.slice(start, start + limit).map((f) => (
                <div className="ai-current" key={f.key}>
                  <span>{f.label}</span>
                  <Value field={f} value={before[f.key]} />
                  <small>{context && Object.hasOwn(context.current, f.key) ? '发送' : '仅本地'}</small>
                </div>
              ))}
            </div>
          )}
          {hasConditions && !follow && <p className="pref-note">不发送当前条件，确认查询后将替换原筛选</p>}
          <div className="pref-bar">
            <label htmlFor="ai-query">
              {follow ? '想怎样调整条件？' : '想查哪些' + resource.title.replace(/管理$/, '') + '？'}
            </label>
            <span>{text.length} / 300</span>
          </div>
          <textarea
            id="ai-query"
            className="native"
            value={text}
            maxLength={300}
            disabled={busy}
            onChange={(event) => {
              describe(event.target.value)
              warn('')
            }}
            placeholder={
              follow
                ? example
                  ? '例如，不限' + example.label + '，其他条件不变'
                  : '描述需要追加的筛选条件'
                : '直接描述筛选条件，可使用本月、上周等时间范围'
            }
          />
          <p className="pref-note">可筛选字段　{source.map((f) => f.label).join('、')}</p>
          {status.isPending ? (
            <p role="status">正在检查模型服务…</p>
          ) : status.isError || !status.data?.enabled ? (
            <div className="pref-bar">
              <span role="alert">
                {status.isError
                  ? filterError(status.error, true)
                  : status.data?.reason || '模型暂不可用，可关闭后手动筛选'}
              </span>
              <Button disabled={status.isFetching} onClick={() => void status.refetch()}>
                重新检查
              </Button>
            </div>
          ) : (
            <p className="pref-note">
              {resume ? (
                '描述未改变，返回预览不会再次调用模型'
              ) : (
                <>
                  点击生成后，将描述、可筛选字段{sending ? '和标记为「发送」的条件' : ''}发送至
                  {status.data.remote ? '远程模型，可能计费' : '本机模型'}
                  。不发送列表数据，请勿输入敏感信息
                </>
              )}
            </p>
          )}
        </div>
      ) : (
        <div className="ai-filter">
          <div className="pref-bar">
            <span>
              {manual ? '可用条件' : '对比当前筛选'} · 共 {matched.length} 项
            </span>
            {!!available.length && (
              <div className="ai-add">
                <Pick
                  label="补充条件"
                  value={undefined}
                  items={available.map((f) => ({ value: f.key, label: f.label }))}
                  onChange={(key) => {
                    if (!available.some((f) => f.key === key)) return
                    const index = ordered
                      .filter((f) => f.key === key || matched.includes(f))
                      .findIndex((f) => f.key === key)
                    turn(Math.floor(index / limit))
                    edit({ ...preview, [key]: '' })
                    warn('')
                  }}
                />
              </div>
            )}
            {pages}
          </div>
          <p className="pref-note">不同字段同时满足（且），同一字段任选其一（或）</p>
          <div className="ai-changes">
            {matched.slice(start, start + limit).map((f) => {
              const type = changeType(before[f.key], preview[f.key])
              return (
                <div key={f.key}>
                  <div className="ai-delta" data-change={type}>
                    <strong>{type || '未设置'}</strong>
                    {(type === '修改' || type === '移除') && (
                      <>
                        原值 <Value field={f} value={before[f.key]} />
                      </>
                    )}
                  </div>
                  <FilterCondition
                    field={f}
                    row={preview}
                    set={(row) => {
                      edit(row)
                      warn('')
                    }}
                  />
                </div>
              )
            })}
          </div>
          {cleared && hasConditions && (
            <div className="pref-error" role="alert">
              确认后将清空当前条件，查询全部有权查看的记录
            </div>
          )}
          <label className="pref-name">
            保存为常用筛选
            <input
              aria-label="方案名称"
              placeholder="选填方案名称，留空仅查询"
              value={name}
              maxLength={24}
              onChange={(event) => {
                rename(event.target.value)
                warn('')
              }}
            />
          </label>
          <p className="pref-note">
            {editingName
              ? '保留原名更新方案，修改名称另存，留空仅查询'
              : '仅保存具体条件值，日期不会随时间变化'}
          </p>
        </div>
      )}
      {error && (
        <div className="pref-error" role="alert">
          {error}
        </div>
      )}
    </Panel>
  )
}

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, BusinessError, call } from '@opsli/api'
import { filters, validate, type Resource, type Row } from '@opsli/shared'
import { maxFilters, restore, reversedRange, snapshot, type SavedFilter } from './list-preferences'
import { Fields, useTask, useUI, useWide } from './ui'

type Status = { enabled: boolean; remote: boolean; version: number }
const endpoint = api + 'ai/filter/'

export function AiFilter({
  resource,
  items,
  apply,
  close,
}: {
  resource: Resource
  items: SavedFilter[]
  apply: (values: Row, name: string) => void
  close: () => void
}) {
  const { Panel, Button } = useUI()
  const { busy, run } = useTask()
  const [text, describe] = useState('')
  const [name, rename] = useState('')
  const [preview, edit] = useState<Row>()
  const [previous, remember] = useState<{ text: string; values: Row }>()
  const [error, warn] = useState('')
  const [page, turn] = useState(0)
  const limit = useWide() ? 4 : 3
  const status = useQuery({
    queryKey: ['ai-filter-status', resource.path],
    queryFn: ({ signal }) =>
      call<Status>(endpoint + 'capabilities', 'get', { resource: resource.path }, undefined, signal),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
  const source = resource.fields.filter((f) => resource.aiFilter?.includes(f.key))
  const fields = filters(source)
  const matched = fields
    .filter((f) => preview && Object.hasOwn(preview, f.key))
    .sort((a, b) => Number(a.filter === 'RANGE') - Number(b.filter === 'RANGE'))
    .map((f, index, group) => ({
      ...f,
      span: index === 0 && group.length % 2 === 1 ? 2 : f.span,
      label: f.label + (f.filter === 'LIKE' ? '（包含）' : f.filter === 'EQ' ? '（等于）' : ''),
    }))
  const last = Math.max(0, Math.ceil(matched.length / limit) - 1)
  const current = Math.min(page, last)
  const start = current * limit
  const plan = name.trim()
  const submit = () => {
    warn('')
    if (preview) {
      const values = snapshot(fields, preview)
      if (!values || !Object.keys(values).length) return warn('请保留至少一个有效条件')
      const invalid = validate(fields, values)
      if (invalid) return warn(invalid)
      if (reversedRange(fields, values)) return warn('起始值不能大于结束值')
      if (plan && items.some((item) => item.name === plan)) return warn('方案名称已存在，请更换名称')
      if (plan && items.length >= maxFilters) return warn('最多保存 10 个方案，请清空名称或删除旧方案')
      apply(values, plan)
      close()
      return
    }
    const state = status.data
    if (!state?.enabled || status.isError) return
    if (!text.trim()) return warn('请描述想查找的记录')
    if (previous?.text === text.trim()) {
      edit(previous.values)
      return
    }
    void run(async () => {
      try {
        const result = await call<Row>(endpoint + 'parse', 'post', {
          resource: resource.path,
          text: text.trim(),
          version: state.version,
          remote: state.remote,
        })
        const values = result && restore(fields, result)
        if (!values || validate(fields, values)) return warn('返回条件与列表不匹配，请修改描述或手动筛选')
        turn(0)
        edit(values)
      } catch (e) {
        warn(
          e instanceof BusinessError
            ? e.code === 10107
              ? '模型配置已变更，请重新打开 AI 筛选'
              : e.message
            : '转换失败，请稍后重试或手动筛选',
        )
      }
    })
  }

  return (
    <Panel
      title={preview ? '预览筛选条件' : 'AI 筛选'}
      close={close}
      busy={busy}
      dirty={!!(text.trim() || plan)}
      action={
        preview
          ? plan
            ? '保存并查询'
            : '确认查询'
          : previous?.text === text.trim()
            ? '返回预览'
            : '生成条件'
      }
      back={
        preview
          ? () => {
              remember({ text: text.trim(), values: preview })
              edit(undefined)
              warn('')
            }
          : undefined
      }
      save={preview || (status.data?.enabled && !status.isError) ? submit : undefined}
    >
      {!preview ? (
        <div className="ai-filter">
          <div className="pref-bar">
            <label htmlFor="ai-query">想查哪些{resource.title.replace(/管理$/, '')}？</label>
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
            placeholder="直接描述筛选条件，可使用本月、上周等时间范围"
          />
          <p className="pref-note">可筛选字段　{source.map((f) => f.label).join('、')}</p>
          {status.isPending ? (
            <p role="status">正在检查模型服务…</p>
          ) : status.isError || !status.data.enabled ? (
            <div className="pref-bar">
              <span role="alert">模型暂不可用，可关闭后手动筛选</span>
              <Button onClick={() => void status.refetch()}>重新检查</Button>
            </div>
          ) : (
            <p className="pref-note">
              {previous?.text === text.trim() ? (
                '描述未改变，返回预览不会再次调用模型'
              ) : (
                <>
                  点击生成后，将描述和可筛选字段发送至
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
            <span>共 {matched.length} 项，确认后替换当前筛选</span>
            {last > 0 && (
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
            )}
          </div>
          <Fields
            fields={matched.slice(start, start + limit)}
            row={preview}
            set={(row) => {
              edit(row)
              warn('')
            }}
          />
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
          <p className="pref-note">可修改或清空条件。保存的是当前值，日期不会随时间变化</p>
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

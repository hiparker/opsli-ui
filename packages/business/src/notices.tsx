import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { call, sys } from '@opsli/api'
import { cache, notify, allowed, useSession } from '@opsli/core'
import { useNavigate } from 'react-router-dom'
import { useActive } from './view'
import { RefreshCw } from 'lucide-react'
import { useTask, useUI } from './ui'
import { Pages } from './list-panels'
import './notices.css'

const endpoint = sys + 'notice/'
const scopes = { user: '指定用户', role: '指定角色', org: '指定部门', all: '当前租户全员' }
const states = { draft: '草稿', published: '已发布', withdrawn: '已撤回', template: '消息模板' }
type Scope = keyof typeof scopes
type Audience = { type: Scope; ids: string[] }
type Document = {
  id?: string
  version: number
  state: keyof typeof states
  title: string
  content: string
  audience: Audience
  updatedAt?: string
}
type Sent = { document: Document; sentAt: string; sender: string | null; recipients: number; read: number }
type Listing = Document & { delivery?: Sent }
type Page<T> = { rows: T[]; total: number }
type Option = { id: string; name: string }
type Stats = Page<Option & { readAt?: string }> & { read: number }
type Close = { close: () => void }
function usePage(total: number | undefined, size: number) {
  const [page, turn] = useState(0)
  const count = Math.ceil((total || 0) / size)
  useEffect(() => {
    if (total !== undefined && page >= count && page > 0) turn(Math.max(0, count - 1))
  }, [total, count, page])
  return { page, turn, pager: <Pages page={page} count={count} change={turn} /> }
}
function Feedback({
  loading,
  error,
  retry,
  empty,
}: {
  loading: boolean
  error: boolean
  retry: () => unknown
  empty: boolean
}) {
  if (error)
    return (
      <div role="alert">
        加载失败 <button onClick={retry}>重新加载</button>
      </div>
    )
  if (loading || empty) return <p className="nc-empty">{loading ? '正在加载…' : '暂无记录'}</p>
  return null
}
function Targets({ value, change }: { value: Audience; change: (next: Audience) => void }) {
  const { type, ids } = value
  const [q, search] = useState('')
  const [page, turn] = useState(0)
  const [selected, show] = useState(false)
  const options = useQuery({
    queryKey: ['notice', 'options', type, q, page, selected ? ids : null],
    queryFn: () =>
      call<Page<Option>>(endpoint + 'options', 'get', {
        type,
        page: selected ? 1 : page + 1,
        q: selected ? '' : q,
        ids: selected ? ids.slice(page * 6, page * 6 + 6) : undefined,
      }),
    enabled: type !== 'all' && (!selected || ids.length > 0),
    staleTime: 0,
  })
  const count = Math.ceil((selected ? ids.length : options.data?.total || 0) / 6)
  useEffect(() => {
    if (selected && page >= count && page > 0) turn(Math.max(0, count - 1))
  }, [selected, page, count])
  const rows = selected
    ? ids
        .slice(page * 6, page * 6 + 6)
        .map((id) => options.data?.rows.find((x) => x.id === id) || { id, name: '已失效 · ' + id })
    : options.data?.rows
  return (
    <div className="nc-targets">
      <div className="nc-row">
        {(Object.keys(scopes) as Scope[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={type === k}
            onClick={() => {
              if (k !== type) {
                change({ type: k, ids: [] })
                search('')
                turn(0)
                show(false)
              }
            }}
          >
            {scopes[k]}
          </button>
        ))}
      </div>
      {type === 'all' ? (
        <p>发布时将发送给当前租户的全部启用账号</p>
      ) : (
        <>
          <div className="nc-row">
            <input
              aria-label="搜索接收对象"
              placeholder={
                type === 'user' ? '搜索姓名或账号' : type === 'org' ? '搜索部门名称' : '搜索角色名称'
              }
              value={q}
              disabled={selected}
              onChange={(e) => {
                search(e.target.value)
                turn(0)
              }}
            />
            <button
              type="button"
              aria-pressed={selected}
              onClick={() => {
                show(!selected)
                turn(0)
              }}
            >
              已选 {ids.length} 项
            </button>
          </div>
          <Feedback
            loading={options.isLoading}
            error={options.isError}
            retry={options.refetch}
            empty={!rows?.length}
          />
          {!options.isLoading && !options.isError && (
            <div className="nc-choices">
              {rows?.map((item) => (
                <label key={item.id}>
                  <input
                    type="checkbox"
                    checked={ids.includes(item.id)}
                    disabled={!ids.includes(item.id) && ids.length >= 100}
                    onChange={(e) =>
                      change({
                        type,
                        ids: e.target.checked ? [...ids, item.id] : ids.filter((id) => id !== item.id),
                      })
                    }
                  />
                  <span title={item.name}>{item.name}</span>
                </label>
              ))}
            </div>
          )}
          <Pages page={page} change={turn} count={count} />
          <small>
            {type === 'org'
              ? '仅发送给部门直属成员，多个部门自动去重'
              : type === 'role'
                ? '按角色成员发送，重复用户只收一条'
                : '仅显示当前租户的启用账号'}
          </small>
        </>
      )}
    </div>
  )
}
function Editor({ doc, close, saved }: { doc: Document; saved: () => void } & Close) {
  const { Panel } = useUI()
  const [value, update] = useState(doc)
  const [targets, step] = useState(false)
  const task = useTask()
  const template = doc.state === 'template'
  const save = () =>
    void task.run(async () => {
      if (!value.title.trim() || !value.content.trim()) throw Error('请填写标题和正文')
      if (!template && !targets) {
        step(true)
        return
      }
      if (!template && value.audience.type !== 'all' && !value.audience.ids.length)
        throw Error('请选择接收对象')
      await call(endpoint + 'save', 'post', value)
      notify(template ? '模板已保存' : '草稿已保存，可核对后发布')
      saved()
    })
  return (
    <Panel
      size="normal"
      drawer={template ? 'standard' : undefined}
      title={targets ? '选择接收对象' : (doc.id ? '编辑' : '新建') + (template ? '模板' : '公告')}
      dirty={JSON.stringify(doc) !== JSON.stringify(value) || (!doc.id && !!doc.title)}
      busy={task.busy}
      close={close}
      save={save}
      back={targets ? () => step(false) : undefined}
      action={template ? '保存模板' : targets ? '保存草稿' : '下一步'}
    >
      <div className="nc">
        {targets ? (
          <Targets value={value.audience} change={(audience) => update({ ...value, audience })} />
        ) : (
          <>
            <label>
              标题
              <input
                aria-label="标题"
                maxLength={120}
                value={value.title}
                placeholder="输入标题"
                onChange={(e) => update({ ...value, title: e.target.value })}
              />
            </label>
            <label>
              正文
              <textarea
                aria-label="正文"
                maxLength={500}
                rows={6}
                value={value.content}
                placeholder="输入正文"
                onChange={(e) => update({ ...value, content: e.target.value })}
              />
            </label>
            <div className="nc-row">
              <small>
                {template ? '变量示例 {{name}}、{{date}}，使用英文字母开头' : '保存草稿后可预览并发布'}
              </small>
              <small>{value.content.length} / 500</small>
            </div>
          </>
        )}
      </div>
    </Panel>
  )
}
function ApplyTemplate({ doc, apply, close }: { doc: Document; apply: (value: Document) => void } & Close) {
  const { Panel } = useUI()
  const [variables, set] = useState<Record<string, string>>({})
  const slots = Array.from(
    new Set(
      Array.from(
        (doc.title + '\n' + doc.content).matchAll(/\{\{([a-zA-Z][a-zA-Z0-9_]{0,31})}}/g),
        (m) => m[1],
      ),
    ),
  )
  const { page, pager } = usePage(slots.length, 4)
  const task = useTask()
  const save = () =>
    void task.run(async () => {
      const missing = slots.find((k) => !variables[k]?.trim())
      if (missing) throw Error('请填写变量 ' + missing)
      const body = await call<{ title: string; content: string }>(endpoint + 'resolve', 'post', {
        templateId: doc.id,
        templateVersion: doc.version,
        variables,
      })
      apply({ ...body, state: 'draft', version: 0, audience: { type: 'user', ids: [] } })
    })
  return (
    <Panel
      title="使用模板"
      action="生成公告"
      dirty={!!Object.keys(variables).length}
      busy={task.busy}
      save={save}
      close={close}
    >
      <div className="nc">
        <strong>{doc.title}</strong>
        <p className="nc-summary">{doc.content}</p>
        {slots.slice(page * 4, page * 4 + 4).map((k) => (
          <label key={k}>
            {k}
            <input
              maxLength={500}
              value={variables[k] || ''}
              onChange={(e) => set({ ...variables, [k]: e.target.value })}
            />
          </label>
        ))}
        {pager}
      </div>
    </Panel>
  )
}
function Report({ doc, close }: { doc: Document } & Close) {
  const { Panel } = useUI()
  const [filter, set] = useState('all')
  const [page, turn] = useState(0)
  const stats = useQuery({
    queryKey: ['notice', 'stats', doc.id, filter, page],
    queryFn: () => call<Stats>(endpoint + 'stats', 'get', { id: doc.id, filter, page: page + 1 }),
    staleTime: 0,
  })
  const { total = 0, read = 0, rows = [] } = stats.data || {}
  const counts = { all: total, read, unread: total - read }
  const pages = Math.ceil(counts[filter as keyof typeof counts] / 6)
  useEffect(() => {
    if (stats.data && page > 0 && page >= pages) turn(Math.max(0, pages - 1))
  }, [stats.data, page, pages])
  return (
    <Panel title="阅读统计" close={close}>
      <div className="nc">
        <strong>{doc.title}</strong>
        <div className="nc-row">
          {Object.entries({ all: '全部', read: '已读', unread: '未读' }).map(([k, label]) => (
            <button
              key={k}
              aria-pressed={filter === k}
              onClick={() => {
                set(k)
                turn(0)
              }}
            >
              {label} {counts[k as keyof typeof counts]}
            </button>
          ))}
          <button aria-label="刷新统计" onClick={() => void stats.refetch()}>
            <RefreshCw size={15} />
          </button>
        </div>
        <Feedback
          loading={stats.isLoading}
          error={stats.isError}
          retry={stats.refetch}
          empty={!rows.length}
        />
        {rows.map((r) => (
          <div key={r.id} className="nc-reader">
            <span>{r.name || r.id}</span>
            <small>{r.readAt || '未读'}</small>
          </div>
        ))}
        <Pages page={page} change={turn} count={pages} />
      </div>
    </Panel>
  )
}
function Publication({ doc, close, published }: { doc: Document; published: () => void } & Close) {
  const { Panel } = useUI()
  const task = useTask()
  const keys = { id: doc.id, version: doc.version }
  const preview = useQuery({
    queryKey: ['notice', 'preview', keys],
    queryFn: async () => {
      const scope = doc.audience
      const result = await call<{ fingerprint: string; recipients: number }>(
        endpoint + 'preview',
        'get',
        keys,
      )
      const names =
        scope.type === 'all'
          ? []
          : (
              await call<Page<Option>>(endpoint + 'options', 'get', {
                type: scope.type,
                page: 1,
                ids: scope.ids,
              })
            ).rows
      if (names.length !== scope.ids.length) throw Error('接收对象已变更，请重新核对')
      return { ...result, names }
    },
    staleTime: 0,
    gcTime: 0,
  })
  const { data } = preview
  const { page, pager } = usePage(data?.names.length, 6)
  function publish() {
    if (!data || preview.isFetching || preview.isError) return
    void task.run(async () => {
      await call(endpoint + 'publish', 'params', { ...keys, fingerprint: data.fingerprint })
      notify('已发送给 ' + data.recipients + ' 人')
      published()
    })
  }
  return (
    <Panel
      title="确认发布"
      close={close}
      busy={task.busy}
      save={data && !preview.isError && !preview.isFetching ? publish : undefined}
      action="确认发布"
    >
      <div className="nc">
        <strong>{doc.title}</strong>
        <p className="nc-body">{doc.content}</p>
        {preview.isError ? (
          <div role="alert">
            {preview.error.message} <button onClick={() => void preview.refetch()}>重新加载</button>
          </div>
        ) : !data || preview.isFetching ? (
          <p role="status">正在核对接收对象…</p>
        ) : (
          <>
            <strong>
              {scopes[doc.audience.type]}，共 {data.recipients} 人
            </strong>
            {doc.audience.type === 'all' && <small>所有启用账号都会收到这条公告</small>}
            {data.names.length > 0 && (
              <div className="nc-names">
                {data.names.slice(page * 6, page * 6 + 6).map((x) => (
                  <span key={x.id}>{x.name}</span>
                ))}
              </div>
            )}
            {pager}
          </>
        )}
      </div>
    </Panel>
  )
}
type NoticeProps =
  { mode: 'notice' | 'template' | 'sent'; close?: never } | { mode?: never; close: () => void }
const pageNames = { notice: '通知公告', template: '消息模板', sent: '发送记录' }

export function Notices(props: NoticeProps) {
  const permitted = useSession((s) => allowed(s.user, 'system_notice_manage'))
  if (!permitted) return <div role="alert">暂无通知公告管理权限</div>
  return <NoticeList {...props} />
}

function NoticeList({ mode, close }: NoticeProps) {
  const { Panel, Button, confirm } = useUI()
  const navigate = useNavigate()
  const active = useActive()
  const [state, tab] = useState<string>(mode || 'notice')
  const [page, turn] = useState(0)
  const [q, search] = useState('')
  const [view, open] = useState<{
    kind: 'edit' | 'stats' | 'apply' | 'detail' | 'publish'
    doc: Listing
  }>()
  const task = useTask()
  const template = state === 'template'
  const sent = mode === 'sent'
  const tabs = !mode
    ? { notice: '全部公告', ...states }
    : sent
      ? { sent: '全部记录', published: '已发布', withdrawn: '已撤回' }
      : mode === 'template'
        ? {}
        : { notice: '全部公告', draft: '草稿', published: '已发布', withdrawn: '已撤回' }
  const list = useQuery<Page<Listing>>({
    queryKey: ['notice', 'list', sent ? 'records' : 'list', state, q, page],
    enabled: active,
    queryFn: async () => {
      const params = { state, page: page + 1, q }
      if (!sent) return call<Page<Document>>(endpoint + 'list', 'get', params)
      const records = await call<Page<Sent>>(endpoint + 'records', 'get', params)
      return {
        total: records.total,
        rows: records.rows.map((delivery) => ({ ...delivery.document, delivery })),
      }
    },
    staleTime: 0,
  })
  const count = Math.ceil((list.data?.total || 0) / 5)
  useEffect(() => {
    if (list.data && page > 0 && page >= count) turn(Math.max(0, count - 1))
  }, [list.data, page, count])
  const switchTo = (next: string) => {
    tab(next)
    turn(0)
    search('')
  }
  const reload = () => cache.invalidateQueries({ queryKey: ['notice', 'list'] })
  const back = () => open(undefined)
  const edit = (doc: Document) => open({ kind: 'edit', doc })
  const action = (op: 'delete' | 'withdraw', doc: Document) =>
    void task.run(async () => {
      const keys = { id: doc.id, version: doc.version }
      if (
        !(await confirm(
          op === 'delete'
            ? '确认删除「' + doc.title + '」？删除后无法恢复'
            : '确认撤回「' + doc.title + '」？收件箱将不再显示，保留阅读统计',
        ))
      )
        return
      await call(endpoint + op, 'params', keys)
      notify(op === 'delete' ? '已删除' : '公告已撤回')
      await reload()
    })
  function dialog() {
    if (view?.kind === 'publish')
      return (
        <Publication
          doc={view.doc}
          close={back}
          published={() => {
            back()
            void reload()
          }}
        />
      )
    if (view?.kind === 'edit')
      return (
        <Editor
          doc={view.doc}
          close={back}
          saved={() => {
            back()
            if (mode === 'template' && view.doc.state === 'draft') navigate('/messages/notices')
            else if (!view.doc.id) switchTo(view.doc.state === 'template' ? 'template' : 'notice')
            void reload()
          }}
        />
      )
    if (view?.kind === 'apply') return <ApplyTemplate doc={view.doc} close={back} apply={edit} />
    if (view?.kind === 'stats') return <Report doc={view.doc} close={back} />
    if (view?.kind === 'detail')
      return (
        <Panel key="detail" title={template ? '模板详情' : '公告详情'} close={back}>
          <div className="nc">
            <strong>{view.doc.title}</strong>
            <small>
              {states[view.doc.state]} · {view.doc.delivery?.sentAt || view.doc.updatedAt}
            </small>
            {view.doc.delivery && (
              <small>
                发送人 {view.doc.delivery.sender || '未记录'} · 已读 {view.doc.delivery.read} /{' '}
                {view.doc.delivery.recipients}
              </small>
            )}
            <p className="nc-body">{view.doc.content}</p>
            {!template && <small>{scopes[view.doc.audience.type]}</small>}
          </div>
        </Panel>
      )
  }
  const overlay = dialog()
  if (!mode && overlay) return overlay
  const content = (
    <div className="nc">
      <div className="message-toolbar">
        {Object.keys(tabs).length > 0 && (
          <div className="nc-row">
            {Object.entries(tabs).map(([k, label]) => (
              <button key={k} aria-pressed={state === k} onClick={() => switchTo(k)}>
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="nc-row message-search">
          <input
            aria-label="搜索标题"
            placeholder="搜索标题"
            value={q}
            onChange={(e) => {
              search(e.target.value)
              turn(0)
            }}
          />
          <button aria-label="刷新列表" onClick={() => void reload()}>
            <RefreshCw size={15} />
          </button>
          {!sent && (
            <Button
              primary
              disabled={task.busy}
              onClick={() =>
                edit({
                  title: '',
                  content: '',
                  state: template ? 'template' : 'draft',
                  version: 0,
                  audience: { type: 'user', ids: [] },
                })
              }
            >
              {template ? '新建模板' : '新建公告'}
            </Button>
          )}
        </div>
      </div>
      <Feedback
        loading={list.isLoading}
        error={list.isError}
        retry={list.refetch}
        empty={!list.data?.rows.length}
      />
      {list.data?.rows.map((doc) => (
        <article key={doc.id} className={doc.delivery ? 'message-record' : undefined}>
          <div className="message-copy">
            <button className="nc-title" onClick={() => open({ kind: 'detail', doc })}>
              {doc.title}
            </button>
            <p className="nc-summary">{doc.content}</p>
          </div>
          {doc.delivery && (
            <div className="message-delivery">
              <span>发送人 {doc.delivery.sender || '未记录'}</span>
              <span>
                已读 {doc.delivery.read} / {doc.delivery.recipients}
              </span>
            </div>
          )}
          <div className="nc-meta">
            <small>
              <span data-state={doc.state}>{states[doc.state]}</span> ·{' '}
              {!template && scopes[doc.audience.type] + ' · '}
              {doc.delivery?.sentAt || doc.updatedAt}
            </small>
            <div>
              {template || doc.state === 'draft' ? (
                <>
                  {template ? (
                    <Button link onClick={() => open({ kind: 'apply', doc })}>
                      使用模板
                    </Button>
                  ) : (
                    <Button link disabled={task.busy} onClick={() => open({ kind: 'publish', doc })}>
                      发布
                    </Button>
                  )}
                  <Button link onClick={() => edit(doc)}>
                    编辑
                  </Button>
                  <Button link danger disabled={task.busy} onClick={() => action('delete', doc)}>
                    删除
                  </Button>
                </>
              ) : (
                <>
                  <Button link onClick={() => open({ kind: 'stats', doc })}>
                    阅读统计
                  </Button>
                  {doc.state === 'published' && (
                    <Button link danger disabled={task.busy} onClick={() => action('withdraw', doc)}>
                      撤回
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>
        </article>
      ))}
      <Pages page={page} count={count} change={turn} />
    </div>
  )
  if (!mode)
    return (
      <Panel key="notices" title="通知公告管理" drawer="standard" close={close} busy={task.busy}>
        {content}
      </Panel>
    )
  return (
    <section className="board message-page">
      <div className="heading">
        <h1>{pageNames[mode]}</h1>
        <span>共 {list.data?.total ?? 0} 条</span>
      </div>
      {content}
      {overlay}
    </section>
  )
}

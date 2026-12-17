import { useInboxStream } from './inbox-stream'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Bell,
  Megaphone,
  CheckCheck,
  Check,
  Trash2,
  RefreshCw,
  ShieldCheck,
  FileSpreadsheet,
  ListChecks,
} from 'lucide-react'
import { call, sys } from '@opsli/api'
import { useActive } from './view'
import { Notices } from './notices'
import { cache, notify, allowed, useSession } from '@opsli/core'
import { useUI, useTask, useWide } from './ui'
import { Pages } from './list-panels'

const endpoint = sys + 'inbox/'
type Message = {
  id: string
  category: string
  title: string
  content: string
  createdAt: string
  read: boolean
}
type InboxPage = { rows: Message[]; total: number }
export function refreshInbox() {
  return cache.invalidateQueries({ queryKey: ['inbox'] })
}

export function InboxBell({ open }: { open: () => void }) {
  useInboxStream(refreshInbox)
  const count = useQuery({
    queryKey: ['inbox', 'unread'],
    queryFn: () => call<number>(endpoint + 'unread'),
    refetchInterval: 60000,
    refetchOnWindowFocus: true,
  })
  const n = count.data || 0
  return (
    <button
      className="inbox-bell"
      title="消息中心"
      aria-label={'消息中心' + (n ? '，' + n + ' 条未读' : '')}
      onClick={open}
    >
      <Bell />
      {n > 0 && <b>{n > 99 ? '99+' : n}</b>}
    </button>
  )
}

export function Inbox({ close }: { close?: () => void }) {
  const active = useActive()
  const { Panel, confirm } = useUI()
  const canManage = useSession((s) => allowed(s.user, 'system_notice_manage'))
  const [manage, show] = useState(false)
  const [unread, filter] = useState(false)
  const [page, turn] = useState(0)
  const size = useWide() ? 5 : 3
  const task = useTask()
  const query = useQuery({
    enabled: active,
    queryKey: ['inbox', 'page', unread, page, size],
    queryFn: () => call<InboxPage>(endpoint + 'page', 'get', { page: page + 1, unread, size }),
    staleTime: 0,
    refetchInterval: 60000,
  })
  const rows = query.data?.rows || []
  const pages = Math.ceil((query.data?.total || 0) / size)
  useEffect(() => {
    if (query.isSuccess && page >= pages && page) turn(Math.max(0, pages - 1))
  }, [page, pages, query.isSuccess])
  const busy = task.busy || query.isFetching
  function change(action: 'read' | 'read-all' | 'delete', id: string) {
    void task.run(async () => {
      if (action === 'delete' && !(await confirm('删除这条站内消息？删除后无法恢复'))) return
      const count = await call<number>(
        endpoint + action,
        'params',
        action === 'read-all' ? { through: id } : { id },
      )
      await refreshInbox()
      notify(
        !count
          ? '消息状态已更新'
          : action === 'delete'
            ? '已删除消息'
            : '已标记 ' + count + ' 条消息为已读',
      )
    })
  }
  if (close && manage && canManage) return <Notices close={() => show(false)} />
  const content = (
    <>
      <div className="inbox-bar">
        {[false, true].map((value) => (
          <button
            key={String(value)}
            aria-pressed={unread === value}
            onClick={() => {
              filter(value)
              turn(0)
            }}
          >
            {value ? '未读' : '全部'}
          </button>
        ))}
        <button title="刷新消息" aria-label="刷新消息" disabled={busy} onClick={() => void refreshInbox()}>
          <RefreshCw size={15} />
        </button>
        <button
          disabled={busy || !rows.length || page > 0}
          title={page ? '请回到第一页操作' : undefined}
          onClick={() => change('read-all', rows[0].id)}
        >
          <CheckCheck size={15} />
          全部已读
        </button>
        {close && canManage && <button onClick={() => show(true)}>通知公告管理</button>}
      </div>
      {query.isError ? (
        <div role="alert" className="pref-empty">
          消息加载失败 <button onClick={() => void refreshInbox()}>重新加载</button>
        </div>
      ) : query.isPending ? (
        <div role="status" className="pref-empty">
          正在加载消息…
        </div>
      ) : !rows.length ? (
        <div className="pref-empty">{unread ? '暂无未读消息' : '暂无消息'}</div>
      ) : (
        <div className="inbox-list">
          {rows.map((item) => {
            const Icon =
              item.category === 'notice'
                ? Megaphone
                : item.category === 'login'
                  ? ShieldCheck
                  : item.category === 'export'
                    ? FileSpreadsheet
                    : ListChecks
            return (
              <article key={item.id} data-unread={!item.read}>
                <Icon size={18} />
                <div>
                  <strong>{item.title}</strong>
                  <p>{item.content}</p>
                  <time>{item.createdAt}</time>
                </div>
                {!item.read && (
                  <button
                    title="标记已读"
                    aria-label={'标记已读 ' + item.title}
                    disabled={busy}
                    onClick={() => change('read', item.id)}
                  >
                    <Check size={16} />
                  </button>
                )}
                <button
                  title="删除消息"
                  aria-label={'删除消息 ' + item.title}
                  disabled={busy}
                  onClick={() => change('delete', item.id)}
                >
                  <Trash2 size={15} />
                </button>
              </article>
            )
          })}
        </div>
      )}
      <Pages page={page} count={pages} change={turn} />
    </>
  )
  if (close)
    return (
      <Panel title="消息中心" size="normal" close={close} busy={task.busy}>
        {content}
      </Panel>
    )
  return (
    <section className="board message-page inbox-page">
      <div className="heading">
        <h1>我的消息</h1>
        <span>
          {unread ? '未读' : '全部'} {query.data?.total ?? 0} 条
        </span>
      </div>
      {content}
    </section>
  )
}

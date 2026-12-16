import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  Users,
  Database,
  Boxes,
  ShieldCheck,
  BookOpen,
  Globe,
  GitBranch,
  ChevronRight,
} from 'lucide-react'
import { allowed, leaves, routes, useSession } from '@opsli/core'
import { sys, call } from '@opsli/api'
import { list } from '@opsli/shared'
import { useActive } from './view'
import { State, useUI } from './ui'
import { Face } from './avatar'

export function Chart({
  labels,
  values,
  bar = false,
}: {
  labels: string[]
  values: number[]
  bar?: boolean
}) {
  const active = useActive()
  const ref = useRef<HTMLDivElement>(null)
  const [dark, setDark] = useState(() => document.body.classList.contains('dark'))
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(document.body.classList.contains('dark')))
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!active) return
    let stopped = false,
      dispose = () => {}
    import('./charts').then((ec) => {
      if (stopped || !ref.current) return
      const node = ref.current
      let chart: ReturnType<typeof ec.init> | undefined
      let frame = 0
      const draw = () => {
        if (!node.clientWidth || !node.clientHeight) return
        if (chart) {
          chart.resize()
          return
        }
        chart = ec.init(node)
        const style = getComputedStyle(node)
        const brand = style.getPropertyValue('--brand').trim() || '#165dff'
        const sub = style.getPropertyValue('--muted-ink').trim() || '#86909c'
        const line = style.getPropertyValue('--line').trim() || '#e5eaf2'
        const paper = style.getPropertyValue('--paper').trim() || '#ffffff'
        const ink = style.getPropertyValue('--ink').trim() || '#1d2129'
        chart.setOption({
          animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
          animationDuration: 420,
          tooltip: {
            trigger: 'axis',
            renderMode: 'richText',
            backgroundColor: paper,
            borderColor: line,
            borderWidth: 1,
            textStyle: { color: ink, fontSize: 12.5 },
          },
          grid: { left: 36, right: 16, top: 18, bottom: 28 },
          xAxis: {
            type: 'category',
            data: labels,
            axisTick: { show: false },
            axisLine: { lineStyle: { color: line } },
            axisLabel: { color: sub, fontSize: 12 },
          },
          yAxis: {
            type: 'value',
            minInterval: 1,
            axisLabel: { color: sub, fontSize: 12 },
            splitLine: { lineStyle: { type: 'dashed', color: line } },
          },
          series: [
            {
              type: bar ? 'bar' : 'line',
              barMaxWidth: 32,
              data: values,
              smooth: true,
              lineStyle: bar ? undefined : { width: 2.5, color: brand },
              itemStyle: {
                borderRadius: bar ? [5, 5, 0, 0] : 5,
                color: bar
                  ? new ec.graphic.LinearGradient(0, 0, 0, 1, [
                      { offset: 0, color: brand },
                      { offset: 1, color: brand + '48' },
                    ])
                  : brand,
              },
              areaStyle: bar
                ? undefined
                : {
                    color: new ec.graphic.LinearGradient(0, 0, 0, 1, [
                      { offset: 0, color: brand + '44' },
                      { offset: 1, color: brand + '02' },
                    ]),
                  },
            },
          ],
        })
      }
      const observer = new ResizeObserver(() => {
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(draw)
      })
      observer.observe(node)
      dispose = () => {
        cancelAnimationFrame(frame)
        observer.disconnect()
        chart?.dispose()
      }
    })
    return () => {
      stopped = true
      dispose()
    }
  }, [active, dark, JSON.stringify([labels, values, bar])])
  return (
    <div
      ref={ref}
      className="chart"
      role="img"
      aria-label={labels.map((l, i) => l + ' ' + values[i]).join('，')}
    />
  )
}

function MetricValue({ value }: { value: string | number }) {
  const node = useRef<HTMLElement>(null)
  useEffect(() => {
    if (typeof value !== 'number' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      if (!node.current) return
      const t = Math.min(1, Math.max(0, (now - start) / 420))
      node.current.textContent = String(Math.round((1 - (1 - t) ** 3) * value))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return (
    <strong ref={node} aria-label={String(value)}>
      {value}
    </strong>
  )
}

const metrics = [
  ['可访问页面', Boxes],
  ['操作权限', ShieldCheck],
  ['当前角色', Users],
  ['组织范围', Database],
] as const

function actionKind(text: string): { label: string; tone: 'success' | 'danger' | 'brand' | 'default' } {
  if (/删|移除|清空|停/.test(text)) return { label: '删除', tone: 'danger' }
  if (/增|建|导|登/.test(text)) return { label: '新增', tone: 'success' }
  if (/授|改|更|配|启/.test(text)) return { label: '更新', tone: 'brand' }
  return { label: '操作', tone: 'default' }
}

export function Dashboard() {
  const { menus, user } = useSession(),
    { edition, Tag } = useUI(),
    tree = routes(menus, false)
  const pages = leaves(tree).filter((t) => !t.external && !t.hidden && t.key !== 'index/index')
  const active = useActive()
  const logs = useQuery({
    queryKey: ['recent'],
    enabled: active && allowed(user, 'system_op_logs_select'),
    queryFn: () => call(sys + 'op-logs/findPage', 'get', { pageNo: 1, pageSize: 50 }),
  })
  const entries = list(logs.data),
    groups = tree
      .filter((n) => n.path !== '/')
      .map((n) => ({ name: n.label, count: leaves([n]).filter((l) => !l.external).length }))
  const numbers = [
    pages.length,
    user?.perms?.length || 0,
    user?.roles?.length || 0,
    user?.switchTenantId ? '租户' : user?.tenantId === '0' ? '系统' : '本租户',
  ]
  const notes = [
    `覆盖 ${groups.length} 个业务模块`,
    '已按当前角色自动授权',
    user?.roleNames || '当前登录身份',
    user?.switchTenantId ? '已切换至目标租户' : '默认平台数据域',
  ]
  const today = new Date().toLocaleDateString('zh-CN', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

  return (
    <section>
      <div className="board welcome-banner">
        <div className="welcome-user">
          <Face />
          <div>
            <h1>{user?.realName}，欢迎回来</h1>
            <p className="muted">
              {[user?.roleNames, today].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
        <Link className="quiet" to="/personal/center">
          个人中心 <ArrowUpRight size={14} />
        </Link>
      </div>

      <div className="metrics">
        {metrics.map(([label, Icon], i) => (
          <article className="board metric" key={label}>
            <div className="metric-top">
              <div>
                <span>{label}</span>
                <MetricValue value={numbers[i]} />
              </div>
              <i>
                <Icon size={16} />
              </i>
            </div>
            <small className="metric-note-line">{notes[i]}</small>
          </article>
        ))}
      </div>

      <div className="dash">
        <article className="board">
          <h2>页面分布</h2>
          <Chart labels={groups.map((g) => g.name)} values={groups.map((g) => g.count)} bar />
        </article>
        <article className="board">
          <h2>快捷入口</h2>
          <div className="shortcuts">
            {pages.slice(0, 6).map((p, i) => {
              const Icon = [Users, ShieldCheck, Boxes, Globe, BookOpen, Database][i]
              return (
                <Link key={p.path} to={p.path}>
                  <span className="shortcut-icon">
                    <Icon size={16} />
                  </span>
                  <span className="shortcut-text">
                    <b>{p.label}</b>
                    <small>{p.path}</small>
                  </span>
                  <ArrowUpRight size={14} className="shortcut-arrow" />
                </Link>
              )
            })}
          </div>
        </article>
        <article className="board">
          <h2>最近活动</h2>
          {entries.length ? (
            entries.slice(0, 5).map((e) => {
              const desc = String(e.description || e.operationType || '系统操作')
              const badge = actionKind(desc)
              return (
                <div className="activity-row" key={e.id}>
                  <div className="activity-main">
                    {Tag ? (
                      <Tag tone={badge.tone}>{badge.label}</Tag>
                    ) : (
                      <span className={'activity-badge ' + badge.tone}>{badge.label}</span>
                    )}
                    <span className="activity-text">
                      {desc} · {e.realName || e.username}
                    </span>
                  </div>
                  <small>{e.createTime}</small>
                </div>
              )
            })
          ) : (
            <State loading={logs.isLoading} error={logs.error} />
          )}
        </article>
        <article className="board">
          <h2>平台公告</h2>
          <p className="notice-tip">
            OPSLI 快速开发平台 · {edition === 'arco' ? 'Arco Design' : 'Ant Design'} · 切换租户前请先保存编辑内容
          </p>
          {[
            ['官方文档', 'https://wiki.opsli.bedebug.com'],
            ['项目源码', 'https://github.com/hiparker/opsli-boot'],
            ['官方网站', 'https://opsli.com'],
          ].map(([label, url]) => (
            <a key={url} className="option" target="_blank" href={url} rel="noreferrer">
              <span className="flex">
                <GitBranch size={15} />
                {label}
              </span>
              <ChevronRight size={15} />
            </a>
          ))}
        </article>
      </div>
    </section>
  )
}

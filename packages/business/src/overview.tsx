import { useContext, useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowUpRight, BookOpen, Globe, GitBranch, RefreshCw } from 'lucide-react'
import { allowed, useSession } from '@opsli/core'
import { Workbench } from './workbench'
import { Shortcuts } from './shortcuts'
import { lookup } from './resources'
import { sys, call } from '@opsli/api'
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

type Activity = {
  id: string
  description: string | null
  operationType: string | null
  operator: string | null
  createTime: string | null
}

const badges = {
  delete: ['删除', 'danger'],
  insert: ['新增', 'success'],
  update: ['更新', 'brand'],
  select: ['查询', 'default'],
} as const

function ActivityList({ path }: { path?: string }) {
  const active = useActive()
  const { Tag } = useUI()
  const epoch = useSession((s) => s.epoch)
  const logs = useQuery({
    queryKey: ['workbench', 'recent', epoch],
    enabled: active,
    queryFn: () => call<Activity[]>(sys + 'op-logs/recent'),
  })
  return (
    <article className="board bench-log">
      <div className="bench-heading">
        <h2>最近活动</h2>
        <div className="flex">
          <button
            className="bench-link"
            title="刷新最近活动"
            aria-label="刷新最近活动"
            disabled={logs.isFetching}
            onClick={() => void logs.refetch()}
          >
            <RefreshCw size={14} className={logs.isFetching ? 'spin' : ''} />
          </button>
          {path && (
            <Link className="bench-link" to={path}>
              全部日志 <ArrowUpRight size={14} />
            </Link>
          )}
        </div>
      </div>
      {logs.error || logs.isLoading ? (
        <State loading={logs.isLoading} error={logs.error} retry={() => void logs.refetch()} />
      ) : logs.data?.length ? (
        logs.data.map((e) => {
          const key = e.operationType?.toLowerCase() || ''
          const [label, tone] = Object.hasOwn(badges, key)
            ? badges[key as keyof typeof badges]
            : (['操作', 'default'] as const)
          return (
            <div className="activity-row" key={e.id}>
              <div className="activity-main">
                {Tag ? (
                  <Tag tone={tone}>{label}</Tag>
                ) : (
                  <span className={'activity-badge ' + tone}>{label}</span>
                )}
                <span className="activity-text" title={e.description || undefined}>
                  {e.description || '系统操作'}
                </span>
              </div>
              <small title={e.createTime || undefined}>
                {[e.operator, e.createTime?.slice(5, 16)].filter(Boolean).join(' · ')}
              </small>
            </div>
          )
        })
      ) : (
        <div className="bench-empty">暂无操作记录</div>
      )}
    </article>
  )
}

export function Dashboard() {
  const { user } = useSession()
  const { entries } = useContext(Workbench)!
  const pages = [...entries.values()]
  const counts = new Map<string, number>()
  for (const page of pages) {
    const group = page.group.split(' / ')[0] || '其他'
    counts.set(group, (counts.get(group) || 0) + 1)
  }
  const groups = [...counts].sort((a, b) => b[1] - a[1])
  const today = new Date().toLocaleDateString('zh-CN', { weekday: 'long', month: 'long', day: 'numeric' })
  const canRead = allowed(user, 'system_op_logs_select')
  return (
    <section className="workbench">
      <div className="board welcome-banner">
        <Link className="welcome-user" to="/personal/center" title="个人中心">
          <Face />
          <div>
            <h1>{user?.realName}，欢迎回来</h1>
            <p className="muted">{[user?.roleNames, today].filter(Boolean).join(' · ')}</p>
          </div>
        </Link>
        <dl className="bench-counts">
          <div>
            <dt>业务页面</dt>
            <dd>{pages.length}</dd>
          </div>
          <div>
            <dt>操作权限</dt>
            <dd>{user?.perms?.length || 0}</dd>
          </div>
          <div>
            <dt>当前角色</dt>
            <dd>{user?.roles?.length || 0}</dd>
          </div>
          <div>
            <dt>组织范围</dt>
            <dd>{user?.switchTenantId ? '租户' : String(user?.tenantId) === '0' ? '系统' : '本租户'}</dd>
          </div>
        </dl>
      </div>
      <div className="bench-layout">
        <Shortcuts />
        <article className={'board bench-chart' + (canRead ? '' : ' bench-wide')}>
          <div className="bench-heading">
            <h2>页面分布</h2>
            <span>共 {groups.length} 个模块</span>
          </div>
          {groups.length ? (
            <Chart labels={groups.map(([name]) => name)} values={groups.map(([, count]) => count)} bar />
          ) : (
            <p className="bench-empty">暂无可统计的业务页面</p>
          )}
        </article>
        {canRead && <ActivityList path={pages.find((p) => lookup(p.key) === 'operationLogs')?.path} />}
      </div>
      <nav className="bench-links" aria-label="平台资源">
        <a href="https://wiki.opsli.bedebug.com" target="_blank" rel="noreferrer">
          <BookOpen size={15} />
          官方文档
        </a>
        <a href="https://github.com/hiparker/opsli-boot" target="_blank" rel="noreferrer">
          <GitBranch size={15} />
          项目源码
        </a>
        <a href="https://opsli.com" target="_blank" rel="noreferrer">
          <Globe size={15} />
          官方网站
        </a>
      </nav>
    </section>
  )
}

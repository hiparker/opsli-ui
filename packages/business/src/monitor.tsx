import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Cpu, MemoryStick, Layers3, HardDrive, RefreshCw, ChevronRight } from 'lucide-react'
import { call, sys } from '@opsli/api'
import { list } from '@opsli/shared'
import { useActive, useDelay } from './view'
import { State, useUI } from './ui'
import './monitor.css'

const metrics = [
  { name: '处理器', icon: Cpu, color: '#165dff' },
  { name: '物理内存', icon: MemoryStick, color: '#009a61' },
  { name: '堆内存', icon: Layers3, color: '#6e44d8' },
]
type Sample = { time: number; values: (number | null)[] }
function percentage(v: unknown) {
  const n = Number.parseFloat(String(v))
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null
}
const clock = (time: number) => new Date(time).toLocaleTimeString('zh-CN', { hour12: false })
const display = (value: number | null) => (value === null ? '—' : Number(value.toFixed(1)) + '%')
const paint = (color: string) => ({ '--metric': color }) as CSSProperties
const toneOf = (value: number | null) =>
  value === null
    ? { label: '未知', cls: 'idle' }
    : value >= 85
      ? { label: '高负载', cls: 'danger' }
      : value >= 75
        ? { label: '偏高', cls: 'warn' }
        : { label: '正常', cls: 'ok' }

function Trend({ samples, showFree }: { samples: Sample[]; showFree: () => void }) {
  const active = useActive()
  const ref = useRef<HTMLDivElement>(null)
  const [hidden, toggle] = useState<number[]>([])
  const [dark, setDark] = useState(document.body.classList.contains('dark'))
  const [chart, set] = useState<ReturnType<typeof import('./charts').init>>()
  useEffect(() => {
    if (!active || !ref.current) return
    const node = ref.current
    let stop = false,
      dispose = () => {}
    import('./charts').then(({ init }) => {
      if (stop) return
      const instance = init(node)
      const theme = new MutationObserver(() => setDark(document.body.classList.contains('dark')))
      theme.observe(document.body, { attributes: true, attributeFilter: ['class'] })
      set(instance)
      const resize = new ResizeObserver(() => {
        if (node.clientWidth) instance.resize()
      })
      resize.observe(node)
      dispose = () => {
        theme.disconnect()
        resize.disconnect()
        instance.dispose()
      }
    })
    return () => {
      stop = true
      dispose()
    }
  }, [active])
  useEffect(() => {
    if (!chart || chart.isDisposed() || !samples.length) return
    const start = samples[0].time,
      last = samples[samples.length - 1].time
    const style = getComputedStyle(ref.current!)
    const color = style.getPropertyValue('--sub').trim()
    const line = style.getPropertyValue('--line').trim()
    const paper = style.getPropertyValue('--paper').trim() || '#ffffff'
    const ink = style.getPropertyValue('--ink').trim() || '#1d2129'
    chart.setOption({
      animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
      animationDuration: 350,
      animationDurationUpdate: 240,
      tooltip: {
        trigger: 'axis',
        renderMode: 'richText',
        backgroundColor: paper,
        borderColor: line,
        borderWidth: 1,
        textStyle: { color: ink, fontSize: 12.5 },
        valueFormatter: (n: number | number[]) => display(Array.isArray(n) ? n[1] : n),
        axisPointer: {
          label: {
            backgroundColor: paper,
            color: ink,
            borderColor: line,
            borderWidth: 1,
            formatter: ({ value }: { value: number }) => clock(value),
          },
        },
      },
      grid: { top: 14, bottom: 26, left: 44, right: 20 },
      xAxis: {
        type: 'time',
        min: start,
        max: last,
        boundaryGap: false,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: line } },
        minInterval: 1000,
        axisLabel: { formatter: clock, color, hideOverlap: true },
      },
      yAxis: {
        type: 'value',
        min: 0,
        max: 100,
        interval: 25,
        axisLabel: { formatter: '{value}%', color },
        splitLine: { lineStyle: { color: line, type: 'dashed' } },
      },
      series: metrics.map(({ name, color: c }, i) => ({
        name,
        type: 'line',
        smooth: 0.32,
        symbol: 'circle',
        symbolSize: 6,
        showSymbol: samples.length < 12,
        lineStyle: { width: 2.2 },
        itemStyle: { color: c },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: c + '24' },
              { offset: 1, color: c + '02' },
            ],
          },
        },
        data: hidden.includes(i) ? [] : samples.map((s) => [s.time, s.values[i]]),
      })),
    })
  }, [samples, hidden, chart, dark])
  return (
    <section className="board trend">
      <div className="between panel-head">
        <div className="flex head-group">
          <h2>使用率趋势</h2>
          <button type="button" className="capacity-link" onClick={showFree}>
            查看余量
          </button>
        </div>
        <div className="trend-legend">
          {metrics.map(({ name, color }, i) => (
            <button
              type="button"
              key={name}
              style={paint(color)}
              aria-pressed={!hidden.includes(i)}
              onClick={() =>
                toggle((prev) =>
                  prev.includes(i)
                    ? prev.filter((n) => n !== i)
                    : prev.length === metrics.length - 1
                      ? []
                      : [...prev, i],
                )
              }
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <div
        className="trend-plot"
        role="img"
        aria-label={'最近 ' + samples.length + ' 次资源使用率采样'}
        ref={ref}
      />
      <div className="trend-caption">
        最近 {samples.length} 次采样 · {clock(samples[0].time)} 至 {clock(samples[samples.length - 1].time)}
      </div>
    </section>
  )
}

function Facts({ items, grid = false }: { items: [string, unknown][]; grid?: boolean }) {
  return (
    <div className={grid ? 'system-facts runtime-grid' : 'system-facts'}>
      {items.map(([label, v], i) => (
        <div key={label} className={!grid && (i === 1 || i === 4) ? 'fact-code' : undefined}>
          <span>{label}</span>
          <span>{String(v ?? '—')}</span>
        </div>
      ))}
    </div>
  )
}

export default function Monitor() {
  const { Toggle, Button } = useUI()
  const active = useActive()
  const [auto, set] = useState(true)
  const q = useQuery({
    queryKey: ['system-info'],
    queryFn: () => call(sys + 'monitor/getSystemInfo'),
    enabled: active,
    refetchInterval: active && auto ? 15000 : false,
  })
  const loading = useDelay(q.isFetching)
  const [freeOnly, showFree] = useState(false)
  const [history, record] = useState<Sample[]>([])
  useEffect(() => {
    if (!q.data || !active) return
    const d = q.data,
      time = q.dataUpdatedAt
    const values = [d.cpuInfo?.used, d.memInfo?.usage, d.JVMInfo?.usage].map(percentage)
    record((prev) => (prev.at(-1)?.time === time ? prev : prev.slice(-39).concat({ time, values })))
  }, [q.data, q.dataUpdatedAt, active])
  if (!q.data) return <State loading={q.isLoading} error={q.error} retry={() => q.refetch()} />
  const {
    cpuInfo: cpu = {},
    memInfo: mem = {},
    JVMInfo: jvm = {},
    systemInfo: host = {},
    sysFileInfo,
  } = q.data
  const disks = list(sysFileInfo)
  const usage = [cpu.used, mem.usage, jvm.usage].map(percentage)
  const notes = [
    (cpu.cpuNum ?? '—') + ' 个逻辑核心 · 空闲 ' + display(percentage(cpu.free)),
    (mem.used ?? '—') + ' / ' + (mem.total ?? '—'),
    (jvm.used ?? '—') + ' / 已分配 ' + (jvm.total ?? '—'),
  ]
  return (
    <section className="monitor">
      <div className="heading">
        <div className="monitor-title">
          <h1>系统监控</h1>
          <span className="live-badge">
            <i aria-hidden="true" />
            更新于 {clock(q.dataUpdatedAt)}
          </span>
        </div>
        <div className="flex monitor-actions">
          <label className="auto-refresh">
            <Toggle label="自动刷新" checked={auto} change={() => set(!auto)} />
            <span>每 15 秒刷新</span>
          </label>
          <Button busy={loading} disabled={q.isFetching} onClick={() => q.refetch()}>
            <RefreshCw size={14} />
            立即采样
          </Button>
        </div>
      </div>
      {q.isError && <State error={q.error} retry={() => q.refetch()} />}
      <div className="monitor-grid">
        <div className="monitor-metrics">
          {metrics.map(({ name, color, icon: Icon }, i) => {
            const val = usage[i]
            const tone = toneOf(val)
            const barColor =
              val !== null && val >= 85
                ? 'var(--danger)'
                : val !== null && val >= 75
                  ? 'var(--warn)'
                  : color
            return (
              <section className="board metric-tile" key={name} style={paint(barColor)}>
                <div className="metric-head">
                  <div className="metric-label">
                    <span className="metric-icon" style={paint(color)} aria-hidden="true">
                      <Icon size={16} />
                    </span>
                    <h2>{['处理器使用率', '物理内存使用率', 'JVM 堆内存使用率'][i]}</h2>
                  </div>
                  <span className={'metric-status ' + tone.cls}>{tone.label}</span>
                </div>
                <div className="metric-value-row">
                  <strong>
                    {display(val).replace('%', '')}
                    {val !== null && <small>%</small>}
                  </strong>
                  <span className="metric-note">{notes[i]}</span>
                </div>
                <div className="metric-track" aria-hidden="true">
                  <i style={{ width: (val ?? 0) + '%' }} />
                </div>
              </section>
            )
          })}
        </div>
        {history.length >= 2 && !freeOnly ? (
          <Trend samples={history} showFree={() => showFree(true)} />
        ) : (
          <section className="board capacity">
            <div className="between panel-head">
              <h2>可用余量</h2>
              {history.length >= 2 ? (
                <button type="button" className="capacity-link" onClick={() => showFree(false)}>
                  查看趋势
                </button>
              ) : (
                <span className="trend-caption">下一次采样后显示趋势</span>
              )}
            </div>
            <div className="capacity-list">
              {metrics.map(({ name, color }, i) => {
                const left = usage[i] === null ? null : 100 - usage[i]
                return (
                  <div className="capacity-item" key={name} style={paint(color)}>
                    <div className="between">
                      <span className="capacity-name">
                        <i aria-hidden="true" />
                        {name}
                      </span>
                      <span className="capacity-val">
                        {[null, mem.free, jvm.free][i]} <b>{display(left)}</b>
                      </span>
                    </div>
                    <div className="capacity-track">
                      <div style={{ width: (left ?? 0) + '%' }} />
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )}
        <section className="board system-overview">
          <h2>服务器信息</h2>
          <Facts
            items={[
              ['主机名称', host.computerName],
              ['主机地址', host.computerIp],
              ['操作系统', [host.osName, host.osArch].filter(Boolean).join(' · ') || '—'],
              ['处理器型号', cpu.cpuModel?.split('\n')[0]],
              ['Java 版本', jvm.version],
              ['应用已运行', jvm.runTime],
            ]}
          />
        </section>
        <section className="board disk-info">
          <div className="between panel-head">
            <h2>磁盘空间</h2>
            <span className="disk-count">{disks.length} 个挂载卷</span>
          </div>
          {disks.length ? (
            <div className="disk-list">
              <div className="disk-row disk-labels">
                <span>卷名与挂载点</span>
                <span>使用率</span>
                <span>已用 / 总容量</span>
                <span>可用空间</span>
              </div>
              {disks.map((d, i) => {
                const used = percentage(d.usage)
                const diskColor =
                  used !== null && used >= 85
                    ? 'var(--danger)'
                    : used !== null && used >= 75
                      ? 'var(--warn)'
                      : 'var(--brand)'
                return (
                  <div className="disk-row" key={d.diskName + i}>
                    <div className="disk-name">
                      <span className="disk-icon" aria-hidden="true">
                        <HardDrive size={15} />
                      </span>
                      <div>
                        <b>{d.fileName || d.diskName}</b>
                        <span>{[d.fileName && d.diskName, d.diskType].filter(Boolean).join(' · ')}</span>
                      </div>
                    </div>
                    <div className="disk-meter">
                      <div>
                        <i style={{ width: (used ?? 0) + '%', background: diskColor }} />
                      </div>
                      <span>{display(used)}</span>
                    </div>
                    <span>
                      {d.used ?? '—'} / {d.total ?? '—'}
                    </span>
                    <span className="disk-free">{d.free ?? '—'}</span>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="muted">暂无磁盘数据</p>
          )}
        </section>
        <details className="board runtime">
          <summary>
            <ChevronRight size={16} />
            运行环境详情
          </summary>
          <Facts
            grid
            items={[
              ['启动时间', jvm.startTime],
              ['堆内存上限', jvm.max],
              ['虚拟机名称', jvm.jvmName],
              ['运行环境供应商', jvm.vendor],
              ['安装目录', jvm.home],
              ['运行目录', host.userDir],
              ['系统用户', host.userName],
              ['可用物理内存', mem.free],
              ['堆内剩余空间', jvm.free],
            ]}
          />
        </details>
      </div>
    </section>
  )
}

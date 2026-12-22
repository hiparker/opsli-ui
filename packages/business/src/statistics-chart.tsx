import { useEffect, useMemo, useRef, useState } from 'react'
import type { Field } from '@opsli/shared'
import { useFilterChoices } from './ui'
import { chartPoints, formatAmount, type Group } from './statistics'

export function StatisticsChart({
  groups,
  field,
  total,
  count,
  type,
  label,
  comparison,
  drill,
}: {
  groups: Group[]
  field: Field
  total: number
  count: boolean
  type: string
  label: string
  comparison?: string
  drill: (group: Group) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [error, fail] = useState(false)
  const [dimension] = useFilterChoices([field], true)
  const choices = dimension.choices
  const pie = type === '占比图'
  const trend = type === '趋势图'
  const points = useMemo(
    () =>
      chartPoints(groups, count, trend, (g) =>
        g.value == null
          ? '未填写'
          : choices?.find((c) => c.value === g.value)?.label || g.value || '空字符串',
      ),
    [groups, count, trend, choices],
  )
  const empty = !points.some((p) => p.value != null)
  useEffect(() => {
    const node = ref.current
    if (!node || empty) return
    let stopped = false
    let dispose = () => {}
    import('./charts')
      .then((ec) => {
        if (stopped) return
        const chart = ec.init(node)
        const observer = new ResizeObserver(() => chart.resize())
        observer.observe(node)
        dispose = () => {
          observer.disconnect()
          chart.dispose()
        }
        const style = getComputedStyle(node)
        const color = (name: string) => style.getPropertyValue(name).trim()
        const ink = color('--sub')
        const brand = color('--brand')
        const other = total - points.reduce((sum, p) => sum + Number(p.group.count), 0)
        const data = points.map(({ name, value }) => ({ name, value }))
        if (pie && other > 0) data.push({ name: '其他分组', value: other })
        chart.setOption({
          animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
          animationDuration: 240,
          tooltip: { trigger: pie ? 'item' : 'axis', confine: true, renderMode: 'richText' },
          ...(pie
            ? {
                series: [
                  {
                    name: label,
                    type: 'pie',
                    radius: ['38%', '67%'],
                    data,
                    label: { color: ink, formatter: '{b} {d}%', overflow: 'truncate', width: 95 },
                    minShowLabelAngle: 4,
                  },
                ],
              }
            : {
                grid: { top: 20, bottom: 28, left: 8, right: 12, containLabel: true },
                xAxis: {
                  type: 'category',
                  data: points.map((p) => p.name),
                  axisTick: { show: false },
                  axisLabel: { color: ink, hideOverlap: true, width: 86, overflow: 'truncate' },
                },
                yAxis: {
                  type: 'value',
                  minInterval: count ? 1 : undefined,
                  splitLine: { lineStyle: { color: color('--line') } },
                  axisLabel: { color: ink },
                },
                series: [
                  {
                    name: comparison ? label + '（本期）' : label,
                    type: trend ? 'line' : 'bar',
                    barMaxWidth: 46,
                    symbolSize: 9,
                    itemStyle: { color: brand },
                    data,
                  },
                  ...(comparison
                    ? [
                        {
                          name: comparison,
                          type: 'bar' as const,
                          barMaxWidth: 46,
                          itemStyle: { color: ink, opacity: 0.45 },
                          data: points.map(({ group }) =>
                            group.previous?.amount == null ? null : Number(group.previous.amount),
                          ),
                        },
                      ]
                    : []),
                ],
              }),
        })
        chart.on('click', ({ dataIndex, seriesIndex }) => {
          if (seriesIndex !== 0) return
          const item = points[dataIndex]
          if (item) drill(item.group)
        })
      })
      .catch(() => {
        if (!stopped) fail(true)
      })
    return () => {
      stopped = true
      dispose()
    }
  }, [comparison, count, drill, empty, label, pie, points, total, trend])
  if (error || empty)
    return <p role="status">{error ? '图表加载失败，请切换到表格' : '本页没有可绘制的数据'}</p>
  return (
    <>
      {comparison && <small>蓝色为本期，灰色为 {comparison}，点击本期查看明细</small>}
      <div ref={ref} className="stats-chart" role="img" aria-label={label + type} />
      <div className="stats-chart-links">
        {points.map(({ name, group }) => (
          <button key={group.key} type="button" onClick={() => drill(group)}>
            {name} · {formatAmount(count ? group.count : group.amount)}
            {comparison && <> / {formatAmount(group.previous?.amount)}</>}
          </button>
        ))}
      </div>
      <small>
        {pie ? '占比按全部匹配记录计算' : trend ? '按本页有记录的日期展示' : '展示本页分组'}
        ，点击分组查看明细
      </small>
    </>
  )
}

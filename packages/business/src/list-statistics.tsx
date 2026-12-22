import { useCallback, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ChevronRight, Sparkles } from 'lucide-react'
import { api, call } from '@opsli/api'
import type { Field, Row } from '@opsli/shared'
import { Pick, Segments, State, useUI, Value } from './ui'
import { initialAnalysis, nextAnalysis } from './assistant'
import { Conversation, type Turn } from './conversation'
import { AssistantComposer } from './ai-analysis'
import { PivotControls, PivotGrid, matchesPivot, AxisValue, type Drill } from './pivot'
import { difference, readPlan, type Analysis } from './analysis'
import { StatisticsChart } from './statistics-chart'
import {
  changeText,
  formatAmount,
  grains,
  records,
  type Comparison,
  type Group,
  type Metric,
  type Statistics,
} from './statistics'

type Response = { total: number; rows: Row[]; statistics?: Statistics }

function Change({ change }: { change?: Comparison | null }) {
  const text = changeText(change)
  return (
    <span title={change ? change.period + ' · ' + formatAmount(change.amount) : '无可比周期'}>{text}</span>
  )
}

const monthly = (field: Field) => field.kind === 'date' || field.kind === 'datetime'
const pageSize = 6
const format = (n: number) => Number(n).toLocaleString('zh-CN')

function Label({ field, group }: { field: Field; group: Group }) {
  if (group.value == null) return <>未填写</>
  if (group.value === '') return <>空字符串</>
  if (monthly(field) && group.value.length === 7) return <>{group.value.replace('-', ' 年 ')} 月</>
  return <Value field={field} value={group.value} />
}

export function ListStatistics({
  path,
  params: applied,
  assistant,
  title,
  editFilters,
  applyFilters,
  dimensions,
  conditions: original,
  shown,
  scope,
  close,
}: {
  path: string
  assistant: boolean
  title: string
  editFilters: () => void
  applyFilters: (extra: Row) => void
  params: Row
  dimensions: Field[]
  conditions: Field[]
  shown: Field[]
  scope: string
  close: () => void
}) {
  const { Panel } = useUI()
  const [history, update] = useState<Turn[]>(() => (assistant ? [initialAnalysis(dimensions)] : []))
  const [position, selectTurn] = useState(0)
  const [revision, refresh] = useState(0)
  const [full, setFull] = useState(false)
  const analysis = history[position]
  const params = { ...applied, ...analysis?.extra }
  const conditions = original
  const [manualField, choose] = useState(
    () => dimensions.find(monthly) ?? dimensions.find((f) => f.dict || f.choices) ?? dimensions[0],
  )
  const [manualMetric, selectMetric] = useState<Metric>(records)
  const [manualGrain, setGrain] = useState(1)
  const [manualView, setView] = useState('表格')
  const [manualPivot, setManualPivot] = useState<Analysis>()
  const active = analysis ?? manualPivot
  const pivot = active?.pivot
  const [columnPage, pageColumns] = useState(1)
  const [detail, drill] = useState<Drill>()
  const view = active?.view ?? manualView
  const sourceField = active?.field ?? manualField
  const grain = active?.grain ?? manualGrain
  const metric = detail?.measure ?? active?.metric ?? manualMetric
  const field = metric.relationGroup
    ? { ...sourceField, label: metric.dimension || sourceField.label }
    : sourceField
  const count = metric.id === 'count'
  const showShare = count || metric.category === '跨表分析'
  const temporal = monthly(field)
  const views = [
    '表格',
    '柱状图',
    ...(temporal && !analysis?.window ? ['趋势图'] : []),
    ...(count && !analysis?.window ? ['占比图'] : []),
  ]
  const [groupPage, pageGroups] = useState(1)
  const [detailPage, pageDetails] = useState(1)
  const openGroup = useCallback((group: Drill) => {
    pageDetails(1)
    drill(group)
  }, [])
  const page = detail ? detailPage : groupPage
  const turn = detail ? pageDetails : pageGroups
  const args = {
    ...params,
    statsGroup: field.key,
    ...(!count ? { statsMetric: metric.id } : {}),
    ...(temporal
      ? {
          statsGrain: grains[grain],
          ...(!detail && !pivot && !analysis?.window ? { statsCompare: 1 } : {}),
        }
      : {}),
    ...(pivot?.column && (!detail || detail.cell)
      ? {
          statsColumn: pivot.column.key,
          ...(pivot.columnGrain ? { statsColumnGrain: pivot.columnGrain } : {}),
          ...(detail?.cell ? { statsColumnKey: detail.cell.key } : { statsColumnPage: columnPage }),
        }
      : {}),
    ...(!detail && pivot?.extraMetrics.length ? { statsExtra: pivot.extraMetrics.join(',') } : {}),
    ...(analysis?.window ? { statsWindow: analysis.window } : {}),
    ...(detail ? { statsKey: detail.key } : {}),
    pageNo: page,
    pageSize,
  }
  const query = useQuery({
    queryKey: ['list-statistics', scope, path, assistant, revision, args],
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const data = await call<Response>(api + path + '/findPage', 'get', args, undefined, signal)
      const result = data?.statistics
      if (
        !result ||
        result.field !== field.key ||
        (analysis?.window &&
          (!result.window ||
            analysis.window !==
              [
                result.window.field,
                result.window.grain,
                result.window.current,
                result.window.mode,
                result.window.sort,
              ].join(':') ||
            (!detail && !result.baseline))) ||
        (result.metric ?? 'count') !== metric.id ||
        (temporal && (result.grain ?? 'month') !== grains[grain]) ||
        (result.detailKey ?? undefined) !== detail?.key ||
        !Array.isArray(result.groups) ||
        (!detail && pivot && !matchesPivot(result.pivot, pivot, metric, result.groups, result.metrics)) ||
        !Array.isArray(data.rows) ||
        !Number.isSafeInteger(Number(data.total))
      )
        throw Error('列表尚未支持统计，请确认后端已升级')
      return data
    },
  })
  const data = query.isError ? undefined : query.data
  const total = Number(data?.total ?? 0)
  const groups = data?.statistics?.groups ?? []
  const result = data?.statistics
  const metrics = result?.metrics ?? (count ? [records] : [records, metric])
  const compare = result?.compared
  const windowed = result?.window
  const insight = result?.insights?.[0]
  const definition = metrics.find((m) => m.id === metric.id)?.description
  const singleComparison = !!windowed || grain === 2
  const answer =
    data && !detail
      ? count
        ? format(total) + ' 条'
        : formatAmount(result?.amount) + '（' + format(total) + ' 条）'
      : undefined
  // Every restore goes back through findPage, even when the parameters look identical.
  const show = (turns: Turn[], index: number) => {
    pageGroups(1)
    pageColumns(1)
    update(turns)
    selectTurn(index)
    refresh((value) => value + 1)
  }
  const snapshot = () => history.map((item, i) => (i === position ? { ...item, answer } : item))
  const start = (next: Analysis) => show([...snapshot().slice(0, position + 1), next], position + 1)
  const move = (index: number) => show(snapshot(), index)
  const reset = () => show([initialAnalysis(dimensions)], 0)
  const ready = !!data && !query.isFetching
  const more = detail ? page * pageSize < total : data?.statistics?.more
  const latest = groups.find((g) => g.value != null)
  const leaders =
    count && !temporal && !windowed && page === 1 && total > 0
      ? groups.filter((g) => g.count === groups[0].count)
      : []
  const tied =
    groups.length > 1 &&
    (count
      ? groups[0].count === groups[1].count
      : groups[0].amount != null && groups[0].amount === groups[1].amount)
  const empty = detail ? !data?.rows.length : !groups.length
  return (
    <Panel
      title={detail ? '分组明细' : assistant ? 'AI 助手 · ' + title : '智能统计'}
      size="large"
      close={close}
      drawer={assistant ? (full ? 'full' : 'standard') : undefined}
      footer={
        analysis && !detail ? (
          <AssistantComposer
            revision={revision}
            path={path}
            scope={scope}
            dimensions={dimensions}
            metrics={metrics}
            current={analysis}
            groups={groups}
            insight={insight}
            params={applied}
            apply={start}
            editFilters={editFilters}
            close={close}
            ready={ready}
            undo={position > 0 ? () => move(position - 1) : undefined}
            redo={position < history.length - 1 ? () => move(position + 1) : undefined}
            reset={reset}
            openGroup={openGroup}
          />
        ) : undefined
      }
    >
      <div className="list-statistics">
        {analysis && !detail && (
          <Conversation
            history={history}
            metrics={metrics}
            position={position}
            move={move}
            reset={reset}
            full={full}
            toggle={() => setFull(!full)}
            answer={answer}
            ready={ready}
            remove={(key, label) =>
              start(
                nextAnalysis(
                  { intent: 'filter', remove: [key] },
                  '移除' + label + '条件',
                  analysis,
                  dimensions,
                  metrics,
                  applied,
                ),
              )
            }
          />
        )}
        <div className="stats-heading">
          <div aria-live="polite">
            {analysis?.question && !detail ? (
              <div className="conversation-result">
                <Sparkles size={16} />
                {count ? '共找到' : metric.label}
                <strong>{data ? (count ? format(total) : formatAmount(result?.amount)) : '—'}</strong>
                {count && '条记录'}
              </div>
            ) : (
              <>
                <span>{detail ? '组内记录' : count ? '全部匹配记录' : metric.label}</span>
                <strong>
                  {data ? (detail || count ? format(total) : formatAmount(result?.amount)) : '—'}
                </strong>
              </>
            )}
            {!detail && !showShare && data && <small>共 {format(total)} 条记录 · 空值不参与计算</small>}
          </div>
          {detail ? (
            <button type="button" className="stats-back" onClick={() => drill(undefined)}>
              <ArrowLeft size={15} /> 返回统计
            </button>
          ) : analysis || pivot ? (
            <div className="analysis-dimension">
              <span>
                按{field.label}
                {temporal ? ['每日', '每月', '每年'][grain] : ''}
                {pivot?.column && (
                  <>
                    {' '}
                    × {pivot.column.label}
                    {pivot.columnGrain && ['每日', '每月', '每年'][grains.indexOf(pivot.columnGrain)]}
                  </>
                )}
                分组
              </span>
              {windowed && (
                <span>
                  {dimensions.find((f) => f.key === windowed.field)?.label}　{windowed.current} 对比{' '}
                  {windowed.baseline}
                </span>
              )}
            </div>
          ) : (
            <>
              {(metrics.length > 1 || !count) && (
                <div className="stats-metric">
                  <span>业务指标</span>
                  <Pick
                    label="业务指标"
                    value={metric.id}
                    items={metrics.map((m) => ({ value: m.id, label: m.label }))}
                    onChange={(id) => {
                      const next = metrics.find((m) => m.id === id)
                      if (!next || id === metric.id) return
                      if (next.relationGroup) {
                        const locked = dimensions.find((f) => f.key === next.relationGroup)
                        if (!locked) return
                        choose(locked)
                        setView('表格')
                      }
                      selectMetric(next)
                      pageGroups(1)
                      if (view === '占比图') setView('表格')
                    }}
                  />
                </div>
              )}
              <div className="stats-picker">
                <span>分组依据</span>
                {metric.relationGroup ? (
                  <span>{metric.dimension}</span>
                ) : (
                  <Pick
                    label="分组依据"
                    value={field.key}
                    items={dimensions.map((f) => ({
                      value: f.key,
                      label: f.label,
                    }))}
                    onChange={(key) => {
                      const next = dimensions.find((f) => f.key === key)
                      if (next && key !== field.key) {
                        pageGroups(1)
                        if (!monthly(next) && view === '趋势图') setView('表格')
                        choose(next)
                      }
                    }}
                  />
                )}
              </div>
            </>
          )}
        </div>
        {detail ? (
          <div className="stats-caption">
            {field.label}　<Label group={detail} field={field} />
            {detail.cell && pivot?.column && (
              <>
                {' '}
                · {pivot.column.label}　<AxisValue field={pivot.column} value={detail.cell.value} />
              </>
            )}
            {pivot && <> · {metric.label}</>}
          </div>
        ) : !conditions.length && analysis?.question ? null : (
          <div className="stats-caption stats-summary">
            {conditions.length ? (
              <>
                <span className="stats-applied">{analysis ? '原列表条件' : '已生效条件'}</span>
                {conditions.map((f, i) => (
                  <span key={f.key}>
                    {i > 0 && ' 且 '}
                    {f.label}
                    {f.filter === 'LIKE' ? '包含' : ' '}
                    {Array.isArray(params[f.key]) && '（'}
                    <Value field={f} value={params[f.key]} />
                    {Array.isArray(params[f.key]) && '）'}
                  </span>
                ))}
              </>
            ) : (
              '全部可见记录'
            )}
          </div>
        )}
        {analysis && !detail && !pivot && !analysis.window && metrics.some((m) => m.relationGroup) && (
          <div className="assistant-relations">
            {metrics
              .filter((m) => m.relationGroup)
              .map((m) => {
                const by = dimensions.find((f) => f.key === m.relationGroup)
                if (!by) return null
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!ready || m.id === metric.id}
                    onClick={() =>
                      start({ ...analysis, field: by, metric: m, question: m.label, view: '表格' })
                    }
                  >
                    <span>{m.category}</span> {m.label}
                  </button>
                )
              })}
          </div>
        )}
        {definition && (!pivot || detail) && (
          <div className="metric-definition">统计口径 · {definition}</div>
        )}
        {analysis && !detail && !query.isError && data && analysis.conditions.length > 0 && (
          <button type="button" className="stats-back" onClick={() => applyFilters(analysis.extra)}>
            将附加条件应用到列表
          </button>
        )}
        {analysis && !detail && !pivot && result && !query.isError && (
          <div role="status" className="analysis-insight">
            {windowed && result.baseline ? (
              <>
                {metric.label}较{windowed.baseline}（{formatAmount(result.baseline.amount)}）
                {difference(result.baseline)}
                {!temporal && groups.length > 0 && (
                  <>
                    {' '}
                    · 按
                    {
                      { decrease: '变化量升序', rise: '变化量降序', change: '变化绝对值降序' }[
                        windowed.sort
                      ]
                    }
                    排列
                  </>
                )}
              </>
            ) : temporal && latest ? (
              <>
                本页最新周期 {latest.value} · {grain === 2 ? '同比' : '环比'} {changeText(latest.previous)}
                {grain !== 2 && <> · 同比 {changeText(latest.yearAgo)}</>}
              </>
            ) : leaders.length ? (
              <>
                {field.label}中
                {leaders.map((group, index) => (
                  <strong key={group.key}>
                    {index > 0 && '、'}「<Label field={field} group={group} />」
                  </strong>
                ))}
                {leaders.length === groups.length && more && '等'}
                {leaders.length > 1 ? '并列最多，各有' : '最多，有'} {format(leaders[0].count)} 条，
                {leaders.length > 1 && '各'}占 {Number(((100 * leaders[0].count) / total).toFixed(1))}%
              </>
            ) : groups.length > 0 ? (
              <>
                {page === 1
                  ? '按' + field.label + '分组，' + metric.label + (tied ? '并列最高' : '最高')
                  : '按' + metric.label + '从高到低排列'}
              </>
            ) : null}
            {!temporal && !leaders.length && groups.length > 0 && (
              <>
                {windowed || page > 1 ? ' · 本页首位 ' : tied ? '的有 ' : '的是 '}
                <Label field={field} group={groups[0]} />{' '}
                {windowed && groups[0].previous
                  ? difference(groups[0].previous)
                  : formatAmount(count ? groups[0].count : groups[0].amount)}
                {showShare && !windowed && total > 0 && (
                  <> 条，占 {Number(((100 * groups[0].count) / total).toFixed(1))}%</>
                )}
              </>
            )}
          </div>
        )}
        {analysis &&
          !detail &&
          !pivot &&
          insight &&
          groups.length > 0 &&
          (insight.kind === 'share' ? (
            (insight.groups > 1 || !count) && (
              <div className="metric-finding">
                前 {insight.groups} 组占{metric.label}的 <strong>{insight.percent}%</strong>
              </div>
            )
          ) : (
            <div className="metric-finding">
              <strong>波动提醒</strong> {windowed?.current ?? latest?.value} 的{metric.label}较
              {windowed?.baseline ?? latest?.previous?.period}
              {insight.kind === 'fall' ? '下降' : '上升'} {insight.percent.replace(/^-/, '')}%
              <small>变化幅度达到 30%</small>
            </div>
          ))}
        {!detail && !metric.relationGroup && !analysis?.window && (
          <div className="pivot-tools">
            {ready && (
              <PivotControls
                key={JSON.stringify([
                  revision,
                  field.key,
                  metric.id,
                  grain,
                  pivot?.column?.key,
                  pivot?.columnGrain,
                  pivot?.extraMetrics,
                ])}
                field={field}
                grain={grains[grain]}
                metric={metric}
                pivot={pivot}
                dimensions={dimensions}
                metrics={metrics}
                apply={(plan) => {
                  const label =
                    '按' +
                    dimensions.find((f) => f.key === plan.group)?.label +
                    (plan.column ? ' × ' + dimensions.find((f) => f.key === plan.column)?.label : '') +
                    '分析'
                  if (analysis)
                    start(
                      nextAnalysis(
                        { intent: 'analyze', plan },
                        label,
                        analysis,
                        dimensions,
                        metrics,
                        applied,
                      ),
                    )
                  else {
                    setManualPivot(readPlan(plan, label, dimensions, metrics, applied))
                    pageGroups(1)
                    pageColumns(1)
                  }
                }}
              />
            )}
            {manualPivot && (
              <button
                type="button"
                className="stats-back"
                onClick={() => {
                  setManualPivot(undefined)
                  pageGroups(1)
                  pageColumns(1)
                }}
              >
                返回普通统计
              </button>
            )}
          </div>
        )}
        {!detail && !pivot && (
          <div className="stats-actions">
            <Segments
              items={views}
              value={views.indexOf(view)}
              onChange={(index) => {
                if (!analysis) setView(views[index])
                else
                  update(
                    history.map((item, i) => (i === position ? { ...item, view: views[index] } : item)),
                  )
              }}
            />
            {temporal && !analysis && result?.grain && (
              <Segments
                items={['按日', '按月', '按年']}
                value={grain}
                onChange={(index) => {
                  setGrain(index)
                  pageGroups(1)
                }}
              />
            )}
          </div>
        )}
        {query.isPending || query.isError ? (
          <State
            loading={query.isPending}
            error={query.error}
            retry={query.isError ? () => void query.refetch() : undefined}
          />
        ) : empty ? (
          <div role="status" className="pref-empty">
            {page > 1 ? '本页暂无记录，请返回上一页' : '暂无匹配记录'}
          </div>
        ) : detail ? (
          <div className="stats-table" tabIndex={0} aria-label="分组明细表">
            <table>
              <thead>
                <tr>
                  {shown.map((f) => (
                    <th key={f.key} scope="col">
                      {f.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data?.rows.map((row, index) => (
                  <tr key={row.id ?? index}>
                    {shown.map((f) => (
                      <td key={f.key}>
                        <Value field={f} value={row[f.key]} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : pivot && result?.pivot ? (
          <PivotGrid
            table={result.pivot}
            field={field}
            column={pivot.column}
            groups={groups}
            metrics={metrics}
            page={columnPage}
            turn={pageColumns}
            drill={openGroup}
          />
        ) : view !== '表格' ? (
          <StatisticsChart
            groups={groups}
            field={field}
            total={total}
            count={count}
            type={view}
            label={metric.label}
            comparison={windowed?.baseline}
            drill={openGroup}
          />
        ) : (
          <div
            className={compare ? (singleComparison ? 'stats-compared stats-year' : 'stats-compared') : ''}
          >
            <div className="stats-line stats-head">
              <span>{temporal ? ['日期', '月份', '年份'][grain] : field.label}</span>
              <span>{count ? '数量' : metric.label}</span>
              <span>{showShare ? '占比' : '记录数'}</span>
              {compare && <span>{windowed ? '变化量' : grain === 2 ? '同比' : '环比'}</span>}
              {compare && !singleComparison && <span>同比</span>}
              <span />
            </div>
            {groups.map((group) => {
              const share = total ? (100 * group.count) / total : 0
              const ratio = share > 0 && share < 0.1 ? '<0.1' : Number(share.toFixed(1))
              return (
                <button
                  className="stats-line"
                  type="button"
                  key={group.key}
                  onClick={() => openGroup(group)}
                >
                  <span>
                    <Label field={field} group={group} />
                    {showShare && (
                      <span className="stats-track" aria-hidden="true">
                        <span style={{ width: share + '%' }} />
                      </span>
                    )}
                  </span>
                  <strong>{count ? format(group.count) : formatAmount(group.amount)}</strong>
                  <span>{showShare ? ratio + '%' : format(group.count)}</span>
                  {compare &&
                    (windowed ? (
                      <span title={changeText(group.previous)}>{formatAmount(group.previous?.delta)}</span>
                    ) : (
                      <Change change={group.previous} />
                    ))}
                  {compare && !singleComparison && <Change change={group.yearAgo} />}
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              )
            })}
            {compare && (
              <small>按已生效筛选范围对比自然周期，未满周期不折算。无基期表示范围内缺少可比值</small>
            )}
          </div>
        )}
        {(page > 1 || more) && (
          <div className="pref-pages">
            <button type="button" disabled={page === 1 || query.isPending} onClick={() => turn(page - 1)}>
              上一页
            </button>
            <span>第 {page} 页</span>
            <button type="button" disabled={!more || query.isPending} onClick={() => turn(page + 1)}>
              下一页
            </button>
          </div>
        )}
      </div>
    </Panel>
  )
}

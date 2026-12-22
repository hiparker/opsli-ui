import { Fragment, useState } from 'react'
import { ArrowLeftRight, TableProperties } from 'lucide-react'
import type { Field } from '@opsli/shared'
import { Pick, Value } from './ui'
import { isTime } from './assistant'
import type { Analysis, Plan } from './analysis'
import {
  grains,
  formatAmount,
  type Grain,
  type Group,
  type Metric,
  type Numbers,
  type Header,
  type PivotTable,
} from './statistics'

type Pivot = NonNullable<Analysis['pivot']>
export type Drill = Group & { measure?: Metric; cell?: Header }

export function matchesPivot(
  table: PivotTable | null | undefined,
  pivot: Pivot,
  metric: Metric,
  groups: Group[],
  metrics?: Metric[],
) {
  const ids = [metric.id, ...pivot.extraMetrics]
  const valid = (values: Numbers) =>
    Array.isArray(values) &&
    values.length === ids.length &&
    values.every((v) => v === null || typeof v === 'string')
  return (
    !!table &&
    Array.isArray(table.ids) &&
    table.ids.length === ids.length &&
    ids.every((id, i) => table.ids[i] === id && metrics?.some((m) => m.id === id && !m.relationGroup)) &&
    (table.column ?? undefined) === pivot.column?.key &&
    (table.columnGrain ?? undefined) === pivot.columnGrain &&
    valid(table.totals) &&
    Array.isArray(table.columns) &&
    (pivot.column || !table.columns.length) &&
    table.columns.every((h) => typeof h.key === 'string' && valid(h.totals)) &&
    Array.isArray(table.rows) &&
    table.rows.length === groups.length &&
    table.rows.every(
      (row) =>
        valid(row.totals) &&
        Array.isArray(row.cells) &&
        row.cells.length === table.columns.length &&
        row.cells.every(valid),
    )
  )
}

const units = ['日', '月', '年']
export function PivotControls({
  field,
  grain,
  metric,
  pivot,
  dimensions,
  metrics,
  apply,
}: {
  field: Field
  grain: Grain
  metric: Metric
  pivot?: Pivot
  dimensions: Field[]
  metrics: Metric[]
  apply: (plan: Plan) => void
}) {
  const [open, setOpen] = useState(false)
  const [row, setRow] = useState(field)
  const [unit, setUnit] = useState(grain)
  const [column, setColumn] = useState(pivot ? pivot.column : dimensions.find((f) => f.key !== field.key))
  const [columnUnit, setColumnUnit] = useState<Grain>(pivot?.columnGrain ?? 'month')
  const [ids, setIds] = useState([metric.id, ...(pivot?.extraMetrics ?? [])])
  const choices = metrics.filter((m) => !m.relationGroup)
  if (dimensions.length < 2 && choices.length < 2) return null
  const valid = ids.length > 0 && (column || ids.length > 1)
  function swap() {
    if (!column) return
    setRow(column)
    setUnit(columnUnit)
    setColumn(row)
    setColumnUnit(unit)
  }
  function axis(isRow: boolean) {
    const selected = isRow ? row : column
    const label = isRow ? '行' : '列'
    return (
      <div className="pivot-axis">
        <span>{label}维度</span>
        <Pick
          label={label + '维度'}
          value={selected?.key ?? '-'}
          items={[
            ...(!isRow ? [{ label: '不分列', value: '-' }] : []),
            ...dimensions
              .filter((f) => isRow || f.key !== row.key)
              .map((f) => ({ label: f.label, value: f.key })),
          ]}
          onChange={(key) => {
            const next = dimensions.find((f) => f.key === key)
            if (isRow) {
              if (next && next.key === column?.key) swap()
              else if (next) setRow(next)
            } else if (next || key === '-') setColumn(next)
          }}
        />
        {selected && isTime(selected) && (
          <Pick
            label={label + '粒度'}
            value={isRow ? unit : columnUnit}
            items={grains.map((value, i) => ({ label: '按' + units[i], value }))}
            onChange={(key) => {
              const next = grains.find((g) => g === key)
              if (next) (isRow ? setUnit : setColumnUnit)(next)
            }}
          />
        )}
      </div>
    )
  }
  return (
    <div className="pivot-config">
      <button type="button" aria-expanded={open} className="stats-back" onClick={() => setOpen(!open)}>
        <TableProperties size={15} />
        {open ? '收起配置' : pivot ? '调整透视表' : '交叉分析与多指标'}
      </button>
      {open && (
        <div className="pivot-draft">
          <div className="pivot-axes">
            {axis(true)}
            <button
              type="button"
              className="stats-back"
              aria-label="互换行列维度"
              title="互换行列维度"
              disabled={!column}
              onClick={swap}
            >
              <ArrowLeftRight size={16} />
            </button>
            {axis(false)}
          </div>
          <div className="pivot-choices" role="group" aria-label="分析指标">
            {choices.map((m) => (
              <label key={m.id} title={m.description}>
                <input
                  type="checkbox"
                  checked={ids.includes(m.id)}
                  onChange={(e) =>
                    setIds(e.target.checked ? [...ids, m.id] : ids.filter((id) => id !== m.id))
                  }
                />
                {m.label}
              </label>
            ))}
          </div>
          <div className="pivot-confirm">
            <small>
              {!ids.length
                ? '请选择指标'
                : !valid
                  ? '不分列时请选择多个指标'
                  : '首项指标为' + choices.find((m) => m.id === ids[0])?.label}
            </small>
            <button
              type="button"
              disabled={!valid}
              onClick={() => {
                apply({
                  chart: 'pivot',
                  group: row.key,
                  metric: ids[0],
                  ...(isTime(row) ? { grain: unit } : {}),
                  ...(column
                    ? { column: column.key, ...(isTime(column) ? { columnGrain: columnUnit } : {}) }
                    : {}),
                  ...(ids.length > 1 ? { extraMetrics: ids.slice(1) } : {}),
                })
                setOpen(false)
              }}
            >
              生成透视表
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export function AxisValue({ field, value }: { field: Field; value?: string | null }) {
  if (value == null) return <>未填写</>
  if (value === '') return <>空字符串</>
  if (isTime(field)) return <>{value}</>
  return <Value field={field} value={value} />
}

export function PivotGrid({
  table,
  groups,
  metrics,
  field,
  column,
  page,
  turn,
  drill,
}: {
  table: PivotTable
  groups: Group[]
  metrics: Metric[]
  field: Field
  column?: Field
  page: number
  turn: (page: number) => void
  drill: (detail: Drill) => void
}) {
  const measures = table.ids.map((id) => metrics.find((m) => m.id === id)!)
  const width = measures.length
  const headings = measures.map((m) => (
    <th scope="col" key={m.id}>
      {m.label}
    </th>
  ))
  function cells(values: Numbers, row?: Group, cell?: Header) {
    return values.map((value, index) => {
      const measure = measures[index]
      return (
        <td key={measure.id}>
          {row && value != null && !(measure.id === 'count' && value === '0') ? (
            <button
              type="button"
              title={'查看' + measure.label + '明细'}
              onClick={() => drill({ ...row, measure, cell })}
            >
              {formatAmount(value)}
            </button>
          ) : (
            formatAmount(value)
          )}
        </td>
      )
    })
  }
  return (
    <>
      <div className="pivot-meta">
        <small>合计覆盖全部匹配记录，点击数字查看明细</small>
        {(page > 1 || table.moreColumns) && (
          <div className="pref-pages">
            <button type="button" disabled={page === 1} onClick={() => turn(page - 1)}>
              上一列页
            </button>
            <span>第 {page} 组列</span>
            <button type="button" disabled={!table.moreColumns} onClick={() => turn(page + 1)}>
              下一列页
            </button>
          </div>
        )}
      </div>
      <div className="stats-table pivot-grid" role="region" tabIndex={0} aria-label="透视表">
        <table>
          <thead>
            {column ? (
              <>
                <tr>
                  <th scope="col" rowSpan={2}>
                    {field.label} ＼ {column.label}
                  </th>
                  {table.columns.map((h) => (
                    <th key={h.key} scope="colgroup" colSpan={width}>
                      <AxisValue field={column} value={h.value} />
                    </th>
                  ))}
                  <th scope="colgroup" colSpan={width}>
                    合计
                  </th>
                </tr>
                <tr>
                  {table.columns.map((h) => (
                    <Fragment key={h.key}>{headings}</Fragment>
                  ))}
                  {headings}
                </tr>
              </>
            ) : (
              <tr>
                <th scope="col">{field.label}</th>
                {headings}
              </tr>
            )}
          </thead>
          <tbody>
            {groups.map((group, i) => (
              <tr key={group.key}>
                <th scope="row">
                  <AxisValue field={field} value={group.value} />
                </th>
                {table.rows[i].cells.map((values, c) => (
                  <Fragment key={table.columns[c].key}>{cells(values, group, table.columns[c])}</Fragment>
                ))}
                {cells(table.rows[i].totals, group)}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">合计</th>
              {table.columns.map((h) => (
                <Fragment key={h.key}>{cells(h.totals)}</Fragment>
              ))}
              {cells(table.totals)}
            </tr>
          </tfoot>
        </table>
      </div>
      {measures.map(
        (m) =>
          m.description && (
            <div key={m.id} className="metric-definition">
              {m.label} · {m.description}
            </div>
          ),
      )}
    </>
  )
}

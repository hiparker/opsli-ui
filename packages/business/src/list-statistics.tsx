import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ChevronRight } from 'lucide-react'
import { api, call } from '@opsli/api'
import type { Field, Row } from '@opsli/shared'
import { Pick, State, useUI, Value } from './ui'

type Group = { key: string; value?: string | null; count: number }
type Response = {
  total: number
  rows: Row[]
  statistics?: { field: string; detailKey?: string | null; groups: Group[]; more: boolean }
}
const monthly = (field: Field) => field.kind === 'date' || field.kind === 'datetime'
const pageSize = 6
const format = (n: number) => Number(n).toLocaleString('zh-CN')

function Label({ field, group }: { field: Field; group: Group }) {
  if (group.value == null) return <>未填写</>
  if (group.value === '') return <>空字符串</>
  if (monthly(field)) return <>{group.value.replace('-', ' 年 ')} 月</>
  return <Value field={field} value={group.value} />
}

export function ListStatistics({
  path,
  params,
  dimensions,
  conditions,
  shown,
  scope,
  close,
}: {
  path: string
  params: Row
  dimensions: Field[]
  conditions: Field[]
  shown: Field[]
  scope: string
  close: () => void
}) {
  const { Panel } = useUI()
  const [field, choose] = useState(
    () => dimensions.find(monthly) ?? dimensions.find((f) => f.dict || f.choices) ?? dimensions[0],
  )
  const [groupPage, pageGroups] = useState(1)
  const [detailPage, pageDetails] = useState(1)
  const [detail, drill] = useState<Group>()
  const page = detail ? detailPage : groupPage
  const turn = detail ? pageDetails : pageGroups
  const args = {
    ...params,
    statsGroup: field.key,
    ...(detail ? { statsKey: detail.key } : {}),
    pageNo: page,
    pageSize,
  }
  const query = useQuery({
    queryKey: ['list-statistics', scope, args],
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const data = await call<Response>(api + path + '/findPage', 'get', args, undefined, signal)
      const result = data?.statistics
      if (
        !result ||
        result.field !== field.key ||
        (result.detailKey ?? undefined) !== detail?.key ||
        !Array.isArray(result.groups) ||
        !Array.isArray(data.rows) ||
        !Number.isSafeInteger(Number(data.total))
      )
        throw Error('列表尚未支持统计，请确认后端已升级')
      return data
    },
  })
  const data = query.data
  const total = Number(data?.total ?? 0)
  const groups = data?.statistics?.groups ?? []
  const more = detail ? page * pageSize < total : data?.statistics?.more
  const empty = detail ? !data?.rows.length : !groups.length
  return (
    <Panel title={detail ? '分组明细' : '智能统计'} size="large" close={close}>
      <div className="list-statistics">
        <div className="stats-heading">
          <div aria-live="polite">
            <span>{detail ? '组内记录' : '全部匹配记录'}</span>
            <strong>{data ? format(total) : '—'}</strong>
          </div>
          {detail ? (
            <button type="button" className="stats-back" onClick={() => drill(undefined)}>
              <ArrowLeft size={15} /> 返回统计
            </button>
          ) : (
            <div className="stats-picker">
              <span>分组依据</span>
              <Pick
                label="分组依据"
                value={field.key}
                items={dimensions.map((f) => ({
                  value: f.key,
                  label: f.label + (monthly(f) ? ' · 按月' : ''),
                }))}
                onChange={(key) => {
                  const next = dimensions.find((f) => f.key === key)
                  if (next && key !== field.key) {
                    pageGroups(1)
                    choose(next)
                  }
                }}
              />
            </div>
          )}
        </div>
        {detail ? (
          <div className="stats-caption">
            {field.label}　<Label group={detail} field={field} />
          </div>
        ) : (
          <div className="stats-caption stats-summary">
            {conditions.length ? (
              <>
                <span className="stats-applied">已生效条件</span>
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
        ) : (
          <div>
            <div className="stats-line stats-head">
              <span>{monthly(field) ? '月份' : field.label}</span>
              <span>数量</span>
              <span>占比</span>
            </div>
            {groups.map((group) => {
              const share = total ? (100 * group.count) / total : 0
              return (
                <button
                  className="stats-line"
                  type="button"
                  key={group.key}
                  onClick={() => {
                    pageDetails(1)
                    drill(group)
                  }}
                >
                  <span>
                    <Label field={field} group={group} />
                    <span className="stats-track" aria-hidden="true">
                      <span style={{ width: share + '%' }} />
                    </span>
                  </span>
                  <strong>{format(group.count)}</strong>
                  <span>{share > 0 && share < 0.1 ? '<0.1' : Number(share.toFixed(1))}%</span>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              )
            })}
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

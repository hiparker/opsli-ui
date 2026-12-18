import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { call, gen } from '@opsli/api'
import { State, useUI } from './ui'
import type { EditorProps } from './crud'
import { compareInspections, type InspectionSnapshot } from './structure-report'

type Entry = {
  id: string
  tableName: string
  exists: boolean
  differenceCount: number
  createdAt: string
}

const label = (entry: Entry) =>
  entry.createdAt +
  ' · ' +
  (!entry.exists ? '缺表' : entry.differenceCount ? entry.differenceCount + ' 项差异' : '一致')

function useSnapshot(tableId: string, id?: string) {
  return useQuery({
    queryKey: ['inspection-snapshot', tableId, id],
    enabled: !!id,
    gcTime: 0,
    queryFn: () => call<InspectionSnapshot>(gen + 'table/inspectionSnapshot', 'get', { tableId, id }),
  })
}

export function InspectionHistory({ row, close }: EditorProps) {
  const { Panel, Button } = useUI()
  const [pages, setPages] = useState<string[]>([])
  const [selected, select] = useState<Entry>()
  const [base, setBase] = useState<Entry>()
  const [page, turn] = useState(0)
  const [all, showAll] = useState(false)
  const before = pages.at(-1)
  const tableId = row.id
  const records = useQuery({
    queryKey: ['inspection-history', tableId, before],
    gcTime: 0,
    queryFn: () => call<Entry[]>(gen + 'table/inspectionHistory', 'get', { tableId, before }),
  })
  const current = selected ?? records.data?.[0]
  const detail = useSnapshot(tableId, current?.id)
  const baseline = useSnapshot(tableId, base?.id)
  const data = detail.data
  const diff = data && base && baseline.data ? compareInspections(baseline.data, data) : undefined
  const fields = diff ?? (all ? data?.fields : data?.report.differences) ?? []
  const reset = () => {
    turn(0)
    showAll(false)
  }
  const move = (next: string[]) => {
    setPages(next)
    select(undefined)
    reset()
  }
  const error = detail.error || baseline.error
  return (
    <Panel drawer="standard" title={row.tableName + ' · 检测历史'} close={close}>
      <p className="gen-note">仅自己可见。选一条记录作为基准，再选另一条查看变化，支持跨页对比</p>
      {records.isPending || records.error ? (
        <State loading={records.isPending} error={records.error} retry={() => void records.refetch()} />
      ) : !records.data.length ? (
        <p>暂无检测历史，请先进行结构检测</p>
      ) : (
        <>
          <div className="gen-inspected inspection-entries" aria-label="检测时间">
            {records.data.slice(0, 10).map((entry) => (
              <button
                type="button"
                key={entry.id}
                aria-pressed={current?.id === entry.id}
                onClick={() => {
                  select(entry)
                  reset()
                }}
              >
                {label(entry)}
              </button>
            ))}
          </div>
          {(pages.length > 0 || records.data.length > 10) && (
            <div className="gen-row">
              <Button disabled={!pages.length} onClick={() => move(pages.slice(0, -1))}>
                上一页
              </Button>
              第 {pages.length + 1} 页
              <Button
                disabled={records.data.length <= 10}
                onClick={() => move([...pages, records.data[9].id])}
              >
                下一页
              </Button>
            </div>
          )}
          {current && (
            <div className="gen-row">
              <strong>当前 · {label(current)}</strong>
              {!base ? (
                <Button
                  disabled={!data}
                  onClick={() => {
                    setBase(current)
                    reset()
                  }}
                >
                  设为对比基准
                </Button>
              ) : (
                <Button
                  onClick={() => {
                    setBase(undefined)
                    reset()
                  }}
                >
                  取消对比
                </Button>
              )}
            </div>
          )}
          {base && <p className="gen-note">基准 · {label(base)}</p>}
          {base && base.id === current?.id ? (
            <p role="status">请再选择另一条检测记录</p>
          ) : error || !data || (base && !baseline.data) ? (
            <State
              loading={!error}
              error={error}
              retry={() => void (detail.error ? detail : baseline).refetch()}
            />
          ) : (
            <>
              <p role="status">
                {base && baseline.data && (
                  <>
                    {baseline.data.report.tableName}（{baseline.data.report.exists ? '存在' : '缺表'}）
                    →{' '}
                  </>
                )}
                {data.report.tableName}（{data.report.exists ? '存在' : '缺表'}） · 生成器{' '}
                {data.report.configuredCount} 列 · 数据库 {data.report.actualCount} 列
              </p>
              {diff ? (
                <strong>{diff.length ? diff.length + ' 个字段有变化' : '两次检测的字段定义相同'}</strong>
              ) : (
                <label>
                  <input
                    type="checkbox"
                    checked={all}
                    onChange={(e) => {
                      showAll(e.target.checked)
                      turn(0)
                    }}
                  />{' '}
                  显示全部字段
                </label>
              )}
              {fields.slice(page * 8, page * 8 + 8).map((field) => (
                <div key={field.field} className="gen-difference">
                  <strong>{field.field}</strong>
                  <span>{field.reason || '一致'}</span>
                  <span>生成器</span>
                  <code>{field.configured || '—'}</code>
                  <span>数据库</span>
                  <code>{field.actual || '—'}</code>
                </div>
              ))}
              {fields.length > 8 && (
                <div className="gen-row">
                  <Button disabled={!page} onClick={() => turn(page - 1)}>
                    上一组字段
                  </Button>
                  {page + 1} / {Math.ceil(fields.length / 8)}
                  <Button disabled={(page + 1) * 8 >= fields.length} onClick={() => turn(page + 1)}>
                    下一组字段
                  </Button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </Panel>
  )
}

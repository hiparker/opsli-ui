import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { gen, call, saveBlob } from '@opsli/api'
import { State, useTask, useUI } from './ui'
import type { EditorProps } from './crud'

type Target = { id: string; tableName: string }
type Confirmation = Target & { fingerprint: string }
export type SyncPreview = {
  operation: 'create' | 'add' | 'unchanged'
  tableName: string
  columns: string[]
  fingerprint: string
}
type PreviewRow = { id: string; plan?: SyncPreview; error?: string }
type Result = { id: string; status: 'success' | 'skipped' | 'failed'; message: string }

export function validPlan(plan: SyncPreview, tableName: string) {
  return (
    plan?.fingerprint &&
    plan.tableName === tableName &&
    ['create', 'add', 'unchanged'].includes(plan.operation) &&
    Array.isArray(plan.columns)
  )
}

export async function exportSql(tables: Confirmation[]) {
  const script = await call<string>(gen + 'table/syncScript', 'post', { tables })
  if (typeof script !== 'string' || !script.trim()) throw Error('未收到变更脚本，请重新预览')
  saveBlob(
    new Blob([script], { type: 'application/sql;charset=utf-8' }),
    'opsli-sync-' + Date.now() + '.sql',
  )
}

const actions = { create: '新建表', add: '追加可空列', unchanged: '仅核对同步状态' }
function ordered(tables: Target[], rows: { id: string }[]) {
  return (
    Array.isArray(rows) && rows.length === tables.length && tables.every((t, i) => t.id === rows[i]?.id)
  )
}

export function SyncTables({ row, close, resource }: EditorProps) {
  const tables: Target[] = row.tables.map(({ id, tableName }: Target) => ({ id, tableName }))
  const { Panel, Button, confirm } = useUI()
  const { busy, run } = useTask()
  const cache = useQueryClient()
  const [result, finish] = useState<Result[]>()
  const [failure, warn] = useState('')
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['sync-batch-preview', tables],
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const rows = await call<PreviewRow[]>(gen + 'table/syncBatchPreview', 'post', { tables })
      if (
        !ordered(tables, rows) ||
        rows.some(({ plan, error }, i) =>
          plan ? !!error || !validPlan(plan, tables[i].tableName) : !error,
        )
      )
        throw Error('表信息和预览不一致，请刷新列表后重新选择')
      return rows
    },
  })
  const refresh = () => {
    warn('')
    finish(undefined)
    void refetch()
  }
  const blocked = data?.filter((r) => !r.plan).length ?? 0
  const changes = data?.filter((r) => r.plan && r.plan.operation !== 'unchanged').length ?? 0
  const unavailable = !!(error || !data || isFetching || blocked || result || failure)
  const submit = (mode: 'script' | 'execute') =>
    run(async () => {
      if (unavailable || !data) return
      const targets = data.map(({ plan }, i) => ({ ...tables[i], fingerprint: plan!.fingerprint }))
      const execute = mode === 'execute'
      if (
        execute &&
        !(await confirm(
          '确认同步 ' +
            tables.length +
            ' 张表？其中 ' +
            changes +
            ' 张涉及建表或加列。MySQL 会逐表提交，失败后停止，已执行的变更无法整批回滚。',
        ))
      )
        return
      try {
        if (!execute) return await exportSql(targets)
        const rows = await call<Result[]>(gen + 'table/syncBatch', 'post', { tables: targets })
        if (
          !ordered(tables, rows) ||
          rows.some((r) => !['success', 'failed', 'skipped'].includes(r.status))
        )
          throw Error('未收到完整执行结果')
        finish(rows)
      } catch (e) {
        warn(
          (e instanceof Error ? e.message : '操作失败') +
            '。' +
            (execute ? '请核对数据库实际状态，' : '') +
            '请重新预览',
        )
      } finally {
        if (execute) void cache.invalidateQueries({ queryKey: ['list', resource.path] })
      }
    })
  return (
    <Panel drawer="standard" title={'批量同步预览 · ' + tables.length + ' 张表'} busy={busy} close={close}>
      <p className="gen-note">
        仅支持新建表、追加可空列或核对同步状态。确认前请先备份，已执行的变更无法整批回滚
      </p>
      {error || isFetching || !data ? (
        <State error={error} loading={isFetching} retry={refresh} />
      ) : (
        <>
          {result ? (
            <p role="status">
              {['success', 'failed', 'skipped']
                .map(
                  (s, i) =>
                    ['成功', '失败', '未执行'][i] + ' ' + result.filter((r) => r.status === s).length,
                )
                .join(' · ')}
            </p>
          ) : (
            <p role="status">
              涉及建表或加列 {changes} · 结构一致 {tables.length - blocked - changes} · 拦截 {blocked}
            </p>
          )}
          {blocked > 0 && <p role="alert">请先处理被拦截的表，或关闭预览后移除这些表再试</p>}
          {failure && <p role="alert">{failure}</p>}
          {data.map(({ id, plan, error }, i) => (
            <section className="gen-plan-item sync-plan" key={id}>
              <div className="gen-row">
                <strong>{tables[i].tableName}</strong>
                <span>{plan ? actions[plan.operation] : '已拦截'}</span>
              </div>
              {error && <p role="alert">{error}</p>}
              {!!plan?.columns.length && (
                <details>
                  <summary>查看 {plan.columns.length} 个字段定义</summary>
                  <ol>
                    {plan.columns.map((c) => (
                      <li key={c}>
                        <code>{c}</code>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
              {result && (
                <p role={result[i].status === 'failed' ? 'alert' : 'status'}>{result[i].message}</p>
              )}
            </section>
          ))}
          <div className="gen-row">
            <Button disabled={busy} onClick={refresh}>
              重新预览
            </Button>
            {!result && (
              <>
                <Button disabled={unavailable || busy || !changes} onClick={() => submit('script')}>
                  导出 SQL
                </Button>
                <Button primary disabled={unavailable} busy={busy} onClick={() => submit('execute')}>
                  确认批量同步
                </Button>
              </>
            )}
          </div>
        </>
      )}
    </Panel>
  )
}

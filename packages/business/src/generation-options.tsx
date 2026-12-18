import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { call, gen } from '@opsli/api'
import { list, type Row } from '@opsli/shared'
import { State, useTask, useUI } from './ui'
import { GenerationPreview } from './generation-preview'
import type { Source } from './generated-files'

const systemFields = new Set([
  'id',
  'version',
  'tenant_id',
  'deleted',
  'org_ids',
  'create_by',
  'update_by',
  'create_time',
  'update_time',
  'ts',
])

export function RelationFields({ row, value, set }: { row: Row; value: Row; set: (v: Row) => void }) {
  const { Button } = useUI()
  const [query, search] = useState('')
  const [page, turn] = useState(1)
  const tables = useQuery({
    queryKey: ['relation-tables', query, page],
    queryFn: () =>
      call<Row>(gen + 'table/findPage', 'get', {
        pageSize: 20,
        pageNo: page,
        tableName_LIKE: query || undefined,
      }),
  })
  const child = useQuery({
    queryKey: ['relation-fields', value.childTableId],
    enabled: !!value.childTableId,
    queryFn: () => call<Row>(gen + 'table/get', 'get', { id: value.childTableId }),
  })
  const items = list(tables.data).filter((t) => String(t.id) !== String(row.id))
  if (child.data && !items.some((t) => String(t.id) === String(value.childTableId)))
    items.unshift(child.data)
  const columns = list(child.data?.columnList).filter(
    (c) =>
      !systemFields.has(c.fieldName) &&
      c.izPk !== '1' &&
      c.javaType === 'String' &&
      ['bigint', 'varchar', 'char'].includes(c.fieldType?.toLowerCase()),
  )
  return (
    <div className="gen-relation">
      <p>
        主表 <strong>{row.tableName}.id</strong> 对应多条明细，关联字段由服务端填写
      </p>
      <div className="gen-row">
        <input
          className="native"
          placeholder="搜索已导入的子表"
          aria-label="搜索已导入的子表"
          value={query}
          onChange={(e) => {
            search(e.target.value)
            turn(1)
          }}
        />
        {(page > 1 || list(tables.data).length === 20) && (
          <>
            <Button disabled={page === 1} onClick={() => turn(page - 1)}>
              上一页
            </Button>
            <Button disabled={list(tables.data).length < 20} onClick={() => turn(page + 1)}>
              下一页
            </Button>
          </>
        )}
      </div>
      <label>
        子表
        <select
          className="native"
          aria-label="子表"
          value={value.childTableId || ''}
          onChange={(e) => set({ ...value, childTableId: e.target.value, foreignKey: '' })}
        >
          <option value="">请选择已导入的表</option>
          {items.map((t) => (
            <option key={t.id} value={t.id}>
              {t.tableName} · {t.comments}
            </option>
          ))}
        </select>
      </label>
      <label>
        子表关联字段
        <select
          className="native"
          aria-label="子表关联字段"
          value={value.foreignKey || ''}
          disabled={!child.data}
          onChange={(e) => set({ ...value, foreignKey: e.target.value })}
        >
          <option value="">请选择与主表 id 同类型的字段</option>
          {columns.map((c) => (
            <option key={c.fieldName} value={c.fieldName}>
              {c.fieldName} · {c.fieldComments} ({c.fieldType})
            </option>
          ))}
        </select>
      </label>
      {tables.error || child.error ? (
        <State
          error={tables.error || child.error}
          retry={() => {
            void tables.refetch()
            if (value.childTableId) void child.refetch()
          }}
        />
      ) : (
        <p>
          {tables.isFetching || child.isFetching
            ? '正在读取表结构…'
            : child.data && !columns.length
              ? '没有可用的外键，请检查子表字段及 Java 类型'
              : '请选择内置 React 模板，子表至少保留一个可编辑的业务字段'}
        </p>
      )}
    </div>
  )
}

type Entry = { id: string; title: string; fileCount: number; createdAt: string }
type Revision = { options: Row; stamp: string; files: Source[] }

function useRevision(tableId: string, id?: string) {
  return useQuery({
    queryKey: ['generation-revision', tableId, id],
    gcTime: 0,
    enabled: !!id,
    queryFn: () => call<Revision>(gen + 'logs/revision', 'get', { tableId, id }),
  })
}

const optionLabels = {
  codeTitle: '代码标题',
  codeTitleBrief: '标题简介',
  authorName: '作者',
  packageName: '包路径',
  moduleName: '模块',
  subModuleName: '子模块',
  tableType: '表类型',
  templateId: '模板 ID',
  childTableId: '子表 ID',
  foreignKey: '关联字段',
}

function RevisionOptions({ options, base }: { options: Row; base?: Row }) {
  const fields = Object.entries(optionLabels).filter(
    ([key]) => !base || (base[key] ?? '') !== (options[key] ?? ''),
  )
  if (!fields.length) return <p className="gen-note">两版生成参数相同</p>
  return (
    <dl className="generate-review">
      {fields.map(([key, label]) => (
        <div key={key}>
          <dt>{label}</dt>
          <dd>
            {base && (
              <>
                <del>{base[key] || '—'}</del> →{' '}
              </>
            )}
            {options[key] || '—'}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function GenerationHistory({
  row,
  close,
  restore,
}: {
  row: Row
  close: () => void
  restore: (options: Row) => void
}) {
  const { Panel, Button } = useUI()
  const { run, busy } = useTask()
  const [cursors, setCursors] = useState<string[]>([])
  const before = cursors.at(-1)
  const [pinned, pin] = useState<string>()
  const [view, open] = useState<{ id: string; base?: string }>()
  const tableId = row.id
  const history = useQuery({
    queryKey: ['generation-history', tableId, before],
    gcTime: 0,
    queryFn: () => call<Entry[]>(gen + 'logs/history', 'get', { tableId, before }),
  })
  const revision = useRevision(tableId, view?.id)
  const baseline = useRevision(tableId, view?.base)
  const entries = history.data ?? []
  const download = (id: string) => run(() => call(gen + 'logs/downloadRevision', 'file', { tableId, id }))
  if (view) {
    const { id, base } = view
    const data = revision.data
    const error = revision.error || baseline.error
    return (
      <Panel
        title={base ? '版本对比 · #' + base + ' → #' + id : row.tableName + ' · 版本 #' + id}
        wide
        size="large"
        close={close}
        busy={busy}
        footer={
          <div className="gen-row gen-revision-actions">
            <Button disabled={busy} onClick={() => open(undefined)}>
              返回历史
            </Button>
            {base ? (
              <>
                <Button onClick={() => open({ id: base, base: id })}>交换版本</Button>
                <Button primary onClick={() => open({ id })}>
                  查看目标版本
                </Button>
              </>
            ) : (
              <>
                <Button busy={busy} onClick={() => download(id)}>
                  下载原版
                </Button>
                <Button
                  primary
                  disabled={!data || !!error || busy}
                  onClick={() => data && restore(data.options)}
                >
                  载入参数
                </Button>
              </>
            )}
          </div>
        }
      >
        {data && (!base || baseline.data) && !error ? (
          <GenerationPreview
            key={base + ':' + id}
            preview={{ ...data, fingerprint: '' }}
            baseline={baseline.data?.files}
            selected={[]}
            readOnly
            busy={busy}
          >
            <RevisionOptions options={data.options} base={baseline.data?.options} />
          </GenerationPreview>
        ) : (
          <State
            loading={!error}
            error={error}
            retry={() => {
              if (revision.error) void revision.refetch()
              if (baseline.error) void baseline.refetch()
            }}
          />
        )}
      </Panel>
    )
  }
  return (
    <Panel title={row.tableName + ' · 生成历史'} drawer="standard" close={close}>
      <p className="gen-note">仅显示当前账号在此租户下的生成记录，载入参数后需重新预览</p>
      {pinned && (
        <div className="gen-baseline" role="status">
          <span>基准 #{pinned} · 可跨页选择目标</span>
          <Button link onClick={() => pin(undefined)}>
            取消基准
          </Button>
        </div>
      )}
      {history.isPending || history.error ? (
        <State loading={history.isPending} error={history.error} retry={() => history.refetch()} />
      ) : !entries.length ? (
        <p className="empty">暂无生成记录</p>
      ) : (
        entries.slice(0, 10).map((item) => (
          <div className="gen-history-row" key={item.id}>
            <div>
              <strong>
                #{item.id} · {item.title}
              </strong>
              <small>
                {item.createdAt} · {item.fileCount} 个文件
              </small>
            </div>
            {pinned === item.id ? (
              <span className="gen-pinned">当前基准</span>
            ) : pinned ? (
              <Button link onClick={() => open({ id: item.id, base: pinned })}>
                与基准对比
              </Button>
            ) : (
              <Button link onClick={() => pin(item.id)}>
                设为基准
              </Button>
            )}
            <Button link onClick={() => open({ id: item.id })}>
              查看版本
            </Button>
            <Button link disabled={busy} onClick={() => download(item.id)}>
              下载原版
            </Button>
          </div>
        ))
      )}
      {(before || entries.length > 10) && (
        <div className="gen-row">
          <Button disabled={!before} onClick={() => setCursors(cursors.slice(0, -1))}>
            上一页
          </Button>
          <Button disabled={entries.length <= 10} onClick={() => setCursors([...cursors, entries[9].id])}>
            下一页
          </Button>
        </div>
      )}
    </Panel>
  )
}

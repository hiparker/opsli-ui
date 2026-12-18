import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { gen, call } from '@opsli/api'
import { notify } from '@opsli/core'
import { list, validate, type Row } from '@opsli/shared'
import { Fields, State, useUI, useTask } from './ui'
import { commonFields, sharedOptions, tableFields, tableOptions } from './generation-batch'
import { GenerationPreview } from './generation-preview'
import type { Preview } from './generated-files'
import type { EditorProps } from './crud'

export function PresetBar({
  value,
  templates,
  apply,
}: {
  value: Row
  templates: Row[]
  apply: (value: Row) => void
}) {
  const { Button, confirm } = useUI()
  const { busy, run } = useTask()
  const [id, select] = useState('')
  const [name, rename] = useState<string>()
  const tableType = value.tableType
  const presets = useQuery({
    queryKey: ['gen-presets', tableType],
    gcTime: 0,
    queryFn: () => call<Row[]>(gen + 'presets/list', 'get', { tableType }),
  })
  const current = presets.data?.find((p) => p.id === id)
  const reset = () => {
    select('')
    rename(undefined)
  }
  const save = (update: boolean) =>
    run(async () => {
      const error = validate(commonFields(templates), value)
      if (error) throw Error(error)
      if (!name?.trim()) throw Error('请填写预设名称')
      if (update && (!current || !(await confirm('确认用当前公共参数更新「' + current.name + '」？'))))
        return
      await call(gen + 'presets/save', 'post', {
        ...sharedOptions(value),
        tableType,
        name: name.trim(),
        ...(update ? { id: current!.id, version: current!.version } : {}),
      })
      reset()
      await presets.refetch()
      notify('已保存生成预设')
    })
  if (presets.error)
    return (
      <div className="gen-note">
        预设读取失败，请检查升级脚本{' '}
        <Button link onClick={() => void presets.refetch()}>
          重新加载
        </Button>
      </div>
    )
  return (
    <div className="gen-row gen-presets">
      {name !== undefined ? (
        <>
          <input
            className="native"
            aria-label="预设名称"
            disabled={busy}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                e.stopPropagation()
                save(!!current)
              }
            }}
            placeholder="预设名称"
            maxLength={50}
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
          <Button link disabled={busy} onClick={() => save(false)}>
            {current ? '另存为' : '保存预设'}
          </Button>
          {current && (
            <Button link disabled={busy} onClick={() => save(true)}>
              更新预设
            </Button>
          )}
          {current && (
            <Button
              link
              danger
              disabled={busy}
              onClick={() =>
                run(async () => {
                  if (!(await confirm('确认删除个人预设「' + current.name + '」？'))) return
                  await call(gen + 'presets/delete', 'params', {
                    tableType,
                    id: current.id,
                    version: current.version,
                  })
                  reset()
                  await presets.refetch()
                  notify('预设已删除')
                })
              }
            >
              删除预设
            </Button>
          )}
          <Button link disabled={busy} onClick={() => rename(undefined)}>
            取消
          </Button>
          <small className="gen-note">仅保存包路径、模块名、作者和模板</small>
        </>
      ) : (
        <>
          <select
            className="native"
            aria-label="个人生成预设"
            value={id}
            disabled={busy || presets.isFetching}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">个人生成预设</option>
            {presets.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {current && (
            <Button
              link
              disabled={busy}
              onClick={() => {
                if (!templates.some((t) => t.id === current.templateId))
                  return notify('预设模板已不可用，请重新选择模板并更新预设')
                apply({ ...value, ...sharedOptions(current) })
              }}
            >
              应用预设
            </Button>
          )}
          <Button link disabled={busy || presets.isPending} onClick={() => rename(current?.name ?? '')}>
            {current ? '管理预设' : '存为预设'}
          </Button>
        </>
      )}
    </div>
  )
}

type Inspection = {
  exists: boolean
  configuredCount: number
  actualCount: number
  differences: { field: string; actual?: string; configured?: string; reason: string }[]
}
export function StructureInspection({ row, close }: EditorProps) {
  const { Panel, Button } = useUI()
  const [page, go] = useState(0)
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['gen-inspect', row.id],
    gcTime: 0,
    queryFn: () => call<Inspection>(gen + 'table/inspect', 'get', { id: row.id }),
  })
  const reload = () => {
    go(0)
    void refetch()
  }
  return (
    <Panel title={row.tableName + ' · 结构检测'} close={close} drawer="standard">
      <div className="gen-row">
        <span className="gen-note">只读检测字段类型、长度、精度、主键和非空约束，不修改数据库</span>
        <Button link busy={isFetching} onClick={reload}>
          重新检测
        </Button>
      </div>
      {isFetching || error || !data ? (
        <State loading={isFetching} error={error} retry={reload} />
      ) : (
        <>
          <p role="status">
            {!data.exists
              ? '数据库中未找到此表'
              : data.differences.length
                ? data.differences.length + ' 项差异'
                : '已检测字段一致'}{' '}
            · 生成器 {data.configuredCount} 列 · 数据库 {data.actualCount} 列
          </p>
          {data.differences.slice(page * 8, page * 8 + 8).map((diff, i) => (
            <div key={i} className="gen-difference">
              <strong>{diff.field}</strong>
              <span>{diff.reason}</span>
              <span>生成器</span>
              <code>{diff.configured || '—'}</code>
              <span>数据库</span>
              <code>{diff.actual || '—'}</code>
            </div>
          ))}
          {data.differences.length > 8 && (
            <div className="gen-row">
              <Button disabled={!page} onClick={() => go(page - 1)}>
                上一页
              </Button>
              {page + 1} / {Math.ceil(data.differences.length / 8)}
              <Button disabled={(page + 1) * 8 >= data.differences.length} onClick={() => go(page + 1)}>
                下一页
              </Button>
            </div>
          )}
          <p className="gen-note">未比较索引、默认值、注释和字段顺序。需同步时请另行预览确认</p>
        </>
      )}
    </Panel>
  )
}

export function BatchGenerator({ row, close, done }: EditorProps) {
  const tables: Row[] = row.tables
  const tableType = tables[0].tableType
  const { Panel, Steps } = useUI()
  const { busy, run } = useTask()
  const [step, change] = useState(0)
  const [pos, choose] = useState(0)
  const [config, set] = useState<Row>()
  const [draft, edit] = useState<Row[]>()
  const [previews, review] = useState<Preview[]>([])
  const [selected, select] = useState<number[][]>([])
  const [message, warn] = useState('')
  const q = useQuery({
    queryKey: ['gen-batch', tables.map((t) => t.id)],
    gcTime: 0,
    queryFn: async () => {
      const [templates, logs] = await Promise.all([
        call(gen + 'template/findPage', 'get', { tableType_EQ: tableType, pageNo: 1, pageSize: 200 }),
        Promise.all(tables.map((t) => call(gen + 'logs/getByTableId', 'get', { tableId: t.id }))),
      ])
      return {
        templates: list(templates),
        common: {
          ...sharedOptions(logs[0] ?? {}),
          packageName: logs[0]?.packageName || 'org.opsli.modulars',
          tableType,
        },
        details: tables.map((t, i) => tableOptions(t, logs[i])),
      }
    },
  })
  if (!q.data)
    return (
      <Panel title="批量生成" close={close}>
        <State loading={q.isPending} error={q.error} retry={() => void q.refetch()} />
      </Panel>
    )
  const common: Row = config ?? q.data.common
  const details: Row[] = draft ?? q.data.details
  const fields = commonFields(q.data.templates)
  const active = previews[pos]
  const next = () =>
    run(async () => {
      warn('')
      if (step === 0) {
        const error = validate(fields, common)
        if (error) return warn(error)
        change(1)
        return
      }
      const names = new Set<string>()
      for (const [index, detail] of details.entries()) {
        const error = validate(tableFields, detail)
        const sub = String(detail.subModuleName).toLowerCase()
        if (error || names.has(sub)) {
          choose(index)
          return warn(error || '子模块名重复，请为每张表指定不同的子模块')
        }
        names.add(sub)
      }
      const payload = { tables: details.map((d) => ({ ...d, ...sharedOptions(common) })) }
      if (step === 1) {
        const result = await call<Preview[]>(gen + 'logs/previewBatch', 'post', payload)
        if (
          !Array.isArray(result) ||
          result.length !== tables.length ||
          result.some((p) => !p.files?.length || !p.stamp || !p.fingerprint)
        )
          throw Error('批量预览不完整，请重新预览')
        select(
          result.map((p, i) => {
            const excluded = new Set(
              previews[i]?.files.filter((_, j) => !selected[i].includes(j)).map((f) => f.path),
            )
            return p.files.flatMap((f, j) => (excluded.has(f.path) ? [] : [j]))
          }),
        )
        review(result)
        choose(0)
        change(2)
        return
      }
      const missing = selected.findIndex((s) => !s.length)
      if (missing >= 0) {
        choose(missing)
        return warn('每张表至少选择一个文件')
      }
      const selections = previews.map(({ stamp, fingerprint }, i) => ({
        stamp,
        fingerprint,
        selected: selected[i].join(','),
      }))
      await call(gen + 'logs/createBatch', 'postFile', { ...payload, selections })
      done()
    })
  return (
    <Panel
      title={'批量生成 · ' + tables.length + ' 张表'}
      close={close}
      size="large"
      wide={step === 2}
      busy={busy}
      dirty={!!config || !!draft || step > 0}
      action={['下一步', '预览全部', '下载 ZIP'][step]}
      save={next}
      back={
        step
          ? () => {
              warn('')
              change(step - 1)
            }
          : undefined
      }
    >
      <div className="wizard-steps">
        <Steps current={step} items={['公共参数', '逐表配置', '核对与下载']} />
      </div>
      {step === 0 ? (
        <>
          <p className="gen-note">各表独立生成，公共参数默认取第一张表。有关联明细的业务请使用单表生成</p>
          <PresetBar value={common} apply={set} templates={q.data.templates} />
          <Fields fields={fields} row={common} set={set} />
        </>
      ) : (
        <>
          <div className="gen-row gen-batch-picker">
            <label htmlFor="gen-batch-table">切换表</label>
            <select
              className="native"
              id="gen-batch-table"
              disabled={busy}
              value={pos}
              onChange={(e) => {
                choose(Number(e.target.value))
                warn('')
              }}
            >
              {tables.map((t, i) => (
                <option key={t.id} value={i}>
                  {i + 1}. {t.tableName} · {details[i].codeTitle}
                  {step === 2 ? ' · 已选 ' + selected[i].length + '/' + previews[i].files.length : ''}
                </option>
              ))}
            </select>
            {step === 2 && <span className="gen-note">共选 {selected.flat().length} 个文件</span>}
          </div>
          {step === 1 ? (
            <Fields
              key={pos}
              fields={tableFields}
              row={details[pos]}
              set={(v) => edit(details.map((d, i) => (i === pos ? v : d)))}
            />
          ) : (
            <GenerationPreview
              key={pos}
              preview={active}
              busy={busy}
              selected={selected[pos]}
              select={(ids) => select(selected.map((s, i) => (i === pos ? ids : s)))}
            >
              <dl className="generate-review">
                {[...tableFields, ...fields].map((f) => (
                  <div key={f.key}>
                    <dt>{f.label}</dt>
                    <dd>
                      {f.key === 'templateId'
                        ? q.data.templates.find((t) => t.id === common.templateId)?.tempName
                        : (details[pos][f.key] ?? common[f.key])}
                    </dd>
                  </div>
                ))}
              </dl>
            </GenerationPreview>
          )}
        </>
      )}
      {message && (
        <p role="alert" className="gen-batch-error">
          {message}
        </p>
      )}
    </Panel>
  )
}

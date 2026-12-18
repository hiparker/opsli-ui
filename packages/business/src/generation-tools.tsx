import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { gen, call, saveBlob } from '@opsli/api'
import { notify } from '@opsli/core'
import { list, validate, type Row } from '@opsli/shared'
import { Fields, State, useUI, useTask } from './ui'
import {
  commonFields,
  sharedOptions,
  tableFields,
  tableOptions,
  planConfig,
  applyPlanItem,
  type Plan,
} from './generation-batch'
import { GenerationPreview } from './generation-preview'
import { incremental, type Preview } from './generated-files'
import {
  inspectionRows,
  inspectionSummary,
  inspectionMarkdown,
  type InspectionResult,
} from './structure-report'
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

export function StructureInspection({
  row,
  close,
  planName,
}: Pick<EditorProps, 'row' | 'close'> & { planName?: string }) {
  const { Panel, Button } = useUI()
  const [page, go] = useState(0)
  const [selected, choose] = useState<string>()
  const [issuesOnly, filter] = useState(false)
  const batch = !!row.tables
  const tables = ((row.tables ?? [row]) as Row[]).map(({ id, tableName }) => ({ id, tableName }))
  const ids = tables.map((t) => t.id)
  const {
    data: reports,
    dataUpdatedAt,
    error,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ['gen-inspect', tables],
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      const result = await call<InspectionResult[]>(gen + 'table/inspectBatch', 'post', {
        ids,
        archive: true,
      })
      return inspectionRows(tables, result)
    },
  })
  const visible = issuesOnly ? reports?.filter((item) => item.status !== '一致') : reports
  const current = visible?.find((item) => item.id === selected) ?? visible?.[0]
  const data = current?.report
  const download = () => {
    if (!reports || error || isFetching) return
    const content = inspectionMarkdown(reports, dataUpdatedAt, planName)
    saveBlob(
      new Blob([content], { type: 'text/markdown;charset=utf-8' }),
      'opsli-inspection-' + dataUpdatedAt + '.md',
    )
  }
  const reload = () => {
    go(0)
    void refetch()
  }
  return (
    <Panel
      title={batch ? '批量结构检测 · ' + tables.length + ' 张表' : row.tableName + ' · 结构检测'}
      close={close}
      drawer="standard"
    >
      {planName && <p className="gen-note">生成方案 · {planName}</p>}
      <div className="gen-row">
        <span className="gen-note">检测字段类型、长度、精度、主键和非空约束，不修改业务表</span>
        <Button link busy={isFetching} onClick={reload}>
          重新检测
        </Button>
        <Button link disabled={!reports || !!error || isFetching} onClick={download}>
          {batch ? '导出全部报告' : '导出报告'}
        </Button>
      </div>
      {isFetching || error || !reports ? (
        <State loading={isFetching} error={error} retry={reload} />
      ) : (
        <>
          {reports.some((item) => item.report) && (
            <p className="gen-note">
              {reports.some((item) => item.report && !item.archived)
                ? '本次检测未归档，请检查演示模式或服务版本'
                : '已保存到各表的「检测历史」'}
            </p>
          )}
          {batch && (
            <>
              <div className="gen-row gen-inspection-filter">
                <p className="gen-note" role="status">
                  {inspectionSummary(reports)}
                </p>
                <label>
                  <input
                    type="checkbox"
                    checked={issuesOnly}
                    onChange={(e) => {
                      filter(e.target.checked)
                      choose(current?.id)
                      go(0)
                    }}
                  />
                  仅看异常
                </label>
              </div>
              <div className="gen-inspected" aria-label="逐表检测结果">
                {visible?.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={current?.id === item.id}
                    onClick={() => {
                      choose(item.id)
                      go(0)
                    }}
                  >
                    <span>{item.tableName}</span>
                    <strong>
                      {item.status}
                      {item.status === '差异' ? ' ' + item.report?.differences.length + ' 项' : ''}
                    </strong>
                  </button>
                ))}
              </div>
            </>
          )}
          {!current ? (
            <p role="status">所有表的已检测字段均一致</p>
          ) : !data ? (
            <p role="alert">{current.error}</p>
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
        </>
      )}
    </Panel>
  )
}

export function BatchGenerator({ row, close, done }: EditorProps) {
  const tables: Row[] = row.tables
  const tableType = tables[0].tableType
  const selection = tables.map(({ id, tableName, tableType }) => ({ id, tableName, tableType }))
  const { Panel, Steps, Button, confirm } = useUI()
  const initial: Plan | undefined = row.plan
  const [plan, saved] = useState(initial)
  const [planName, rename] = useState(initial?.name ?? '')
  const [naming, showName] = useState(false)
  const { busy, run } = useTask()
  const [step, change] = useState(0)
  const [pos, choose] = useState(0)
  const [config, set] = useState<Row>()
  const [draft, edit] = useState<Row[]>()
  const [delta, setDelta] = useState(false)
  const [previews, review] = useState<Preview[]>([])
  const [selected, select] = useState<number[][]>([])
  const [message, warn] = useState('')
  const q = useQuery({
    queryKey: ['gen-batch', selection, initial?.id, initial?.version],
    gcTime: 0,
    queryFn: async () => {
      const [templates, defaults] = await Promise.all([
        call(gen + 'template/findPage', 'get', { tableType_EQ: tableType, pageNo: 1, pageSize: 200 }),
        call<{ tableId: string; comments?: string; last?: Row }[]>(gen + 'logs/batchDefaults', 'post', {
          tables: selection,
        }),
      ])
      if (defaults.length !== tables.length || tables.some((t, i) => t.id !== defaults[i]?.tableId))
        throw Error('选表信息不完整，请返回列表重新选择')
      const first = defaults[0].last
      return {
        templates: list(templates),
        common: {
          ...sharedOptions(first ?? {}),
          packageName: first?.packageName || 'org.opsli.modulars',
          ...(initial ? sharedOptions(initial.config) : {}),
          tableType,
        },
        details: defaults.map(({ comments, last }, i) =>
          applyPlanItem(tableOptions({ ...tables[i], comments }, last), initial?.config.tables[i]),
        ),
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
  const currentPlan = planConfig(tables, common, details)
  const dirty = plan
    ? planName !== plan.name ||
      JSON.stringify(currentPlan) !== JSON.stringify(planConfig(tables, plan.config, plan.config.tables))
    : !!config || !!draft || !!planName || step > 0
  const fields = commonFields(q.data.templates)
  const active = previews[pos]
  const changes = previews.map(incremental)
  const skipped = selected.filter((group) => !group.length).length
  const selectBatch = (onlyChanges: boolean) => {
    setDelta(onlyChanges)
    warn('')
    const indices = previews.map((p, i) => (onlyChanges ? changes[i]!.indices : p.files.map((_, j) => j)))
    select(indices)
    const first = indices.findIndex((group) => group.length > 0)
    choose(Math.max(first, 0))
  }
  const next = (saving?: 'update' | 'create') =>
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
      if (saving) {
        if (!planName.trim()) return warn('请填写方案名称')
        if (
          saving === 'update' &&
          (!plan || !(await confirm('确认更新方案「' + plan.name + '」及所有表配置？')))
        )
          return
        const result = await call<Plan>(gen + 'plans/save', 'post', {
          ...(saving === 'update' && plan ? { id: plan.id, version: plan.version } : {}),
          name: planName.trim(),
          config: currentPlan,
        })
        saved(result)
        rename(result.name)
        showName(false)
        notify('已保存生成方案「' + result.name + '」')
        return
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
            if (delta) return incremental(p)?.indices ?? p.files.map((_, j) => j)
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
      if (delta && skipped === tables.length) return warn('没有选中的增量文件，请调整勾选或恢复全选')
      if (!delta && missing >= 0) {
        choose(missing)
        return warn('每张表至少选择一个文件')
      }
      const selections = previews.map(({ stamp, fingerprint }, i) => ({
        stamp,
        fingerprint,
        selected: selected[i].join(','),
        ...(delta && !selected[i].length ? { skip: true } : {}),
      }))
      await call(gen + 'logs/createBatch', 'postFile', { ...payload, selections })
      done()
    })
  return (
    <Panel
      title={'批量生成 · ' + tables.length + ' 张表' + (plan ? ' · ' + plan.name : '')}
      close={close}
      size="large"
      wide={step === 2}
      busy={busy}
      dirty={dirty || step === 2}
      action={['下一步', '预览全部', '下载 ZIP'][step]}
      save={() => next()}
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
          <p className="gen-note">
            {initial
              ? '已载入方案，生成版本取自当前记录，请核对模板和参数'
              : '各表独立生成，公共参数默认取第一张表。有关联明细的业务请使用单表生成'}
          </p>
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
            {step === 2 && changes.every(Boolean) && (
              <div className="gp-increment">
                <button type="button" disabled={busy} onClick={() => selectBatch(true)}>
                  整批增量
                </button>
                <button type="button" disabled={busy} onClick={() => selectBatch(false)}>
                  恢复全选
                </button>
              </div>
            )}
          </div>
          {step === 1 ? (
            <>
              <Fields
                key={pos}
                fields={tableFields}
                row={details[pos]}
                set={(v) => edit(details.map((d, i) => (i === pos ? v : d)))}
              />
              <div className="gen-row gen-plan-save">
                {!naming ? (
                  <>
                    <span className="gen-note">保存表清单、公共参数和逐表配置</span>
                    <Button link disabled={busy} onClick={() => showName(true)}>
                      {plan ? '管理方案' : '存为方案'}
                    </Button>
                  </>
                ) : (
                  <>
                    <input
                      className="native"
                      placeholder="方案名称"
                      aria-label="方案名称"
                      maxLength={50}
                      value={planName}
                      disabled={busy}
                      onChange={(e) => rename(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault()
                          e.stopPropagation()
                          next(plan ? 'update' : 'create')
                        }
                      }}
                    />
                    <Button link disabled={busy} onClick={() => next('create')}>
                      {plan ? '另存为' : '保存方案'}
                    </Button>
                    {plan && (
                      <Button link disabled={busy} onClick={() => next('update')}>
                        更新方案
                      </Button>
                    )}
                    <Button
                      link
                      disabled={busy}
                      onClick={() => {
                        rename(plan?.name ?? '')
                        showName(false)
                        warn('')
                      }}
                    >
                      取消
                    </Button>
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="gen-note gen-count" role="status">
                共选 {selected.flat().length} 个文件
                {delta &&
                  (skipped === tables.length
                    ? ' · 未选文件，不会生成空包'
                    : ' · 跳过 ' + skipped + ' 张未选文件的表')}
              </div>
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
            </>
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

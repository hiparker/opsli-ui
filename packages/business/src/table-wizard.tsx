import { useRef, useState } from 'react'
import { gen, call } from '@opsli/api'
import { list, validate, validateAll, type Row, type Field } from '@opsli/shared'
import { Fields, focusInvalid, Input, State, useTask, useUI, useWide } from './ui'
import type { EditorProps } from './crud'
import { ChevronLeft, ChevronRight, GripVertical, ArrowUp, ArrowDown, Plus, Trash2 } from 'lucide-react'
import {
  applyFieldChange,
  defaultColumns,
  protectedWizardNames as protectedNames,
  resolveWizardControl,
  syncTableTypeColumns,
  withTenantColumn,
  wizardGroups as groups,
  wizardSteps as steps,
} from './wizard-rules'
import { TenantOption } from './tenant-option'
import './wizard.css'
export { defaultColumns }
type Props = EditorProps & {
  initial?: Row
  seed?: Row
  saved?: (row: Row) => void
  error: Error | null
  retry: () => void
}
export function TableWizard({
  row,
  resource,
  name,
  initial,
  seed,
  saved,
  error,
  retry,
  close,
  done,
}: Props) {
  const { Panel, Steps, Button, Alert, confirm } = useUI()
  const { busy, run } = useTask()
  const wide = useWide()
  const [expanded, expand] = useState(!row.id)
  const [step, go] = useState(0),
    [term, search] = useState(''),
    [offset, turn] = useState(seed ? defaultColumns.length : 0)
  const [draft, set] = useState<Row | undefined>(seed),
    [invalid, mark] = useState(-1),
    [metaErrors, markMeta] = useState<Record<string, string>>({}),
    [rowIssue, setRowIssue] = useState(''),
    metaBox = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<number>()
  const [dest, setDest] = useState<number>()
  const data = initial ? (draft ?? initial.values) : undefined
  const items = list(data?.columnList),
    columns = groups[step],
    isTree = String(data?.tableType) === '1'
  const tenant = items.some((c) => c.fieldName === 'tenant_id')
  const locked = !!row.id && list(initial?.values?.columnList).some((c) => c.fieldName === 'tenant_id')
  const batch = wide ? 8 : 1
  const matches = items
    .map((field, index) => ({ field, index }))
    .filter(({ field }) =>
      [field.fieldName, field.fieldComments].some((value) =>
        String(value || '')
          .toLowerCase()
          .includes(term.trim().toLowerCase()),
      ),
    )
  const pages = Math.max(1, Math.ceil(matches.length / batch)),
    page = Math.min(pages - 1, Math.floor(offset / batch))
  const write = (columnList: Row[]) => {
    set({ ...data, columnList })
    mark(-1)
    setRowIssue('')
  }
  const locate = (i: number) => {
    search('')
    turn(i)
  }
  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= items.length) return
    const result = items.slice()
    result.splice(to, 0, ...result.splice(from, 1))
    write(result.map((field, sort) => ({ ...field, sort })))
    const target = matches.findIndex((m) => m.index === to)
    if (target < 0) locate(to)
    else turn(target)
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLButtonElement>('.wizard [data-grip="' + to + '"]')
        ?.focus({ preventScroll: true }),
    )
  }
  function add() {
    write([
      ...items,
      {
        fieldName: '',
        fieldComments: '',
        fieldType: 'varchar',
        fieldLength: 100,
        javaType: 'String',
        sort: items.length,
        izPk: '0',
        izNotNull: '0',
        izShowForm: '1',
        izShowList: '1',
        showType: '0',
      },
    ])
    locate(items.length)
    requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>('.wizard .wizard-row:last-child input')?.focus(),
    )
  }
  function control(f: Field, field: Row) {
    return resolveWizardControl(f, field, initial, isTree)
  }
  function change(i: number, key: string, value: unknown) {
    const next = applyFieldChange(items[i], key, value, initial?.safeTypes)
    write(items.map((item, index) => (i === index ? next : item)))
  }
  function submit() {
    const message = validate(resource.fields, data)
    if (message) {
      markMeta(validateAll(resource.fields, data))
      expand(true)
      go(0)
      focusInvalid(metaBox.current)
      return
    }
    if (!items.length) {
      go(0)
      setRowIssue('请至少添加一个字段')
      return
    }
    const names = new Set<string>()
    for (const [i, field] of items.entries()) {
      const effectiveCols = columns.map((col) => control(col, field))
      const issue =
        validate(effectiveCols, field) || (step === 0 && names.has(field.fieldName) ? '字段名重复' : '')
      if (issue) {
        locate(i)
        mark(i)
        setRowIssue((field.fieldName || '第 ' + (i + 1) + ' 个字段') + ' · ' + issue)
        return
      }
      names.add(field.fieldName)
    }
    setRowIssue('')
    if (step < steps.length - 1) {
      mark(-1)
      if (step === 0 && items.some((field, i) => i > 0 && Number(field.sort) < Number(items[i - 1].sort))) {
        write([...items].sort((a, b) => Number(a.sort) - Number(b.sort)))
      }
      go(step + 1)
      return
    }
    void run(async () => {
      const id = await call<string>(gen + 'table/' + (row.id ? 'update' : 'insert'), 'post', data)
      if (saved && !row.id && typeof id === 'string' && id) saved({ ...data, id })
      else done()
    })
  }
  return (
    <Panel
      wide
      title={name + '数据表'}
      dirty={!!draft}
      close={close}
      busy={busy}
      action={step === steps.length - 1 ? '保存' : '下一步'}
      save={data ? submit : undefined}
      back={
        step
          ? () => {
              mark(-1)
              setRowIssue('')
              go(step - 1)
            }
          : undefined
      }
    >
      {!data ? (
        <State loading={!error} error={error} retry={retry} />
      ) : (
        <div className="wizard">
          <div className="wizard-steps">
            <Steps items={wide ? steps : ['数据表', '前端', '后端']} current={step} />
          </div>
          {step === 0 && !wide && (
            <button
              type="button"
              className="table-summary"
              aria-expanded={expanded}
              onClick={() => expand(!expanded)}
            >
              <span title={data.tableName}>{data.tableName || '新建数据表'}</span>
              <span>
                {expanded ? '收起基本信息' : '编辑基本信息'}
                <ChevronRight size={15} />
              </span>
            </button>
          )}
          {step === 0 && (wide || expanded) && (
            <div className="wizard-meta-card" ref={metaBox}>
              <Fields
                fields={resource.fields.map((f) => (f.key === 'remark' ? { ...f, kind: 'text' } : f))}
                errors={metaErrors}
                row={data}
                set={(next) => {
                  markMeta(
                    Object.fromEntries(Object.entries(metaErrors).filter(([k]) => data[k] === next[k])),
                  )
                  if (next.tableType !== data.tableType) {
                    set({
                      ...next,
                      columnList: syncTableTypeColumns(items, String(next.tableType || '0')),
                    })
                    return
                  }
                  set(next)
                }}
              />
            </div>
          )}
          {step === 0 && (
            <TenantOption
              enabled={tenant}
              existing={!!row.id}
              locked={locked}
              change={() => write(withTenantColumn(items, !tenant, !!row.id))}
            />
          )}
          {rowIssue && (
            <div className="form-notice">
              {Alert ? (
                <Alert type="error" text={rowIssue} close={() => setRowIssue('')} />
              ) : (
                <p className="danger-text" role="alert">
                  {rowIssue}
                </p>
              )}
            </div>
          )}
          <div className="wizard-tools">
            <h2>
              {step === 0 ? '字段配置' : data.tableName}{' '}
              <span className="muted">共 {items.length} 个字段</span>
            </h2>
            <input
              className="native"
              type="search"
              value={term}
              placeholder="搜索字段或描述"
              onChange={(e) => {
                search(e.target.value)
                turn(0)
              }}
            />
            {step === 0 && (
              <Button onClick={add}>
                <Plus size={15} />
                新增字段
              </Button>
            )}
          </div>
          <div className="field-rows">
            <div className={'wizard-row field-titles step' + step}>
              <span aria-hidden="true" />
              {step > 0 && <span>字段名</span>}
              {columns.map((f) => (
                <span key={f.key}>{f.label}</span>
              ))}
            </div>
            {matches.slice(page * batch, (page + 1) * batch).map(({ field, index }) => (
              <div
                key={index}
                className={
                  'wizard-row step' +
                  step +
                  (index === invalid ? ' invalid' : '') +
                  (index === dest ? ' drop-target' : '')
                }
                onDragOver={(e) => {
                  if (drag !== undefined) {
                    e.preventDefault()
                    setDest(index)
                  }
                }}
                onDrop={(e) => {
                  if (drag !== undefined) {
                    e.preventDefault()
                    move(drag, index)
                    setDrag(undefined)
                    setDest(undefined)
                  }
                }}
              >
                {wide ? (
                  <button
                    type="button"
                    title="拖动或按上下方向键排序"
                    aria-label={'移动字段 ' + field.fieldName}
                    data-grip={index}
                    className="move-field"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move'
                      e.dataTransfer.setData('text/plain', field.fieldName || '')
                      setDrag(index)
                    }}
                    onDragEnd={() => {
                      setDrag(undefined)
                      setDest(undefined)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                        e.preventDefault()
                        move(index, index + (e.key === 'ArrowUp' ? -1 : 1))
                      }
                    }}
                  >
                    <GripVertical size={16} />
                  </button>
                ) : (
                  <div className="move-buttons">
                    <span>第 {index + 1} 个字段</span>
                    <button
                      type="button"
                      disabled={!index}
                      title="上移字段"
                      onClick={() => move(index, index - 1)}
                    >
                      <ArrowUp size={16} />
                    </button>
                    <button
                      type="button"
                      disabled={index === items.length - 1}
                      title="下移字段"
                      onClick={() => move(index, index + 1)}
                    >
                      <ArrowDown size={16} />
                    </button>
                  </div>
                )}
                {step > 0 && (
                  <strong className="field-name" title={field.fieldName}>
                    {field.fieldName}
                    <small title={field.fieldComments}>{field.fieldComments}</small>
                  </strong>
                )}
                {columns.map((f) => (
                  <label key={f.key}>
                    <span>{f.label}</span>
                    <Input
                      field={control(f, field)}
                      value={field[f.key]}
                      onChange={(value) => change(index, f.key, value)}
                    />
                  </label>
                ))}
                {step === 0 && (
                  <button
                    type="button"
                    className="remove-field"
                    title="移除字段"
                    disabled={
                      protectedNames.has(field.fieldName) || (isTree && field.fieldName === 'parent_id')
                    }
                    onClick={async () => {
                      if (await confirm('确认移除字段 ' + (field.fieldName || '未命名字段') + '？'))
                        write(items.filter((_, i) => i !== index).map((item, sort) => ({ ...item, sort })))
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            ))}
            {!matches.length && <p className="muted">{term ? '没有匹配的字段' : '请新增字段'}</p>}
          </div>
          {pages > 1 && (
            <div className="wizard-pager">
              <button disabled={!page} title="上一页字段" onClick={() => turn((page - 1) * batch)}>
                <ChevronLeft size={16} />
              </button>
              <span>
                {page + 1} / {pages}
              </span>
              <button
                disabled={page + 1 >= pages}
                title="下一页字段"
                onClick={() => turn((page + 1) * batch)}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      )}
    </Panel>
  )
}

import { useLayoutEffect, useRef, useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { ArrowLeft, ChevronLeft, ChevronRight, Plus, Redo2, Trash2, Undo2, Sparkles } from 'lucide-react'
import { call, gen, sys } from '@opsli/api'
import { allowed, useSession } from '@opsli/core'
import { DesignDictionary } from './design-dictionary'
import type { Row } from '@opsli/shared'
import { useTask, useUI, useWide } from './ui'
import {
  draftIssue,
  editField,
  fieldTypes,
  newField,
  wizardValues,
  type DraftField,
  type DraftTable,
  type Scope,
  type TableDraft,
} from './design-draft'
import {
  changeId,
  compareDrafts,
  emptyHistory,
  mergeDraft,
  recordDraft,
  switches,
  travel,
  type Change,
} from './design-revision'
import { DesignComparison } from './design-comparison'
import { savedPairMatches, type SavedRelation } from './design-save'
import { DesignRelation } from './design-relation'
import { TenantOption } from './tenant-option'
import { withTenantColumn } from './wizard-rules'
import './design-assistant.css'

const examples = {
  发票管理: '我想管理公司的开票记录，帮我设计一张发票表',
  客户管理: '客户管理，包含客户名称（必填）、联系人、手机号、所属行业、跟进状态',
  商品管理: '商品管理，包含商品名称、商品编号（必填）、单价、库存、分类、备注（仅表单）',
  订单管理: '订单管理，包含订单号、客户名称、订单金额、下单时间、状态',
}
const endpoint = gen + 'design/'

export default function DesignAssistant({
  close,
  apply,
  saved,
}: {
  close: () => void
  apply: (value: Row) => void
  saved: (pair: SavedRelation) => void
}) {
  const { Panel, Button, Steps, Toggle, confirm, edition } = useUI()
  const { busy, run } = useTask()
  const canPreview = useSession((s) => allowed(s.user, 'dev_generator_create'))
  const canMatch = useSession((s) => allowed(s.user, 'system_dict_select'))
  const canCreateDictionary = useSession((s) => allowed(s.user, 'system_dict_insert'))
  const [dictionaryIndex, dictionaryAt] = useState<number>()
  const [multiTenant, setMultiTenant] = useState(false)
  const [text, describe] = useState('')
  const [pending, waitForModel] = useState<AbortController>()
  const [history, setHistory] = useState(emptyHistory)
  const draft = history.entries[history.index]?.draft
  const [instruction, setInstruction] = useState('')
  const [step, setStep] = useState<'describe' | 'edit' | 'revise'>('describe')
  const revising = step === 'revise'
  const [changes, preview] = useState<Change[]>()
  const [selected, select] = useState(new Set<string>())
  const typing = useRef<EventTarget | null>(null)
  const prompts = history.entries
    .slice(0, history.index + 1)
    .flatMap((e) => (e.instruction ? [e.instruction] : []))
  const [offset, turn] = useState(0)
  const [error, warn] = useState('')
  const root = useRef<HTMLFieldSetElement>(null)
  // 在切换表和页码的同一次渲染中定位，避免下一帧抢走用户正在编辑的输入框。
  const focusTarget = useRef('')
  useLayoutEffect(() => {
    if (!focusTarget.current || busy || !root.current) return
    const selector = focusTarget.current
    focusTarget.current = ''
    root.current.querySelector<HTMLElement>(selector)?.focus()
  })
  const [scope, setScope] = useState<Scope>('main')
  const [validated, setValidated] = useState(false)
  const table = scope === 'detail' && draft?.detail ? draft.detail : draft
  const size = useWide() ? (draft?.detail ? 3 : 5) : 1
  const count = table?.fields.length ?? 0
  const pages = Math.max(1, Math.ceil(count / size))
  const page = Math.min(pages - 1, Math.floor(offset / size))
  const editing = step !== 'describe' && draft
  const codes = [
    ...new Set(
      editing && !revising
        ? [...editing.fields, ...(editing.detail?.fields ?? [])]
            .map((f) => f.dictionary)
            .filter((c) => /^[a-z][a-z0-9_]{0,63}$/.test(c))
        : [],
    ),
  ]
  const lookups = useQueries({
    queries: codes.map((typeCode) => ({
      queryKey: ['design-dictionary', typeCode],
      queryFn: () => call<unknown[]>(sys + 'dict/getDictListByCode', 'get', { typeCode }),
      retry: false,
      gcTime: 0,
    })),
  })
  const missing = codes.filter((_, i) => Array.isArray(lookups[i].data) && !lookups[i].data?.length)
  const missingHere = missing.filter((code) => table?.fields.some((f) => f.dictionary === code))
  const capabilities = useQuery({
    queryKey: ['design-capabilities'],
    queryFn: () =>
      call<{
        relations?: boolean
        saveRelations?: boolean
        localModel: boolean
        remoteModel?: boolean
        host?: string
        model?: string
        version?: number
      }>(endpoint + 'capabilities'),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  })
  const service = capabilities.data
  const remote = !!service?.remoteModel
  const available =
    !capabilities.isError &&
    !capabilities.isFetching &&
    (remote
      ? !!service?.host && !!service.model && Number.isInteger(service.version)
      : !!service?.localModel)

  function choose(next: Scope) {
    typing.current = null
    warn('')
    setScope(next)
    turn(0)
  }
  function update(
    next: TableDraft,
    target?: EventTarget,
    prompt?: string,
    edited: Scope = scope,
    row = offset,
  ) {
    setValidated(false)
    warn('')
    const coalesce = !!target && typing.current === target
    typing.current = target ?? null
    setHistory((prev) =>
      recordDraft(prev, { draft: next, instruction: prompt, scope: edited, offset: row }, coalesce),
    )
  }
  function edit(patch: Partial<DraftTable>, target?: EventTarget, row = offset) {
    if (!draft || busy) return
    if (scope === 'detail' && draft.detail)
      update({ ...draft, detail: { ...draft.detail, ...patch } }, target, undefined, scope, row)
    else update({ ...draft, ...patch }, target, undefined, scope, row)
  }
  function change(index: number, patch: Partial<DraftField>, target?: EventTarget) {
    if (table)
      edit({ fields: table.fields.map((f, i) => (i === index ? editField(f, patch) : f)) }, target, index)
  }
  async function toggleDetail(base: TableDraft) {
    if (base.detail) {
      if (!(await confirm('移除整张子表和关联字段？可在草稿中撤销。'))) return
      update(
        { tableName: base.tableName, comments: base.comments, fields: base.fields },
        undefined,
        undefined,
        'detail',
      )
      choose('main')
    } else {
      update(
        {
          ...base,
          detail: {
            tableName: base.tableName.slice(0, 59).replace(/_$/, '') + '_item',
            comments: base.comments.slice(0, 58) + '明细',
            foreignKey: base.tableName.replace(/^biz_/, '').slice(0, 61).replace(/_$/, '') + '_id',
            fields: [newField()],
          },
        },
        undefined,
        undefined,
        'detail',
        0,
      )
      choose('detail')
      locate(0)
    }
  }
  function restore(direction: -1 | 1) {
    const next = travel(history, direction)
    const edit = history.entries[Math.max(history.index, next.index)]
    choose(next.entries[next.index].draft.detail && edit.scope === 'detail' ? 'detail' : 'main')
    turn(edit.offset ?? 0)
    setValidated(false)
    setHistory(next)
  }
  function returnToDraft() {
    preview(undefined)
    setStep('edit')
    warn('')
    focusTarget.current = '.design-meta input'
  }
  function check(value: TableDraft) {
    const issue = draftIssue(value)
    if (!issue) return true
    choose(issue.scope)
    if (issue.index !== undefined) locate(issue.index, issue.control)
    else if (issue.target)
      focusTarget.current =
        issue.target === 'foreignKey' ? '[aria-label="子表关联字段"]' : '[name="' + issue.target + '"]'
    warn(issue.message)
    return false
  }
  function startRevision() {
    if (!draft || !check(draft)) return
    warn('')
    setStep('revise')
    focusTarget.current = 'textarea'
  }
  async function accept(base: TableDraft, proposals: Change[]) {
    if (!selected.size) return warn('请勾选需要采纳的变更')
    const next = mergeDraft(base, proposals, selected)
    const issue = draftIssue(next)
    if (issue) return warn(issue.message)
    const removals = proposals.filter((c) => c.kind === '删除' && selected.has(changeId(c)))
    if (removals.length && !(await confirm('确认从草稿移除 ' + removals.length + ' 个字段？'))) return
    const first = proposals.find((c) => selected.has(changeId(c)))!
    const target = first.scope ?? 'main'
    choose(target)
    const index = (target === 'detail' ? next.detail! : next).fields.findIndex(
      (f) => f.name === first.field.name,
    )
    update(next, undefined, instruction.trim(), target, Math.max(0, index))
    turn(Math.max(0, index))
    setInstruction('')
    returnToDraft()
  }
  function locate(index: number, control = 'label') {
    turn(index)
    focusTarget.current = '[data-field="' + index + '"] [data-control="' + control + '"]'
  }
  function submit() {
    void run(async () => {
      warn('')
      const controller = new AbortController()
      try {
        if (editing && revising && changes) return await accept(editing, changes)
        if (editing && !revising) {
          if (!check(editing)) return
          if (lookups.some((q) => q.isFetching)) return warn('正在核对字典，请稍候')
          const blocked = codes.find((code, i) => missing.includes(code) || lookups[i].isError)
          if (blocked) {
            const main = editing.fields.some((f) => f.dictionary === blocked)
            choose(main ? 'main' : 'detail')
            locate(
              (main ? editing : editing.detail!).fields.findIndex((f) => f.dictionary === blocked),
              'dictionary',
            )
            return warn('请先匹配可用字典，或清空编号改用文本输入')
          }
          if (editing.detail && service?.saveRelations) {
            const message =
              '保存主表 ' +
              editing.tableName +
              ' 和子表 ' +
              editing.detail.tableName +
              ' 的生成器定义？关联为 ' +
              editing.tableName +
              '.id → ' +
              editing.detail.tableName +
              '.' +
              editing.detail.foreignKey +
              (multiTenant ? '。主表和子表均启用多租户。' : '。') +
              (canPreview
                ? '保存后预览 ' + (edition === 'arco' ? 'Arco' : 'Ant Design') + ' 代码。'
                : '当前没有代码生成权限。') +
              '不会建表、下载或创建菜单。'
            if (!(await confirm(message))) return
            const pair = await call<SavedRelation>(
              endpoint + 'relation/save',
              'post',
              multiTenant ? { ...editing, multiTenant: true } : editing,
            )
            if (!savedPairMatches(editing, pair)) throw Error('无法核对保存结果，请先刷新列表确认两表状态')
            saved(pair)
            return
          }
          const checked = await call<TableDraft>(endpoint + 'validate', 'post', editing)
          if (editing.detail) {
            if (!checked.detail) throw Error('服务未确认子表，请检查后端版本')
            setValidated(true)
            return
          }
          const values = wizardValues(checked)
          apply({ ...values, columnList: withTenantColumn(values.columnList, multiTenant) })
          return
        }
        if (!available) return
        if (editing && revising) {
          if (instruction.trim().length < 2) return warn('请填写要修改的内容')
          if (!Number.isInteger(service?.version)) return warn('请刷新模型配置后重试')
          waitForModel(controller)
          const result = await call<TableDraft>(
            endpoint + 'revise',
            'post',
            {
              instruction: instruction.trim(),
              draft: editing,
              mode: remote ? 'remote' : 'model',
              version: service?.version,
            },
            undefined,
            controller.signal,
          )
          if (controller.signal.aborted) return
          if (!Array.isArray(result?.fields) || draftIssue(result))
            throw Error('模型返回的草稿无效，请调整要求')
          const proposals = compareDrafts(editing, result)
          if (!proposals.length) return warn('没有字段变化，请调整修改要求')
          select(new Set(proposals.filter((c) => c.kind !== '删除').map(changeId)))
          preview(proposals)
          focusTarget.current = '[type=checkbox]'
          return
        }
        if (text.trim().length < 2) {
          warn('请填写想管理的业务，例如开票记录')
          focusTarget.current = 'textarea'
          return
        }
        if (draft && !(await confirm('重新生成将替换当前字段草稿，确认继续？'))) return
        waitForModel(controller)
        const result = await call<TableDraft>(
          endpoint + 'draft',
          'post',
          {
            description: text.trim(),
            ...(service?.relations ? { relations: true } : {}),
            mode: remote ? 'remote' : 'model',
            ...(remote ? { version: service?.version } : {}),
          },
          undefined,
          controller.signal,
        )
        if (controller.signal.aborted) return
        if (!Array.isArray(result?.fields) || !result.fields.length) throw Error('没有生成字段，请补充描述')
        if (result.detail && (!service?.relations || draftIssue(result)))
          throw Error('模型返回的主子表草稿无效，请调整要求')
        choose('main')
        update(result, undefined, text.trim(), 'main', 0)
        setInstruction('')
        turn(0)
        setStep('edit')
      } catch (e) {
        const message = e instanceof Error ? e.message : '请求失败，请重试'
        const row = message.match(/^(?:主表|子表)?第 (\d+) 行/)
        if (editing && !revising) {
          if (/^(主表|子表)/.test(message)) choose(message.startsWith('子表') ? 'detail' : 'main')
          if (row) locate(Number(row[1]) - 1)
          setValidated(false)
        }
        warn(controller.signal.aborted ? '已停止等待，保留原有输入' : message)
      } finally {
        waitForModel(undefined)
      }
    })
  }
  function back() {
    warn('')
    if (changes) {
      preview(undefined)
      focusTarget.current = 'textarea'
    } else if (revising) returnToDraft()
    else setStep('describe')
  }
  if (canMatch && editing && dictionaryIndex !== undefined) {
    const backToField = () => {
      dictionaryAt(undefined)
      locate(dictionaryIndex)
    }
    return (
      <DesignDictionary
        field={table.fields[dictionaryIndex]}
        close={backToField}
        link={(code) => {
          change(dictionaryIndex, { dictionary: code })
          backToField()
        }}
      />
    )
  }
  const input = revising ? instruction : text
  const action = {
    describe: draft ? '重新生成' : '生成草稿',
    edit: draft?.detail
      ? service?.saveRelations
        ? canPreview
          ? '保存并预览代码'
          : '保存主子表'
        : '校验主子表'
      : '确认带入向导',
    revise: changes ? '采纳所选' : '预览修改',
  }[step]
  const unavailable = revising && !changes && !available
  return (
    <Panel
      title="AI 业务设计助手"
      size="large"
      wide={!!editing && !revising}
      busy={busy}
      close={close}
      dirty={!!text || !!draft}
      save={!unavailable && (editing || available) ? submit : undefined}
      action={action}
      back={editing ? back : undefined}
      footer={
        unavailable ? (
          <Button disabled={busy} onClick={returnToDraft}>
            返回已有草稿
          </Button>
        ) : undefined
      }
    >
      <fieldset
        className="design-assistant"
        ref={root}
        onBlur={() => {
          typing.current = null
        }}
        disabled={busy}
        aria-busy={busy}
      >
        <div className="wizard-steps">
          {revising ? (
            <Steps current={changes ? 1 : 0} items={['补充要求', '字段变更对比']} />
          ) : (
            <Steps current={editing ? 1 : 0} items={['描述需求', '编辑草稿']} />
          )}
        </div>
        {error && (
          <p role="alert" className="danger-text">
            {error}
          </p>
        )}
        {changes ? (
          <>
            <div className="design-heading">
              <strong>
                {editing && editing.comments}
                {editing && editing.detail && ' / ' + editing.detail.comments}
              </strong>
              <Button link onClick={returnToDraft}>
                放弃建议
              </Button>
            </div>
            <div className="design-context">本次要求 · {instruction}</div>
            <DesignComparison
              changes={changes}
              selected={selected}
              select={(next) => {
                select(next)
                warn('')
              }}
            />
          </>
        ) : !editing || revising ? (
          <>
            {editing && (
              <div className="design-context">
                <strong>{editing.comments}</strong> · {editing.fields.length} 个字段
                {editing.detail && (
                  <>
                    {' '}
                    → <strong>{editing.detail.comments}</strong> · {editing.detail.fields.length} 个字段
                  </>
                )}
                <details>
                  <summary>查看最近的需求</summary>
                  {prompts.slice(-3).map((prompt, i) => (
                    <p key={i}>{prompt}</p>
                  ))}
                </details>
              </div>
            )}
            <div className="design-heading">
              <label htmlFor="design-text">{revising ? '修改要求' : '业务需求'}</label>
              <span className="muted">{input.length} / 1000</span>
            </div>
            <textarea
              className="native"
              id="design-text"
              maxLength={1000}
              value={input}
              placeholder={
                revising
                  ? editing && editing.detail
                    ? '例如，主表增加备注，子表增加数量和单价'
                    : '例如，增加已收金额和回款日期，发票号码改为必填'
                  : '例如，我想管理开票记录，帮我设计一张发票表'
              }
              onChange={(e) => {
                if (revising) setInstruction(e.target.value)
                else describe(e.target.value)
                warn('')
              }}
            />
            {!revising && (
              <div className="design-examples">
                填入示例
                {Object.entries(
                  service?.relations
                    ? {
                        ...examples,
                        发票与明细:
                          '登记发票号码、购买方和日期，每张发票有多行明细，每行记录商品、数量和单价',
                      }
                    : examples,
                ).map(([label, value]) => (
                  <Button
                    link
                    key={label}
                    onClick={async () => {
                      if (!text.trim() || text === value || (await confirm('用示例替换当前需求描述？'))) {
                        describe(value)
                        warn('')
                      }
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            )}
            {available ? (
              <p className="design-hint">
                {service?.relations && !revising && (
                  <>
                    根据需求自动生成单表或一主一子草稿，可手动调整
                    <br />
                  </>
                )}
                {remote ? (
                  <>
                    <strong>{service.model}</strong> · {service.host}
                    <br />
                    {revising
                      ? editing && editing.detail
                        ? '点击预览后会将主子表名称、描述、关联字段、字段配置和本次修改要求'
                        : '点击预览后会将当前表名、表描述、字段配置和本次修改要求'
                      : '点击生成后会将本次需求'}
                    发送至该服务，可能计费，请勿输入敏感信息
                  </>
                ) : (
                  <>
                    使用本机模型 {service?.model} 设计字段，
                    {revising ? '预览时发送当前草稿和本次要求' : '草稿可编辑'}
                  </>
                )}
              </p>
            ) : (
              <div className="design-heading" role="status">
                {capabilities.isFetching ? (
                  '正在读取模型配置…'
                ) : (
                  <>
                    <span>
                      {capabilities.isError
                        ? '读取模型配置失败，请重试'
                        : '暂无可用模型，请联系平台开发人员在「系统设置 → AI 管理」中配置并启用模型'}
                    </span>
                    <Button link onClick={() => void capabilities.refetch()}>
                      刷新配置
                    </Button>
                  </>
                )}
              </div>
            )}
            {revising && available && (
              <Button link onClick={() => void capabilities.refetch()}>
                刷新配置
              </Button>
            )}
            {draft && !revising && (
              <Button
                link
                onClick={() => {
                  setStep('edit')
                  warn('')
                }}
              >
                <ArrowLeft size={15} />
                返回已有草稿
              </Button>
            )}
          </>
        ) : (
          <>
            {editing.detail && (
              <DesignRelation
                draft={editing}
                scope={scope}
                choose={choose}
                changeKey={(foreignKey, target) =>
                  update(
                    { ...editing, detail: { ...editing.detail!, foreignKey } },
                    target,
                    undefined,
                    'detail',
                  )
                }
              />
            )}
            <TenantOption
              enabled={multiTenant}
              detail={!!editing.detail}
              change={() => setMultiTenant(!multiTenant)}
            />
            <div className="design-meta">
              <label>
                表描述
                <input
                  className="native"
                  maxLength={60}
                  name="comments"
                  value={table.comments}
                  onChange={(e) => edit({ comments: e.target.value }, e.target)}
                />
              </label>
              <label>
                表名
                <input
                  className="native"
                  maxLength={64}
                  name="tableName"
                  value={table.tableName}
                  onChange={(e) => edit({ tableName: e.target.value }, e.target)}
                />
              </label>
            </div>
            <div className="design-heading">
              <strong>
                {editing.detail ? (scope === 'detail' ? '子表' : '主表') : ''}业务字段{' '}
                <span className="muted">{count} / 30</span>
              </strong>
              <div className="design-tools">
                {service?.relations && (
                  <Button link onClick={() => toggleDetail(editing)}>
                    {editing.detail ? '移除子表' : '添加子表'}
                  </Button>
                )}
                <Button link disabled={history.index <= 0} onClick={() => restore(-1)}>
                  <Undo2 size={15} />
                  撤销
                </Button>
                <Button
                  link
                  disabled={history.index >= history.entries.length - 1}
                  onClick={() => restore(1)}
                >
                  <Redo2 size={15} />
                  恢复
                </Button>
                <Button onClick={startRevision}>
                  <Sparkles size={15} />让 AI 修改
                </Button>
                <Button
                  disabled={count >= 30}
                  onClick={() => {
                    edit({ fields: [...table.fields, newField()] }, undefined, count)
                    locate(count)
                  }}
                >
                  <Plus size={15} />
                  新增字段
                </Button>
              </div>
            </div>
            <div className="design-grid design-titles" aria-hidden="true">
              <span>字段描述</span>
              <span>字段名</span>
              <span>类型</span>
              {Object.values(switches).map((title) => (
                <span key={title}>{title}</span>
              ))}
              <span>字典编号建议</span>
            </div>
            {table.fields.slice(page * size, (page + 1) * size).map((f, i) => {
              const index = page * size + i,
                prefix = '第 ' + (index + 1) + ' 行'
              return (
                <div className="design-grid design-row" data-field={index} key={index}>
                  <label>
                    <span>字段描述</span>
                    <input
                      aria-label={prefix + '字段描述'}
                      maxLength={60}
                      className="native"
                      data-control="label"
                      value={f.label}
                      onChange={(e) => change(index, { label: e.target.value }, e.target)}
                    />
                  </label>
                  <label>
                    <span>字段名</span>
                    <input
                      aria-label={prefix + '字段名'}
                      maxLength={64}
                      className="native"
                      data-control="name"
                      value={f.name}
                      onChange={(e) => change(index, { name: e.target.value }, e.target)}
                    />
                  </label>
                  <label>
                    <span>类型</span>
                    <select
                      className="native"
                      aria-label={prefix + '类型'}
                      data-control="type"
                      value={f.type}
                      onChange={(e) => change(index, { type: e.target.value as DraftField['type'] })}
                    >
                      {Object.entries(fieldTypes).map(([value, [label]]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {(Object.keys(switches) as (keyof typeof switches)[]).map((key) => (
                    <div key={key} className="design-switch">
                      <span>{switches[key]}</span>
                      <Toggle
                        label={prefix + switches[key]}
                        checked={f[key]}
                        change={() => change(index, { [key]: !f[key] })}
                      />
                    </div>
                  ))}
                  <div className="design-dict">
                    <label htmlFor={'design-code-' + index}>
                      <span>字典编号建议</span>
                    </label>
                    <div className="design-dict-line">
                      <input
                        className="native"
                        id={'design-code-' + index}
                        aria-label={prefix + '字典编号建议'}
                        maxLength={64}
                        placeholder={f.type === 'varchar' ? '可留空' : '不适用'}
                        disabled={f.type !== 'varchar'}
                        data-control="dictionary"
                        value={f.dictionary}
                        onChange={(e) => change(index, { dictionary: e.target.value }, e.target)}
                      />
                      {canMatch && f.type === 'varchar' && (
                        <button
                          type="button"
                          className="design-match"
                          aria-label={prefix + '智能字典'}
                          onClick={() => {
                            if (!f.label.trim() || !f.name.trim()) return warn('请先填写字段描述和字段名')
                            warn('')
                            dictionaryAt(index)
                          }}
                        >
                          匹配
                        </button>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="design-remove"
                    aria-label={prefix + '移除字段'}
                    title="移除字段"
                    onClick={async () => {
                      if (await confirm('确认移除字段 ' + (f.label || f.name || '未命名字段') + '？'))
                        edit({ fields: table.fields.filter((_, j) => j !== index) })
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              )
            })}
            {!count && <p className="muted">请至少添加一个业务字段</p>}
            {pages > 1 && (
              <div className="wizard-pager">
                <button
                  type="button"
                  title="上一页草稿"
                  disabled={!page}
                  onClick={() => turn((page - 1) * size)}
                >
                  <ChevronLeft size={16} />
                </button>
                <span>
                  {page + 1} / {pages}
                </span>
                <button
                  type="button"
                  title="下一页草稿"
                  disabled={page + 1 >= pages}
                  onClick={() => turn((page + 1) * size)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
            {missingHere.length > 0 && (
              <div className="design-heading">
                <span role="status">未找到可用字典项 · {missingHere.join('、')}</span>
                <Button
                  link
                  onClick={() =>
                    edit({
                      fields: table.fields.map((f) =>
                        missingHere.includes(f.dictionary) ? editField(f, { dictionary: '' }) : f,
                      ),
                    })
                  }
                >
                  改用文本输入
                </Button>
              </div>
            )}
            {lookups.some((q) => q.isError) && <p role="alert">字典查询失败，请手动核对编号</p>}
            <p className="design-hint">
              {editing.detail ? (
                <span role="status">
                  {service?.saveRelations
                    ? '主表 id 与子表关联字段均为 bigint，无需重复添加。保存只写入生成器定义和关联，不创建业务表'
                    : validated
                      ? '主子表校验通过，草稿尚未保存'
                      : '主表 id 与子表关联字段均为 bigint，不用重复添加。仅校验草稿，不保存或建表'}
                </span>
              ) : (
                <>
                  短文本可{canMatch ? '匹配已有字典' : '填写已有字典编号'}
                  {canMatch && canCreateDictionary && '或新建平台专用字典'}
                  。带入向导后可调整控件及校验规则，保存前不会建表
                </>
              )}
            </p>
          </>
        )}
      </fieldset>
      {pending && (
        <div className="design-heading" role="status">
          {revising ? '正在生成修改建议…' : '正在生成草稿…'}
          <Button link onClick={() => pending.abort()}>
            停止等待
          </Button>
        </div>
      )}
    </Panel>
  )
}

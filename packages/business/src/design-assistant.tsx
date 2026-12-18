import { useRef, useState } from 'react'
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
  type TableDraft,
} from './design-draft'
import {
  compareDrafts,
  emptyHistory,
  mergeDraft,
  recordDraft,
  switches,
  travel,
  type Change,
} from './design-revision'
import { DesignComparison } from './design-comparison'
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
}: {
  close: () => void
  apply: (value: Row) => void
}) {
  const { Panel, Button, Steps, Toggle, confirm } = useUI()
  const { busy, run } = useTask()
  const canMatch = useSession((s) => allowed(s.user, 'system_dict_select'))
  const canCreateDictionary = useSession((s) => allowed(s.user, 'system_dict_insert'))
  const [dictionaryIndex, dictionaryAt] = useState<number>()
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
  const size = useWide() ? 5 : 1
  const count = draft?.fields.length ?? 0
  const pages = Math.max(1, Math.ceil(count / size))
  const page = Math.min(pages - 1, Math.floor(offset / size))
  const editing = step !== 'describe' && draft
  const codes = [
    ...new Set(
      editing && !revising
        ? editing.fields.map((f) => f.dictionary).filter((c) => /^[a-z][a-z0-9_]{0,63}$/.test(c))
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
  const capabilities = useQuery({
    queryKey: ['design-capabilities'],
    queryFn: () =>
      call<{ localModel: boolean; remoteModel?: boolean; host?: string; model?: string; version?: number }>(
        endpoint + 'capabilities',
      ),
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

  function update(next: TableDraft, target?: EventTarget, prompt?: string) {
    warn('')
    const coalesce = !!target && typing.current === target
    typing.current = target ?? null
    setHistory((prev) => recordDraft(prev, { draft: next, instruction: prompt }, coalesce))
  }
  function change(index: number, patch: Partial<DraftField>, target?: EventTarget) {
    if (draft && !busy)
      update(
        { ...draft, fields: draft.fields.map((f, i) => (i === index ? editField(f, patch) : f)) },
        target,
      )
  }
  function restore(direction: -1 | 1) {
    typing.current = null
    warn('')
    setHistory((prev) => travel(prev, direction))
  }
  function returnToDraft() {
    preview(undefined)
    setStep('edit')
    warn('')
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLInputElement>('.design-meta input')?.focus(),
    )
  }
  function check(value: TableDraft) {
    const issue = draftIssue(value)
    if (!issue) return true
    if (issue.index !== undefined) locate(issue.index)
    warn(issue.message)
    return false
  }
  function startRevision() {
    if (!draft || !check(draft)) return
    warn('')
    setStep('revise')
    requestAnimationFrame(() => root.current?.querySelector('textarea')?.focus())
  }
  async function accept(base: TableDraft, proposals: Change[]) {
    if (!selected.size) return warn('请勾选需要采纳的变更')
    const next = mergeDraft(base, proposals, selected)
    const issue = draftIssue(next)
    if (issue) return warn(issue.message)
    const removals = proposals.filter((c) => c.kind === '删除' && selected.has(c.field.name))
    if (removals.length && !(await confirm('确认从草稿移除 ' + removals.length + ' 个字段？'))) return
    update(next, undefined, instruction.trim())
    const index = next.fields.findIndex((f) => selected.has(f.name))
    turn(Math.max(0, index))
    setInstruction('')
    returnToDraft()
  }
  function locate(index: number) {
    turn(index)
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLInputElement>('[data-field="' + index + '"] input')?.focus(),
    )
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
          if (missing.length || lookups.some((q) => q.isError))
            return warn('请先匹配可用字典，或清空编号改用文本输入')
          const checked = await call<TableDraft>(endpoint + 'validate', 'post', editing)
          apply(wizardValues(checked))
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
          select(new Set(proposals.filter((c) => c.kind !== '删除').map((c) => c.field.name)))
          preview(proposals)
          requestAnimationFrame(() =>
            root.current?.querySelector<HTMLInputElement>('[type=checkbox]')?.focus(),
          )
          return
        }
        if (text.trim().length < 2) {
          warn('请填写想管理的业务，例如开票记录')
          root.current?.querySelector('textarea')?.focus()
          return
        }
        if (draft && !(await confirm('重新生成将替换当前字段草稿，确认继续？'))) return
        waitForModel(controller)
        const result = await call<TableDraft>(
          endpoint + 'draft',
          'post',
          {
            description: text.trim(),
            mode: remote ? 'remote' : 'model',
            ...(remote ? { version: service?.version } : {}),
          },
          undefined,
          controller.signal,
        )
        if (controller.signal.aborted) return
        if (!Array.isArray(result?.fields) || !result.fields.length) throw Error('没有生成字段，请补充描述')
        update(result, undefined, text.trim())
        setInstruction('')
        turn(0)
        setStep('edit')
      } catch (e) {
        const message = e instanceof Error ? e.message : '请求失败，请重试'
        const row = message.match(/^第 (\d+) 行/)
        if (editing && !revising && row) locate(Number(row[1]) - 1)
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
      requestAnimationFrame(() => root.current?.querySelector('textarea')?.focus())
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
        field={editing.fields[dictionaryIndex]}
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
    edit: '确认带入向导',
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
              <strong>{editing && editing.comments}</strong>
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
                  ? '例如，增加已收金额和回款日期，发票号码改为必填'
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
                {Object.entries(examples).map(([label, value]) => (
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
                {remote ? (
                  <>
                    <strong>{service.model}</strong> · {service.host}
                    <br />
                    {revising
                      ? '点击预览后会将当前表名、表描述、字段配置和本次修改要求'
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
                        : '暂无可用模型，请联系管理员在「模型管理」中配置并启用模型'}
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
            <div className="design-meta">
              <label>
                表描述
                <input
                  className="native"
                  maxLength={60}
                  value={editing.comments}
                  onChange={(e) => update({ ...editing, comments: e.target.value }, e.target)}
                />
              </label>
              <label>
                表名
                <input
                  className="native"
                  maxLength={64}
                  value={editing.tableName}
                  onChange={(e) => update({ ...editing, tableName: e.target.value }, e.target)}
                />
              </label>
            </div>
            <div className="design-heading">
              <strong>
                业务字段 <span className="muted">{count} / 30</span>
              </strong>
              <div className="design-tools">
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
                    update({ ...editing, fields: [...editing.fields, newField()] })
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
            {editing.fields.slice(page * size, (page + 1) * size).map((f, i) => {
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
                      value={f.name}
                      onChange={(e) => change(index, { name: e.target.value }, e.target)}
                    />
                  </label>
                  <label>
                    <span>类型</span>
                    <select
                      className="native"
                      aria-label={prefix + '类型'}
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
                        update({ ...editing, fields: editing.fields.filter((_, j) => j !== index) })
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
            {missing.length > 0 && (
              <div className="design-heading">
                <span role="status">未找到可用字典项 · {missing.join('、')}</span>
                <Button
                  link
                  onClick={() =>
                    update({
                      ...editing,
                      fields: editing.fields.map((f) =>
                        missing.includes(f.dictionary) ? editField(f, { dictionary: '' }) : f,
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
              短文本可{canMatch ? '匹配已有字典' : '填写已有字典编号'}
              {canMatch && canCreateDictionary && '或新建租户字典'}
              。带入向导后可调整控件及校验规则，保存前不会建表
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

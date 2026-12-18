import { useRef, useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { ArrowLeft, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { call, gen, sys } from '@opsli/api'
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
import './design-assistant.css'

const examples = {
  发票管理: '我想管理公司的开票记录，帮我设计一张发票表',
  客户管理: '客户管理，包含客户名称（必填）、联系人、手机号、所属行业、跟进状态',
  商品管理: '商品管理，包含商品名称、商品编号（必填）、单价、库存、分类、备注（仅表单）',
  订单管理: '订单管理，包含订单号、客户名称、订单金额、下单时间、状态',
}
const switches = { required: '必填', query: '查询', inList: '列表', inForm: '表单' }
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
  const [text, describe] = useState('')
  const [pending, waitForModel] = useState<AbortController>()
  const [draft, setDraft] = useState<TableDraft>()
  const [review, showReview] = useState(false)
  const [offset, turn] = useState(0)
  const [error, warn] = useState('')
  const root = useRef<HTMLFieldSetElement>(null)
  const size = useWide() ? 5 : 1
  const count = draft?.fields.length ?? 0
  const pages = Math.max(1, Math.ceil(count / size))
  const page = Math.min(pages - 1, Math.floor(offset / size))
  const editing = review && draft
  const [suggestions, setSuggestions] = useState<string[]>([])
  const codes = [
    ...new Set(
      editing ? editing.fields.map((f) => f.dictionary).filter((c) => suggestions.includes(c)) : [],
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
  function update(next: TableDraft) {
    warn('')
    setDraft(next)
  }
  function change(index: number, patch: Partial<DraftField>) {
    if (draft && !busy)
      update({ ...draft, fields: draft.fields.map((f, i) => (i === index ? editField(f, patch) : f)) })
  }
  function locate(index: number) {
    turn(index)
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLInputElement>('[data-field="' + index + '"] input')?.focus(),
    )
  }
  function submit(selected = false) {
    void run(async () => {
      warn('')
      const controller = new AbortController()
      try {
        if (editing) {
          const issue = draftIssue(editing)
          if (issue) {
            if (issue.index !== undefined) locate(issue.index)
            warn(issue.message)
            return
          }
          const checked = await call<TableDraft>(endpoint + 'validate', 'post', editing)
          apply(wizardValues(checked))
          return
        }
        if (text.trim().length < 2) {
          warn('请填写想管理的业务，例如开票记录')
          root.current?.querySelector('textarea')?.focus()
          return
        }
        if (draft && !(await confirm('重新生成将替换当前字段草稿，确认继续？'))) return
        if (selected) waitForModel(controller)
        const result = await call<TableDraft>(
          endpoint + 'draft',
          'post',
          {
            description: text.trim(),
            mode: selected ? (remote ? 'remote' : 'model') : 'offline',
            ...(selected && remote ? { version: service?.version } : {}),
          },
          undefined,
          controller.signal,
        )
        if (controller.signal.aborted) return
        if (!Array.isArray(result?.fields) || !result.fields.length) throw Error('没有生成字段，请补充描述')
        setSuggestions(
          result.fields.map((f) => f.dictionary).filter((c) => /^[a-z][a-z0-9_]{0,63}$/.test(c)),
        )
        update(result)
        turn(0)
        showReview(true)
      } catch (e) {
        const message = e instanceof Error ? e.message : '请求失败，请重试'
        const row = message.match(/^第 (\d+) 行/)
        if (editing && row) locate(Number(row[1]) - 1)
        warn(controller.signal.aborted ? '已停止等待，保留原有输入' : message)
      } finally {
        waitForModel(undefined)
      }
    })
  }
  return (
    <Panel
      title="AI 业务设计助手"
      size="large"
      wide={!!editing}
      busy={busy}
      close={close}
      dirty={!!text || !!draft}
      save={() => submit()}
      action={editing ? '确认带入向导' : '离线生成'}
      back={
        editing
          ? () => {
              showReview(false)
              warn('')
            }
          : undefined
      }
    >
      <fieldset className="design-assistant" ref={root} disabled={busy} aria-busy={busy}>
        <div className="wizard-steps">
          <Steps current={editing ? 1 : 0} items={['描述需求', '编辑草稿']} />
        </div>
        {error && (
          <p role="alert" className="danger-text">
            {error}
          </p>
        )}
        {!editing ? (
          <>
            <div className="design-heading">
              <label htmlFor="design-text">业务需求</label>
              <span className="muted">{text.length} / 1000</span>
            </div>
            <textarea
              className="native"
              id="design-text"
              maxLength={1000}
              value={text}
              placeholder="例如，我想管理开票记录，帮我设计一张发票表"
              onChange={(e) => {
                describe(e.target.value)
                warn('')
              }}
            />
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
            {(remote || service?.localModel) && (
              <div className="design-mode">
                <div>
                  <strong>{remote ? `远程目标 ${service.host} · ${service.model}` : '本机模型'}</strong>
                  <p>
                    {remote
                      ? '点击远程生成会把本次需求发送给该服务，可能计费，请勿输入敏感信息'
                      : '点击本机生成后，模型会根据业务目标设计字段'}
                  </p>
                </div>
                <Button primary disabled={busy} onClick={() => submit(true)}>
                  {remote ? '远程生成' : '本机生成'}
                </Button>
              </div>
            )}
            <p className="design-hint">
              {capabilities.isError ? '模型配置加载失败。' : ''}
              离线生成使用内置规则，不调用模型。草稿可编辑，确认前不会建表
            </p>
            {draft && (
              <Button
                link
                onClick={() => {
                  showReview(true)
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
                  onChange={(e) => update({ ...editing, comments: e.target.value })}
                />
              </label>
              <label>
                表名
                <input
                  className="native"
                  maxLength={64}
                  value={editing.tableName}
                  onChange={(e) => update({ ...editing, tableName: e.target.value })}
                />
              </label>
            </div>
            <div className="design-heading">
              <strong>
                业务字段 <span className="muted">{count} / 30</span>
              </strong>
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
                      onChange={(e) => change(index, { label: e.target.value })}
                    />
                  </label>
                  <label>
                    <span>字段名</span>
                    <input
                      aria-label={prefix + '字段名'}
                      maxLength={64}
                      className="native"
                      value={f.name}
                      onChange={(e) => change(index, { name: e.target.value })}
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
                  <label className="design-dict">
                    <span>字典编号建议</span>
                    <input
                      className="native"
                      aria-label={prefix + '字典编号建议'}
                      maxLength={64}
                      placeholder={f.type === 'varchar' ? '可留空' : '不适用'}
                      disabled={f.type !== 'varchar'}
                      value={f.dictionary}
                      onChange={(e) => change(index, { dictionary: e.target.value })}
                    />
                  </label>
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
                        missing.includes(f.dictionary) ? { ...f, dictionary: '' } : f,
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
              请核对已有字典编号，不使用可留空。带入向导后自动补齐系统字段，点击保存前不会写入数据库
            </p>
          </>
        )}
      </fieldset>
      {pending && (
        <div className="design-heading" role="status">
          正在等待{remote ? '远程' : '本机'}模型返回草稿…
          <Button link onClick={() => pending.abort()}>
            停止等待
          </Button>
        </div>
      )}
    </Panel>
  )
}

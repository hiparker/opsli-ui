import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { call, gen } from '@opsli/api'
import { allowed, cache, useSession } from '@opsli/core'
import type { Choice } from '@opsli/shared'
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { useUI, useDict, useTask, useWide } from './ui'
import { suggestOptions, optionIssue, type DraftField } from './design-draft'

type Match = { code: string; name: string; shared: boolean; rank: number }
const api = gen + 'design/dictionary/'

export function DesignDictionary({
  field,
  close,
  link,
}: {
  field: DraftField
  close: () => void
  link: (code: string) => void
}) {
  const user = useSession((s) => s.user)
  const canCreate = allowed(user, 'system_dict_insert')
  const { Panel, Button, confirm } = useUI()
  const { busy, run } = useTask()
  const initialCode = field.dictionary || field.name
  const [code, setCode] = useState(initialCode.replace(/^tdict_/, '').slice(0, 58))
  const [name, setName] = useState(field.label)
  const [options, setOptions] = useState(() => suggestOptions(field))
  const [creating, create] = useState(false)
  const [search, searchFor] = useState('')
  const [keyword, setKeyword] = useState('')
  const [choice, choose] = useState('')
  const [dirty, mark] = useState(false)
  const [error, warn] = useState('')
  const [offset, turn] = useState(0)
  const size = useWide() ? 5 : 4
  const query = useQuery({
    queryKey: ['design-matches', initialCode, field.label, search],
    queryFn: () => call<Match[]>(api + 'matches', 'get', { code: initialCode, label: field.label, search }),
    gcTime: 0,
    retry: false,
    enabled: !creating,
  })
  const matches = query.data || []
  const selected = matches.find((m) => m.code === choice) || matches[0]
  const lookup = useDict(!creating ? selected?.code : undefined)
  const rows = creating ? options : lookup.data || []
  const pages = Math.ceil(rows.length / size)
  const page = Math.max(0, Math.min(pages - 1, Math.floor(offset / size)))
  function edit(next: Choice[]) {
    mark(true)
    warn('')
    setOptions(next)
  }
  function searchMatches() {
    const term = keyword.trim()
    choose('')
    turn(0)
    if (term === search) void query.refetch()
    else searchFor(term)
  }
  function save() {
    void run(async () => {
      if (!creating) {
        if (selected && lookup.data?.length && !lookup.isError && !query.isError) {
          if (dirty && !(await confirm('关联已有字典，放弃尚未创建的选项？'))) return
          cache.setQueryData(
            ['design-dictionary', selected.code],
            lookup.data.map((o) => ({ dictName: o.label, dictValue: o.value })),
          )
          link(selected.code)
        }
        return
      }
      const issue = optionIssue(code, name, options)
      if (issue) return warn(issue)
      if (
        !canCreate ||
        !(await confirm(
          '在当前租户创建「' +
            name +
            '」及 ' +
            options.length +
            ' 个选项并关联？创建后立即保存，撤销草稿不会删除字典',
        ))
      )
        return
      try {
        const result = await call<Match>(api + 'create', 'post', { code, name, options })
        cache.setQueryData(['dict', result.code], options)
        cache.setQueryData(
          ['design-dictionary', result.code],
          options.map((o) => ({ dictName: o.label, dictValue: o.value })),
        )
        link(result.code)
      } catch (e) {
        warn(e instanceof Error ? e.message : '创建失败，请重新匹配')
      }
    })
  }
  return (
    <Panel
      title={'智能字典 · ' + field.label}
      size="large"
      close={close}
      dirty={dirty}
      busy={busy}
      footer={
        <div className="step-footer">
          <Button
            disabled={busy}
            onClick={async () => {
              if (!dirty || (await confirm('放弃尚未创建的选项？'))) close()
            }}
          >
            返回草稿
          </Button>
          <Button
            primary
            busy={busy}
            disabled={
              !creating &&
              (!selected ||
                !lookup.data?.length ||
                query.isFetching ||
                query.isError ||
                lookup.isError ||
                lookup.isFetching)
            }
            onClick={save}
          >
            {creating ? '创建并关联' : '关联所选'}
          </Button>
        </div>
      }
    >
      <fieldset className="design-assistant" disabled={busy}>
        <div className="design-heading">
          <strong>{creating ? '新建租户字典' : '匹配已有字典'}</strong>
          {canCreate && (
            <Button
              link
              onClick={() => {
                create(!creating)
                warn('')
                turn(0)
              }}
            >
              {creating ? '返回匹配' : '新建字典'}
            </Button>
          )}
        </div>
        {error && (
          <p className="danger-text" role="alert">
            {error}
          </p>
        )}
        {creating ? (
          <>
            <div className="design-meta">
              <label>
                字典名称
                <input
                  className="native"
                  maxLength={60}
                  value={name}
                  onChange={(e) => {
                    mark(true)
                    warn('')
                    setName(e.target.value)
                  }}
                />
              </label>
              <label>
                字典编号
                <input
                  className="native"
                  maxLength={58}
                  value={code}
                  onChange={(e) => {
                    mark(true)
                    warn('')
                    setCode(e.target.value)
                  }}
                />
              </label>
            </div>
            <div className="design-heading">
              <strong>
                {field.options?.length ? '模型建议' : '字典选项'} · {options.length} / 20
              </strong>
              <Button
                disabled={options.length >= 20}
                onClick={() => {
                  turn(options.length)
                  edit([...options, { label: '', value: '' }])
                }}
              >
                <Plus size={14} />
                添加选项
              </Button>
            </div>
            <div className="design-option design-titles">
              <span>显示名称</span>
              <span>存储值</span>
            </div>
          </>
        ) : (
          <>
            <div className="design-search">
              <input
                className="native"
                type="search"
                aria-label="搜索字典"
                placeholder="按字典名称或编号搜索"
                maxLength={60}
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    searchMatches()
                  }
                }}
              />
              <Button onClick={searchMatches}>搜索</Button>
            </div>
            {query.isFetching ? (
              <p role="status">正在匹配…</p>
            ) : query.isError ? (
              <p role="alert">匹配失败，请检查权限和数据库升级状态后重新搜索</p>
            ) : !selected ? (
              <p role="status">
                没有匹配项{canCreate ? '，可以新建字典' : '，请联系有字典新增权限的管理员'}
              </p>
            ) : (
              <>
                <label>
                  候选字典
                  <select
                    className="native"
                    value={selected.code}
                    onChange={(e) => {
                      choose(e.target.value)
                      turn(0)
                    }}
                  >
                    {matches.map((m) => (
                      <option key={m.code} value={m.code}>
                        {m.name} · {m.code} · {m.shared ? '共享' : '当前租户'} ·{' '}
                        {['编号匹配', '名称匹配', '常用字典', '相似'][m.rank]}
                      </option>
                    ))}
                  </select>
                </label>
                {lookup.isError ? (
                  <p role="alert">
                    选项读取失败{' '}
                    <Button link onClick={() => void lookup.refetch()}>
                      重试
                    </Button>
                  </p>
                ) : (
                  <p className="design-hint">
                    {lookup.isFetching
                      ? '正在加载…'
                      : rows.length
                        ? '共 ' + rows.length + ' 项，请核对名称和存储值'
                        : '暂无可用选项'}
                  </p>
                )}
              </>
            )}
          </>
        )}
        {rows.slice(page * size, (page + 1) * size).map((row, i) => {
          const index = page * size + i
          return (
            <div className="design-option" key={index}>
              {creating ? (
                <>
                  {(['label', 'value'] as const).map((key) => (
                    <input
                      className="native"
                      key={key}
                      aria-label={'选项 ' + (index + 1) + (key === 'label' ? ' 名称' : ' 值')}
                      maxLength={key === 'label' ? 60 : 40}
                      value={row[key]}
                      placeholder={key === 'label' ? '显示名称' : '存储值'}
                      onChange={(e) =>
                        edit(options.map((o, j) => (j === index ? { ...o, [key]: e.target.value } : o)))
                      }
                    />
                  ))}
                  <button
                    className="design-remove"
                    type="button"
                    disabled={options.length <= 2}
                    aria-label={'删除选项 ' + (index + 1)}
                    onClick={() => edit(options.filter((_, j) => j !== index))}
                  >
                    <Trash2 size={15} />
                  </button>
                </>
              ) : (
                <>
                  <span>{row.label}</span>
                  <code>{row.value}</code>
                </>
              )}
            </div>
          )
        })}
        {pages > 1 && (
          <div className="wizard-pager">
            <button
              type="button"
              title="上一页选项"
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
              title="下一页选项"
              disabled={page + 1 >= pages}
              onClick={() => turn((page + 1) * size)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
        <p className="design-hint">
          {creating
            ? '实际编号为 tdict_' + code + '，仅当前租户可用。名称和值不能重复，保存前请核对建议选项。'
            : '关联仅修改当前草稿。'}
          匹配与创建不调用模型
        </p>
      </fieldset>
    </Panel>
  )
}

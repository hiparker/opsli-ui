import { useState } from 'react'
import {
  Pin,
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Trash2,
  Pencil,
  BookmarkPlus,
  Repeat2,
} from 'lucide-react'
import type { Field, Row } from '@opsli/shared'
import { useUI } from './ui'
import {
  arrange,
  maxFilters,
  restore,
  reversedRange,
  snapshot,
  type Layout,
  type SavedFilter,
} from './list-preferences'

export function Pages({
  page,
  count,
  change,
}: {
  page: number
  count: number
  change: (page: number) => void
}) {
  if (count < 2) return null
  return (
    <div className="pref-pages">
      <button type="button" aria-label="上一页" disabled={!page} onClick={() => change(page - 1)}>
        <ChevronLeft size={16} />
      </button>
      <span>
        {page + 1} / {count}
      </span>
      <button
        type="button"
        aria-label="下一页"
        disabled={page >= count - 1}
        onClick={() => change(page + 1)}
      >
        <ChevronRight size={16} />
      </button>
    </div>
  )
}

export function ColumnEditor({
  fields,
  pinned,
  layout,
  save,
  close,
}: {
  fields: Field[]
  pinned?: string
  layout: Layout
  save: (v: Layout) => void
  close: () => void
}) {
  const { Panel } = useUI()
  const [draft, set] = useState(layout)
  const [page, turn] = useState(0)
  const { ordered, hidden } = arrange(fields, draft, pinned)
  const frozen = ordered
    .filter((f) => draft.frozen?.includes(f.key) && !hidden.includes(f.key))
    .map((f) => f.key)
  const size = 6
  function move(i: number, step: number) {
    const order = ordered.map((f) => f.key)
    order.splice(i + step, 0, ...order.splice(i, 1))
    set({
      ...draft,
      hidden,
      order,
      ...(frozen.length ? { frozen: order.filter((key) => frozen.includes(key)) } : {}),
    })
    turn(Math.floor((i + step) / size))
  }
  return (
    <Panel
      size="small"
      title="列设置"
      dirty={JSON.stringify(layout) !== JSON.stringify(draft)}
      close={close}
      save={() => {
        save(draft)
        close()
      }}
    >
      <div className="pref-bar">
        <span>
          显示 {fields.length - hidden.length} / {fields.length} 列
        </span>
        <button
          type="button"
          onClick={() => {
            set({ hidden: [] })
            turn(0)
          }}
        >
          <RotateCcw size={14} />
          恢复默认
        </button>
      </div>
      {ordered.slice(page * size, page * size + size).map(({ key, label }, idx) => {
        const i = page * size + idx,
          fixed = key === pinned,
          locked = frozen.includes(key),
          visible = !hidden.includes(key),
          sameGroup = (index: number) => ordered[index] && frozen.includes(ordered[index].key) === locked
        return (
          <div className="pref-row" key={key}>
            <label>
              <input
                type="checkbox"
                checked={visible}
                disabled={fixed || (visible && hidden.length === fields.length - 1)}
                onChange={() =>
                  set({
                    ...draft,
                    ...(locked ? { frozen: frozen.filter((v) => v !== key) } : {}),
                    hidden: visible ? [...hidden, key] : hidden.filter((v) => v !== key),
                  })
                }
              />
              <span>{label}</span>
            </label>
            <button
              type="button"
              title={locked ? '取消左侧固定' : '固定到左侧，最多两列'}
              aria-label={'固定' + label}
              aria-pressed={locked}
              disabled={
                !visible ||
                (!locked && frozen.length >= 2) ||
                (!!pinned && !fixed && !frozen.includes(pinned))
              }
              onClick={() => {
                const next = locked ? (fixed ? [] : frozen.filter((v) => v !== key)) : [...frozen, key]
                set({ ...draft, frozen: next })
                if (!locked) turn(0)
              }}
            >
              <Pin size={15} fill={locked ? 'currentColor' : 'none'} />
            </button>
            {fixed ? (
              <small>固定首列</small>
            ) : (
              <>
                <button
                  type="button"
                  aria-label={'上移' + label}
                  disabled={i <= (pinned ? 1 : 0) || !sameGroup(i - 1)}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp size={16} />
                </button>
                <button
                  type="button"
                  aria-label={'下移' + label}
                  disabled={i === fields.length - 1 || !sameGroup(i + 1)}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown size={16} />
                </button>
              </>
            )}
          </div>
        )
      })}
      <Pages page={page} count={Math.ceil(fields.length / size)} change={turn} />
    </Panel>
  )
}

export function FilterEditor({
  fields,
  draft,
  items,
  update,
  adjust,
  apply,
  close,
}: {
  fields: Field[]
  draft: Row
  items: SavedFilter[]
  update: (items: SavedFilter[]) => void
  adjust?: (item: SavedFilter) => void
  apply: (values: Row) => void
  close: () => void
}) {
  const { Panel, Button, confirm } = useUI()
  const [editing, edit] = useState<string>()
  const [input, type] = useState('')
  const [error, warn] = useState('')
  const [page, turn] = useState(0)
  const size = 4,
    start = page * size
  const current = snapshot(fields, draft)
  const issue = !current
    ? '当前条件已失效，请重新选择'
    : reversedRange(fields, current)
      ? '开始时间不能晚于结束时间'
      : !Object.keys(current).length
        ? '请先填写筛选条件'
        : ''
  function write() {
    const name = input.trim()
    if (!name) return warn('请填写方案名称')
    if (items.some((item) => item.name === name && name !== editing)) return warn('方案名称已存在')
    if (editing) {
      update(items.map((item) => (item.name === editing ? { ...item, name } : item)))
    } else {
      if (issue || !current) return warn(issue)
      if (items.length >= maxFilters) return warn('最多保存 10 个方案，请先删除旧方案')
      update([{ name, values: current }, ...items])
      turn(0)
    }
    rename()
  }
  function rename(name?: string) {
    edit(name)
    type(name || '')
    warn('')
  }
  return (
    <Panel title="常用筛选" close={close} dirty={input !== (editing || '')}>
      <div className="pref-bar">
        <span>{editing ? '修改方案名称' : '保存当前填写的条件'}</span>
        <span>
          {items.length} / {maxFilters}
        </span>
      </div>
      <form
        className="pref-name"
        onSubmit={(e) => {
          e.preventDefault()
          write()
        }}
      >
        <input
          aria-label="方案名称"
          placeholder="方案名称"
          maxLength={24}
          value={input}
          onChange={(e) => {
            type(e.target.value)
            warn('')
          }}
        />
        {editing && <Button onClick={() => rename()}>取消</Button>}
        <Button primary submit>
          {editing ? (
            '重命名'
          ) : (
            <>
              <BookmarkPlus size={15} />
              保存方案
            </>
          )}
        </Button>
      </form>
      {error ? (
        <div className="pref-error" role="alert">
          {error}
        </div>
      ) : (
        <p className="pref-note">仅保存在当前浏览器，请勿保存敏感信息</p>
      )}
      {!items.length && <div className="pref-empty">暂无筛选方案</div>}
      {items.slice(start, start + size).map(({ name, values }) => {
        const valid = restore(fields, values)
        const summary = valid
          ? fields
              .filter((f) => Object.hasOwn(valid, f.key))
              .map((f) => {
                const value = valid[f.key]
                const display = (v: unknown) =>
                  f.choices?.find((c) => c.value === String(v))?.label.trim() || String(v)
                return (
                  f.label +
                  ' ' +
                  (Array.isArray(value) ? '(' + value.map(display).join(' 或 ') + ')' : display(value))
                )
              })
              .join(fields.some((f) => f.alternatives) ? ' 且 ' : ' · ')
          : '条件已失效，请更新或删除'
        return (
          <div className="pref-row" key={name}>
            <button
              className="pref-use"
              type="button"
              aria-label={'应用' + name}
              title={summary}
              disabled={!valid || !!editing || !!input}
              onClick={() => {
                if (valid) {
                  apply(valid)
                  close()
                }
              }}
            >
              <b>{name}</b>
              <small>{summary}</small>
            </button>
            {adjust && (
              <button
                type="button"
                aria-label={'调整' + name}
                title="调整条件后查询"
                disabled={!valid || !!editing || !!input}
                onClick={() => valid && adjust({ name, values: valid })}
              >
                调整
              </button>
            )}
            <button
              type="button"
              aria-label={'更新' + name}
              title="用当前条件更新"
              disabled={!!editing || !!input}
              onClick={async () => {
                if (issue || !current) return warn(issue)
                if (await confirm('用当前条件覆盖「' + name + '」？')) {
                  update(items.map((v) => (v.name === name ? { name, values: current } : v)))
                  warn('')
                }
              }}
            >
              <Repeat2 size={16} />
            </button>
            <button
              type="button"
              aria-label={'重命名' + name}
              title="重命名"
              disabled={!!editing || !!input}
              onClick={() => rename(name)}
            >
              <Pencil size={15} />
            </button>
            <button
              type="button"
              className="pref-delete"
              aria-label={'删除' + name}
              title="删除"
              disabled={!!editing || !!input}
              onClick={async () => {
                if (await confirm('删除筛选方案「' + name + '」？')) {
                  update(items.filter((v) => v.name !== name))
                  if (start && start === items.length - 1) turn(page - 1)
                  warn('')
                }
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        )
      })}
      <Pages page={page} count={Math.ceil(items.length / size)} change={turn} />
    </Panel>
  )
}

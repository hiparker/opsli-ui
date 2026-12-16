import { useState } from 'react'
import { Check, ChevronRight, Plus, Search, Trash2, ArrowDownUp } from 'lucide-react'
import { notify } from '@opsli/core'
import { type Row, parseFields, validate } from '@opsli/shared'
import { useUI, Fields, Pick, State } from '../ui'
import { useGridFrame } from '../table-tools'
import { DownloadButton } from './tools'
const topics = [
  '设计系统更新说明',
  '移动端适配指南',
  '用户权限配置清单',
  '开发环境搭建',
  '表格交互改进',
  '接口联调记录',
  '业务模块发布计划',
  '新成员使用指南',
  '主题与品牌色设置',
  '登录与账号安全',
  '代码生成器入门',
  '组织数据维护',
]
const authors = ['陈雨', '方明', '周林', '李佳']
const statuses = ['草稿', '已发布', '已归档']
const options = (labels: string[]) => labels.map((value) => ({ value, label: value }))
const columns = [
  ...parseFields('title!:文章标题 author!:作者'),
  { key: 'status', label: '状态', choices: options(statuses), required: true },
]
const seed = topics.map((title, i) => ({
  title,
  id: String(i + 1),
  author: authors[i % 4],
  status: statuses[(i + 1) % 3],
  views: (i * 2309 + 1265) % 8700,
}))
export function Articles({ inline }: { inline: boolean }) {
  const { Grid, Panel, Button, Pager, confirm } = useUI()
  const [grid, width] = useGridFrame()
  const actionsWidth = width && width < 520 ? 108 : 134
  const titleWidth = width
    ? Math.max(120, Math.min(248, width - actionsWidth - (inline ? 0 : 44) - 2))
    : 248
  const [rows, change] = useState<Row[]>(seed),
    [draft, edit] = useState<Row>(),
    [selected, select] = useState<string[]>([]),
    [q, search] = useState(''),
    [status, filter] = useState(''),
    [dir, flip] = useState(0),
    [page, go] = useState(1),
    [size, limit] = useState(10)
  const results = rows.filter(
    (r) =>
      (!status || status === r.status) &&
      [r.title, r.author].join(' ').toLowerCase().includes(q.toLowerCase().trim()),
  )
  if (dir) results.sort((a, b) => dir * (a.views - b.views))
  const current = Math.min(page, Math.max(1, Math.ceil(results.length / size)))
  const list = results.slice((current - 1) * size, current * size)
  const cancel = () => edit(undefined)
  function save() {
    if (!draft) return
    const err = validate(columns, draft)
    if (err) return notify(err, true)
    const value = { ...draft, title: draft.title.trim(), author: draft.author.trim() }
    if (!value.title || !value.author) return notify('请填写标题和作者', true)
    change(
      draft.id
        ? rows.map((r) => (r.id === draft.id ? value : r))
        : [{ ...value, id: crypto.randomUUID(), views: 0 }, ...rows],
    )
    if (!draft.id) {
      go(1)
      filter('')
      search('')
      flip(0)
    }
    cancel()
    select([])
    notify('已保存到当前示例')
  }
  async function remove(ids: string[]) {
    if (await confirm('确认删除所选的 ' + ids.length + ' 篇文章？')) {
      change(rows.filter((r) => !ids.includes(r.id)))
      select([])
      notify('已删除，重置示例可恢复')
    }
  }
  const field = (key: string) => (r: Row) =>
    inline && draft && draft.id === r.id ? (
      key === 'status' ? (
        <Pick
          items={options(statuses)}
          label="状态"
          value={draft.status}
          onChange={(status) => edit({ ...draft, status })}
        />
      ) : (
        <input
          aria-label={key === 'title' ? '文章标题' : '作者'}
          className="native"
          autoFocus={key === 'title'}
          value={draft[key]}
          onChange={(e) => edit({ ...draft, [key]: e.target.value })}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape') cancel()
            if (e.key === 'Enter') save()
          }}
        />
      )
    ) : key === 'status' ? (
      <span className={'lab-state stage' + statuses.indexOf(r[key])}>{r[key]}</span>
    ) : (
      <span title={r[key]} className="cell-text">
        {r[key]}
      </span>
    )
  return (
    <>
      <div className="lab-bar">
        <label className="lab-search">
          <Search size={16} />
          <input
            aria-label="查找文章"
            disabled={!!draft}
            placeholder="搜索标题或作者"
            value={q}
            onChange={(e) => {
              search(e.target.value)
              go(1)
              select([])
            }}
          />
        </label>
        {!inline && (
          <div style={{ width: 145 }}>
            <Pick
              label="全部状态"
              items={options(statuses)}
              value={status}
              onChange={(v) => {
                filter(v)
                go(1)
                select([])
              }}
            />
          </div>
        )}
        <span className="muted">{results.length} 篇文章</span>
        <div className="flex lab-right">
          {!inline && (
            <Button danger disabled={!selected.length} onClick={() => remove(selected)}>
              <Trash2 size={15} />
              批量删除{selected.length ? ' (' + selected.length + ')' : ''}
            </Button>
          )}
          <Button
            primary
            disabled={!!draft}
            onClick={() => edit({ title: '', author: '', status: statuses[0] })}
          >
            <Plus size={16} />
            新增文章
          </Button>
        </div>
      </div>
      <div ref={grid} className="grid-frame">
        <Grid
          loading={false}
          rows={list}
          select={inline ? undefined : select}
          selected={selected}
          cols={[
            { key: 'title', title: '文章标题', width: titleWidth, render: field('title') },
            { key: 'author', title: '作者', width: 119, render: field('author') },
            { key: 'status', title: '状态', width: 144, render: field('status') },
            {
              key: 'views',
              title: (
                <button
                  className="sort-label"
                  disabled={!!draft}
                  onClick={() => {
                    flip(dir === 0 ? -1 : dir === -1 ? 1 : 0)
                    go(1)
                    select([])
                  }}
                >
                  阅读量{dir ? dir < 0 ? ' ↓' : ' ↑' : <ArrowDownUp size={14} />}
                </button>
              ),
              width: 114,
              render: (r) => r.views.toLocaleString(),
            },
            {
              key: 'actions',
              title: '操作',
              width: actionsWidth,
              render: (r) => (
                <div className="row-actions">
                  {draft?.id === r.id ? (
                    <>
                      <button onClick={save}>保存</button>
                      <button onClick={cancel}>取消</button>
                    </>
                  ) : (
                    <>
                      <button disabled={!!draft} onClick={() => edit({ ...r })}>
                        编辑
                      </button>
                      <button disabled={!!draft} className="danger-text" onClick={() => remove([r.id])}>
                        删除
                      </button>
                    </>
                  )}
                </div>
              ),
            },
          ]}
        />
      </div>
      <div className="lab-bar">
        <DownloadButton text={JSON.stringify(results, null, 2)} name="articles.json" />
        {!draft && (
          <div className="lab-right">
            <Pager
              page={current}
              size={size}
              total={results.length}
              change={(p, s) => {
                go(p)
                limit(s)
                select([])
              }}
            />
          </div>
        )}
      </div>
      {draft && (!inline || !draft.id) && (
        <Panel
          size="small"
          title={draft.id ? '编辑文章' : '新增文章'}
          dirty={columns.some(({ key }) => {
            const original: Row = rows.find((r) => r.id === draft.id) ?? {
              title: '',
              author: '',
              status: statuses[0],
            }
            return draft[key] !== original[key]
          })}
          save={save}
          close={cancel}
        >
          <Fields fields={columns} row={draft} set={edit} />
        </Panel>
      )}
    </>
  )
}
const groups = [
  ['产品研发', '产品设计', '前端开发', '后端开发', '质量保障'],
  ['市场运营', '内容运营', '渠道推广', '客户成功'],
  ['综合管理', '行政事务', '人力资源'],
]
export function Cities() {
  const [ids, set] = useState(['产品设计', '前端开发']),
    [closed, fold] = useState<string[]>([]),
    [term, query] = useState('')
  const { Button } = useUI()
  function toggle(keys: string[]) {
    set(
      keys.every((k) => ids.includes(k))
        ? ids.filter((k) => !keys.includes(k))
        : [...new Set([...ids, ...keys])],
    )
  }
  const filtered = groups
    .map(([g, ...kids]) => [g, ...kids.filter((k) => g.includes(term) || k.includes(term))])
    .filter((x) => x.length > 1)
  return (
    <div className="lab-split">
      <section>
        <div className="lab-bar">
          <label className="lab-search">
            <Search size={16} />
            <input placeholder="搜索部门" value={term} onChange={(e) => query(e.target.value)} />
          </label>
          <Button onClick={() => fold(closed.length ? [] : groups.map((x) => x[0]))}>
            {closed.length ? '全部展开' : '全部收起'}
          </Button>
        </div>
        {!filtered.length && <State />}
        {filtered.map(([group, ...children]) => {
          const picked = children.filter((k) => ids.includes(k)).length
          return (
            <div key={group} className="lab-branch">
              <div className="flex">
                <button
                  aria-label={group}
                  aria-expanded={!closed.includes(group)}
                  onClick={() =>
                    fold(closed.includes(group) ? closed.filter((x) => x !== group) : [...closed, group])
                  }
                >
                  <ChevronRight size={16} />
                </button>
                <label>
                  <input
                    type="checkbox"
                    ref={(el) => {
                      if (el) el.indeterminate = picked > 0 && picked < children.length
                    }}
                    checked={picked === children.length}
                    onChange={() => toggle(children)}
                  />{' '}
                  {group}
                </label>
              </div>
              {!closed.includes(group) &&
                children.map((k) => (
                  <label key={k}>
                    <input type="checkbox" checked={ids.includes(k)} onChange={() => toggle([k])} /> {k}
                  </label>
                ))}
            </div>
          )
        })}
      </section>
      <section>
        <div className="between">
          <h2>已选部门 · {ids.length}</h2>
          <Button link disabled={!ids.length} onClick={() => set([])}>
            清空
          </Button>
        </div>
        {!ids.length ? (
          <State />
        ) : (
          ids.map((k) => (
            <div className="option" key={k}>
              <span>
                <Check size={14} /> {k}
              </span>
              <Button link onClick={() => toggle([k])}>
                移除
              </Button>
            </div>
          ))
        )}
      </section>
    </div>
  )
}
export function ActivityForm() {
  const { Button, Toggle } = useUI()
  const [draft, set] = useState<Row>({}),
    [errors, mark] = useState<Record<string, string>>({}),
    [saved, save] = useState<Row>()
  const fields = [
    ...parseFields('name!:活动名称'),
    {
      key: 'region',
      label: '活动区域',
      choices: options(['北京', '上海', '深圳', '杭州']),
      required: true,
    },
    ...parseFields('date!:活动日期:date'),
    {
      key: 'event',
      label: '活动性质',
      kind: 'multi',
      choices: options(['线上活动', '线下主题', '品牌推广', '联合发布']),
      required: true,
    },
    ...parseFields('desc!:活动说明:textarea'),
  ]
  return (
    <div className="lab-split">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const bad = Object.fromEntries(
            fields.map((f) => [f.key, validate([f], draft)]).filter((x) => x[1]),
          )
          mark(bad)
          if (Object.keys(bad).length) {
            const node = e.currentTarget
            requestAnimationFrame(() =>
              node.querySelector<HTMLInputElement>('.invalid input,.invalid textarea')?.focus(),
            )
            return
          }
          save(draft)
          notify('活动已保存到本地示例')
        }}
      >
        <Fields
          fields={fields}
          row={draft}
          set={(v) => {
            set(v)
            mark({})
          }}
          errors={errors}
        />
        <div className="option">
          即时配送
          <Toggle
            checked={!!draft.delivery}
            label="即时配送"
            change={() => set({ ...draft, delivery: !draft.delivery })}
          />
        </div>
        <div className="lab-bar">
          <Button primary submit>
            提交活动
          </Button>
          <Button
            onClick={() => {
              set({
                name: '春季设计分享会',
                region: '杭州',
                date: '2027-03-12',
                event: '线下主题',
                desc: '交流设计规范和无障碍实践',
                delivery: true,
              })
              mark({})
            }}
          >
            填入示例
          </Button>
        </div>
      </form>
      <section>
        <h2>{saved === draft ? '活动已保存' : '活动预览'}</h2>
        <h3>{draft.name || '未命名活动'}</h3>
        {fields.slice(1).map((f) => (
          <div key={f.key} className="option">
            <span className="muted">{f.label}</span>
            <span>{draft[f.key] || '—'}</span>
          </div>
        ))}
        <p className="muted">{draft.delivery ? '即时配送' : '无需配送'}</p>
      </section>
    </div>
  )
}

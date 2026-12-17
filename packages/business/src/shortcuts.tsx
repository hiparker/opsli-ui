import { useContext, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Plus,
  RotateCcw,
  Settings2,
  Star,
  X,
  Search,
  Folder,
  Users,
  Shield,
  Code2,
  FileText,
  Building2,
  BookOpen,
  Settings,
  Activity,
  Database,
  ListTree,
  MapPin,
} from 'lucide-react'
import { Workbench, shortcutLimit, type Entry } from './workbench'
import { menuIcons } from './icons'
import { lookup } from './resources'
import { useUI } from './ui'

const icons: typeof menuIcons = {
  user: Users,
  tenant: Building2,
  area: MapPin,
  role: Shield,
  org: Building2,
  menu: ListTree,
  dict: BookOpen,
  options: Settings,
  set: Settings,
  operationLogs: FileText,
  loginLogs: FileText,
  monitor: Activity,
  table: Database,
  template: Code2,
}

function EntryLabel({ entry }: { entry: Entry }) {
  const key = lookup(entry.key)
  const Icon = Object.hasOwn(icons, key)
    ? icons[key]
    : entry.icon && Object.hasOwn(menuIcons, entry.icon)
      ? menuIcons[entry.icon]
      : Folder
  return (
    <>
      <span className="shortcut-icon">
        <Icon size={18} />
      </span>
      <span className="shortcut-text">
        <b title={entry.label}>{entry.label}</b>
        {entry.group && <small title={entry.group}>{entry.group}</small>}
      </span>
    </>
  )
}

function ShortcutEditor({ close }: { close: () => void }) {
  const { Panel } = useUI()
  const { entries, defaults, pins, save } = useContext(Workbench)!
  const [draft, change] = useState(pins)
  const [adding, choose] = useState(!pins.length)
  const [query, search] = useState('')
  const [page, setPage] = useState(0)
  const items = [...entries.values()].filter((e) =>
    [e.group, e.label, e.path].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  )
  const size = 5
  const pages = Math.max(1, Math.ceil(items.length / size))
  const start = Math.min(pages - 1, page) * size
  function move(index: number, step: number) {
    const copy = [...draft]
    copy.splice(index + step, 0, ...copy.splice(index, 1))
    change(copy)
  }
  const full = draft.length >= shortcutLimit
  return (
    <Panel
      title="管理快捷入口"
      size="small"
      action="保存"
      close={close}
      dirty={JSON.stringify(pins) !== JSON.stringify(draft)}
      save={() => {
        save(draft)
        close()
      }}
    >
      <div className="shortcut-editor">
        <div className="shortcut-modes">
          <button aria-pressed={!adding} onClick={() => choose(false)}>
            已选 {draft.length}/{shortcutLimit}
          </button>
          <button aria-pressed={adding} onClick={() => choose(true)}>
            添加页面
          </button>
          <button
            className="bench-link"
            onClick={() => {
              change(defaults)
              choose(false)
            }}
          >
            <RotateCcw size={13} />
            恢复默认
          </button>
        </div>
        {adding ? (
          <>
            <label className="shortcut-search">
              <Search size={15} />
              <input
                type="search"
                aria-label="搜索可用页面"
                placeholder="搜索页面或模块"
                value={query}
                onChange={(e) => {
                  search(e.target.value)
                  setPage(0)
                }}
              />
            </label>
            {items.slice(start, start + size).map((entry) => {
              const selected = draft.includes(entry.path)
              return (
                <button
                  key={entry.path}
                  className="entry-choice"
                  aria-pressed={selected}
                  aria-label={(selected ? '移除' : '添加') + entry.label}
                  disabled={full && !selected}
                  onClick={() =>
                    change(selected ? draft.filter((p) => p !== entry.path) : [...draft, entry.path])
                  }
                >
                  <EntryLabel entry={entry} />
                  {selected ? <Check size={17} /> : <Plus size={17} />}
                </button>
              )
            })}
            {!items.length && (
              <p role="status" className="bench-empty">
                没有匹配的页面
              </p>
            )}
            <div className="shortcut-pager">
              <span role="status">
                {full ? '已选满，请先移除一个入口' : '共 ' + items.length + ' 个页面'}
              </span>
              <button aria-label="上一页" disabled={start === 0} onClick={() => setPage(page - 1)}>
                <ChevronLeft size={16} />
              </button>
              {start / size + 1} / {pages}
              <button
                aria-label="下一页"
                disabled={start + size >= items.length}
                onClick={() => setPage(page + 1)}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </>
        ) : (
          <>
            {draft.map((path, i) => {
              const entry = entries.get(path)
              if (!entry) return null
              return (
                <div className="entry-choice" key={path}>
                  <EntryLabel entry={entry} />
                  <button aria-label={'上移' + entry.label} disabled={!i} onClick={() => move(i, -1)}>
                    <ArrowUp size={16} />
                  </button>
                  <button
                    aria-label={'下移' + entry.label}
                    disabled={i === draft.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown size={16} />
                  </button>
                  <button
                    aria-label={'移除' + entry.label}
                    onClick={() => change(draft.filter((p) => p !== path))}
                  >
                    <X size={16} />
                  </button>
                </div>
              )
            })}
            {!draft.length && (
              <button className="bench-empty bench-link" onClick={() => choose(true)}>
                <Plus size={15} />
                选择常用页面
              </button>
            )}
            <small>快捷入口保存在当前浏览器，按账号和租户区分</small>
          </>
        )}
      </div>
    </Panel>
  )
}

export function Shortcuts() {
  const { entries, pins, recent, clear, save } = useContext(Workbench)!
  const { confirm } = useUI()
  const [editing, edit] = useState(false)
  const manage = () => edit(true)
  return (
    <>
      <section className="board bench-shortcuts">
        <div className="bench-heading">
          <h2>快捷入口</h2>
          {!!entries.size && (
            <button className="bench-link" onClick={manage}>
              <Settings2 size={15} />
              管理入口
            </button>
          )}
        </div>
        <div className="shortcuts">
          {pins.map((path) => (
            <Link key={path} to={path}>
              <EntryLabel entry={entries.get(path)!} />
              <ArrowUpRight size={15} className="shortcut-arrow" />
            </Link>
          ))}
        </div>
        {!pins.length &&
          (entries.size ? (
            <button onClick={manage} className="bench-empty bench-link">
              <Plus size={16} />
              添加快捷入口
            </button>
          ) : (
            <div className="bench-empty">当前账号暂无可用的业务页面</div>
          ))}
      </section>
      <section className="board bench-recent">
        <div className="bench-heading">
          <h2>最近访问</h2>
          {!!recent.length && (
            <button
              className="bench-link"
              onClick={async () => {
                if (await confirm('清空当前标签页的访问记录？已打开的页面和快捷入口会保留')) clear()
              }}
            >
              清空记录
            </button>
          )}
        </div>
        {recent.map((path) => {
          const entry = entries.get(path)!
          const pinned = pins.includes(path)
          const full = !pinned && pins.length >= shortcutLimit
          const label = full ? '管理入口，已达上限' : (pinned ? '取消固定' : '固定到快捷入口') + entry.label
          return (
            <div className="visit" key={path}>
              <Link to={path}>
                <Clock3 size={14} />
                <span>{entry.label}</span>
                <small>{entry.group}</small>
              </Link>
              <button
                title={label}
                aria-label={label}
                aria-pressed={pinned}
                onClick={() =>
                  full ? manage() : save(pinned ? pins.filter((p) => p !== path) : [...pins, path])
                }
              >
                <Star size={16} fill={pinned ? 'currentColor' : 'none'} />
              </button>
            </div>
          )
        })}
        {!recent.length && (
          <div className="bench-empty">
            <Clock3 size={26} />
            访问过的业务页面会显示在这里
          </div>
        )}
      </section>
      {editing && <ShortcutEditor close={() => edit(false)} />}
    </>
  )
}

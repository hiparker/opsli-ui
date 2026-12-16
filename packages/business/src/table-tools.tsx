import { useActive } from './view'
import { useState, useMemo, useLayoutEffect } from 'react'
import {
  ChevronsUpDown,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  ChevronRight,
  Columns3,
  RefreshCw,
  Rows3,
  MoreHorizontal,
  Search,
  Building2,
  Folder,
  FolderOpen,
} from 'lucide-react'
import { list, type Row, type Field } from '@opsli/shared'
import { useUI, type MenuAction } from './ui'
import { orgGroup } from './resources'
export function Actions({ items, compact = false }: { items: MenuAction[]; compact?: boolean }) {
  const { Actions: Menu } = useUI()
  const count = compact ? 0 : items.length <= 2 ? items.length : 1
  const rest = items.slice(count)
  return (
    <div className="row-actions">
      {items.slice(0, count).map((item) => (
        <button
          type="button"
          key={item.label}
          className={item.danger ? 'danger-text' : ''}
          disabled={item.disabled}
          onClick={item.run}
        >
          {item.label}
        </button>
      ))}
      {rest.length > 0 && (
        <Menu label="更多" items={rest}>
          <button type="button" aria-haspopup="menu" aria-label="更多">
            {compact ? (
              <MoreHorizontal size={18} />
            ) : (
              <>
                更多
                <ChevronDown size={13} />
              </>
            )}
          </button>
        </Menu>
      )}
    </div>
  )
}
export function useGridFrame(busy = false) {
  const [frame, attach] = useState<HTMLDivElement | null>(null)
  const [width, measure] = useState(0)
  const active = useActive()
  useLayoutEffect(() => {
    if (frame) frame.inert = busy
  }, [frame, busy])
  useLayoutEffect(() => {
    if (!frame || !active) return
    const update = () => {
      if (frame.clientWidth) measure(frame.clientWidth)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [frame, active])
  return [attach, width] as const
}
export function columnWidth(f: Field) {
  if (f.width) return f.width
  if (/^(enable|locked|izLock|hidden|izUsable|sortNo)$/.test(f.key)) return 98
  if (/time$|date$/i.test(f.key)) return 184
  if (/mobile|phone/i.test(f.key)) return 148
  if (/email|remark|userAgent|url|path|component|description|^id$/i.test(f.key)) return 206
  return Math.max(130, f.label.length * 15 + 52)
}
export function Sort({ label, dir, change }: { label: string; dir?: string; change: () => void }) {
  const Icon = dir === 'ASC' ? ArrowUp : dir === 'DESC' ? ArrowDown : ChevronsUpDown
  return (
    <button
      className="sort-label"
      title={dir === 'ASC' ? '升序，点击降序' : dir ? '降序，点击恢复默认' : '点击升序'}
      onClick={change}
    >
      {label}
      <Icon size={13} />
    </button>
  )
}
export function TableTools({
  fields,
  pinned,
  hidden,
  hide,
  density,
  setDensity,
  reload,
  loading,
}: {
  fields: Field[]
  pinned?: string
  hidden: string[]
  hide: (keys: string[]) => void
  density: string
  setDensity: (d: string) => void
  reload: () => void
  loading: boolean
}) {
  const { Actions: Menu } = useUI()
  return (
    <div className="grid-tools">
      <button title="刷新表格" onClick={reload} disabled={loading}>
        <RefreshCw size={16} className={loading ? 'spin' : ''} />
      </button>
      <Menu
        label="表格密度"
        items={['紧凑', '标准', '宽松'].map((v) => ({
          label: (v === density ? '✓ ' : '') + v,
          run: () => setDensity(v),
        }))}
      >
        <button title="表格密度">
          <Rows3 size={17} />
        </button>
      </Menu>
      <Menu
        label="列设置"
        items={[
          ...fields.map((f) => ({
            label: (hidden.includes(f.key) ? '　' : '✓ ') + f.label,
            disabled: f.key === pinned || (hidden.length === fields.length - 1 && !hidden.includes(f.key)),
            run: () =>
              hide(hidden.includes(f.key) ? hidden.filter((k) => k !== f.key) : [...hidden, f.key]),
          })),
          { label: '恢复默认', run: () => hide([]) },
        ]}
      >
        <button title="列设置">
          <Columns3 size={17} />
        </button>
      </Menu>
    </div>
  )
}
export function OrgTree({
  nodes,
  value,
  pick,
}: {
  nodes: Row[]
  value: string
  pick: (id: string) => void
}) {
  const [term, search] = useState(''),
    [fold, toggle] = useState<string[]>([])
  const groups = useMemo(() => {
    function visit(rows: Row[], depth = 0): Row[] {
      return rows.flatMap((n) => {
        const children = list(n.children)
        const branch = children.length > 0
        const nested = branch && (term || !fold.includes(n.id)) ? visit(children, depth + 1) : []
        if (term && !nested.length && !String(n.orgName).includes(term)) return []
        return [{ ...n, depth, branch }, ...nested]
      })
    }
    return visit(nodes)
  }, [nodes, term, fold])
  return (
    <aside className="org-filter">
      <h2>组织架构</h2>
      <div className="tree-search">
        <Search size={15} />
        <input
          type="search"
          aria-label="搜索组织"
          placeholder="搜索组织"
          value={term}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {['org_all', 'org_null'].map((key, i) => (
        <button key={key} onClick={() => pick(key)} aria-pressed={value === key}>
          <Building2 size={14} />
          {i ? '未分配组织' : '全部组织'}
        </button>
      ))}
      {groups.map((n) => (
        <div key={n.id} style={{ paddingLeft: Math.min(60, n.depth * 12) }}>
          {n.branch ? (
            <button
              aria-label={'展开或收起' + n.orgName}
              aria-expanded={!fold.includes(n.id)}
              onClick={() => toggle(fold.includes(n.id) ? fold.filter((v) => v !== n.id) : [...fold, n.id])}
            >
              {fold.includes(n.id) ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
            </button>
          ) : (
            <i />
          )}
          <button title={n.orgName} aria-pressed={value === orgGroup(n)} onClick={() => pick(orgGroup(n))}>
            {n.branch ? fold.includes(n.id) ? <Folder size={14} /> : <FolderOpen size={14} /> : null}
            {n.orgName}
          </button>
        </div>
      ))}
    </aside>
  )
}
export function readTablePref(key: string): { hidden: string[]; density: string } {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return { hidden: [], density: '标准' }
    const parsed = JSON.parse(raw) as { hidden?: unknown; density?: unknown }
    return {
      hidden: Array.isArray(parsed.hidden) ? parsed.hidden.map(String) : [],
      density: typeof parsed.density === 'string' && ['紧凑', '标准', '宽松'].includes(parsed.density) ? parsed.density : '标准',
    }
  } catch {
    return { hidden: [], density: '标准' }
  }
}
export function writeTablePref(key: string, pref: { hidden: string[]; density: string }) {
  try {
    localStorage.setItem(key, JSON.stringify(pref))
  } catch {
    // 忽略隐私模式或配额异常
  }
}
export function highlightParts(text: string, keyword: string): { text: string; hit: boolean }[] {
  const kw = keyword.trim()
  if (!kw || !text) return [{ text, hit: false }]
  const lower = text.toLowerCase(),
    needle = kw.toLowerCase(),
    out: { text: string; hit: boolean }[] = []
  let pos = 0
  while (pos < text.length) {
    const idx = lower.indexOf(needle, pos)
    if (idx < 0) {
      out.push({ text: text.slice(pos), hit: false })
      break
    }
    if (idx > pos) out.push({ text: text.slice(pos, idx), hit: false })
    out.push({ text: text.slice(idx, idx + kw.length), hit: true })
    pos = idx + kw.length
  }
  return out
}

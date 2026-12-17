import { useEffect, useRef, useState } from 'react'
import { CornerDownLeft, Search, Star, Clock3, FileText, Settings2 } from 'lucide-react'
import type { Entry } from './workbench'
import { useUI } from './ui'
import { Pages } from './list-panels'
import { matchEntries } from './workbench'

export function GlobalSearch({
  entries,
  pins,
  recent,
  actions,
  go,
  close,
}: {
  entries: Entry[]
  pins: string[]
  recent: string[]
  actions: Record<string, () => void>
  go: (path: string) => void
  close: () => void
}) {
  const { Panel } = useUI()
  const [term, search] = useState('')
  const [selected, pick] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const frame = requestAnimationFrame(() => input.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [])
  const ranked = matchEntries(
    [
      ...entries,
      ...Object.keys(actions).map((label) => ({ path: 'action:' + label, label, group: '常用操作' })),
    ],
    term,
    [...recent, ...pins],
  )
  const size = 5,
    count = ranked.length
  const index = selected < count ? selected : 0
  const page = Math.floor(index / size)
  function choose(i: number) {
    const item = ranked[i]
    if (!item) return
    close()
    if (item.path.startsWith('action:')) actions[item.label]()
    else go(item.path)
  }
  return (
    <Panel title="全局搜索" close={close}>
      <div className="global-field">
        <Search size={18} />
        <input
          type="search"
          ref={input}
          autoComplete="off"
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-label="全局搜索"
          placeholder="搜索页面、模块、路径或操作"
          value={term}
          aria-controls="global-options"
          aria-activedescendant={count ? 'global-hit-' + index : undefined}
          onChange={(e) => {
            search(e.target.value)
            pick(0)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || !count) return
            if (e.key === 'Enter') {
              e.preventDefault()
              choose(index)
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              pick((index + (e.key === 'ArrowDown' ? 1 : -1) + count) % count)
            }
          }}
        />
      </div>
      <div className="global-hits" id="global-options" role="listbox" aria-label="搜索结果">
        {ranked.slice(page * size, page * size + size).map(({ path, label, group }, offset) => {
          const i = page * size + offset,
            action = path.startsWith('action:'),
            visited = recent.includes(path),
            pin = pins.includes(path)
          const Icon = action ? Settings2 : visited ? Clock3 : pin ? Star : FileText
          const desc = action ? group : [group, path].filter(Boolean).join(' · ')
          return (
            <button
              type="button"
              role="option"
              tabIndex={-1}
              key={path}
              id={'global-hit-' + i}
              aria-selected={index === i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
            >
              <Icon size={17} />
              <span>
                <b>{label}</b>
                <small title={desc}>{desc}</small>
              </span>
              {visited ? <small>最近访问</small> : pin ? <small>快捷入口</small> : null}
              {index === i && <CornerDownLeft size={15} />}
            </button>
          )
        })}
      </div>
      {!count && (
        <div className="pref-empty" role="status">
          没有匹配的页面或操作
        </div>
      )}
      <div className="pref-bar global-help">
        <span aria-live="polite">{count} 项</span>
        <span>↑ ↓ 选择　Enter 打开</span>
        <Pages
          page={page}
          count={Math.ceil(count / size)}
          change={(v) => {
            pick(v * size)
            input.current?.focus()
          }}
        />
      </div>
    </Panel>
  )
}

import { createContext, useEffect, useMemo, useState, useRef } from 'react'
import { notify, routes, type Route } from '@opsli/core'
import type { Menu, User } from '@opsli/shared'

export type Entry = Route & { group: string }
export const shortcutLimit = 6

// Resolve persisted paths against the live menu. Never trust stored links, labels or permissions.
export function catalog(menus: Menu[]) {
  return menuEntries(routes(menus, false), false)
}

export function menuEntries(tree: Route[], includeHome = true) {
  const entries = new Map<string, Entry>()
  function walk(nodes: Route[], parents: string[]) {
    for (const node of nodes) {
      if (node.hidden || node.external || (!includeHome && node.key === 'index/index')) continue
      if (node.children.length) {
        walk(node.children, node.path === '/' ? parents : [...parents, node.label])
      } else if (!entries.has(node.path)) {
        entries.set(node.path, { ...node, group: parents.join(' / ') })
      }
    }
  }
  walk(tree, [])
  return entries
}

export function matchEntries<T extends Pick<Entry, 'path' | 'label' | 'group'>>(
  entries: T[],
  term: string,
  preferred: string[] = [],
) {
  const query = term.trim().toLowerCase()
  const words = query.split(/\s+/)
  const score = (item: T) => {
    const label = item.label.toLowerCase()
    if (!query) return 0
    if (label === query) return 0
    if (label.startsWith(query)) return 1
    if (words.every((word) => label.includes(word))) return 2
    return 3
  }
  function priority(path: string) {
    const i = preferred.indexOf(path)
    return i < 0 ? preferred.length : i
  }
  return entries
    .filter((item) => {
      const text = [item.label, item.group, item.path.startsWith('action:') ? '' : item.path]
        .join(' ')
        .toLowerCase()
      return words.every((word) => text.includes(word))
    })
    .sort((a, b) => score(a) - score(b) || priority(a.path) - priority(b.path))
}

export function workbenchKey(edition: string, user?: User) {
  if (!user?.id) return ''
  return 'opsli-workbench:' + JSON.stringify([edition, user.id, user.tenantId, user.switchTenantId || null])
}

export function visiblePaths(paths: unknown, entries: Map<string, Entry>, limit: number) {
  if (!Array.isArray(paths)) return []
  return [...new Set(paths.filter((p): p is string => typeof p === 'string' && entries.has(p)))].slice(
    0,
    limit,
  )
}

function read(scope: string, recent: boolean): unknown {
  if (!scope) return null
  try {
    const store = recent ? sessionStorage : localStorage
    return JSON.parse(store.getItem(scope) || 'null')
  } catch {
    return null
  }
}

function write(scope: string, paths: string[], recent: boolean) {
  if (!scope) return
  try {
    const store = recent ? sessionStorage : localStorage
    if (!paths.length && recent) store.removeItem(scope)
    else store.setItem(scope, JSON.stringify(paths))
  } catch {
    if (!recent) notify('浏览器存储不可用，快捷入口仅本次有效', true)
  }
}

export function useWorkbench(edition: string, user: User | undefined, menus: Menu[], path: string) {
  const entries = useMemo(() => catalog(menus), [menus])
  const scope = workbenchKey(edition, user)
  const defaults = [...entries.keys()].slice(0, 4)
  const [saved, setSaved] = useState<{ scope: string; paths: unknown }>()
  const visits = useRef<{ scope: string; paths: string[] } | null>(null)
  const [history, setHistory] = useState<{ scope: string; paths: string[] }>()
  useEffect(() => {
    if (!scope) return
    const load = () => setSaved({ scope, paths: read(scope, false) })
    load()
    const sync = (event: StorageEvent) => {
      if (event.storageArea === localStorage && (!event.key || event.key === scope)) load()
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [scope])
  useEffect(() => {
    if (!scope) return
    const previous = visits.current?.scope === scope ? visits.current.paths : read(scope, true)
    const prior = visiblePaths(previous, entries, 5)
    const paths = visiblePaths([path, ...prior], entries, 5)
    if (entries.has(path)) write(scope, paths, true)
    visits.current = { scope, paths }
    setHistory(visits.current)
  }, [scope, path, entries])
  const pins =
    saved?.scope === scope && Array.isArray(saved.paths)
      ? visiblePaths(saved.paths, entries, shortcutLimit)
      : defaults
  const recent = history?.scope === scope ? visiblePaths(history.paths, entries, 5) : []
  function save(next: string[]) {
    const paths = visiblePaths(next, entries, shortcutLimit)
    write(scope, paths, false)
    setSaved({ scope, paths })
  }
  function clear() {
    write(scope, [], true)
    visits.current = { scope, paths: [] }
    setHistory(visits.current)
  }
  return { entries, pins, defaults, recent, save, clear }
}

export const Workbench = createContext<ReturnType<typeof useWorkbench> | null>(null)

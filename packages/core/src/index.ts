import { create } from 'zustand'
import { QueryClient } from '@tanstack/react-query'
import type { Menu, User } from '@opsli/shared'
export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, staleTime: 30000 } },
})
export type Notice = { text: string; error?: boolean; conflict?: boolean }
export const storageKey = 'opsli-' + import.meta.env.VITE_EDITION + '-session'
type Session = { token: string; user?: User; menus: Menu[]; epoch: number; notice?: Notice }
export const useSession = create<Session>(() => ({
  token: localStorage.getItem(storageKey) || '',
  menus: [],
  epoch: 0,
}))
let controller = new AbortController()
export const sessionSignal = () => controller.signal
function resetIdentity(token: string) {
  controller.abort()
  controller = new AbortController()
  cache.clear()
  useSession.setState((s) => ({ token, user: undefined, menus: [], epoch: s.epoch + 1, notice: undefined }))
}
const changedKey = storageKey + '-changed'
export function session(token: string) {
  if (token) localStorage.setItem(storageKey, token)
  else localStorage.removeItem(storageKey)
  resetIdentity(token)
  // 租户切换沿用原令牌，仍需通知其他标签页清空旧权限和缓存
  localStorage.setItem(changedKey, crypto.randomUUID())
}
export function watchIdentity() {
  function sync(e: StorageEvent) {
    if (e.key === changedKey || e.key === null) resetIdentity(localStorage.getItem(storageKey) || '')
  }
  window.addEventListener('storage', sync)
  return () => window.removeEventListener('storage', sync)
}
export function notify(text: string, error = false, conflict = false) {
  useSession.setState({ notice: { text, error, conflict } })
}
export const platformSession = (user?: User) =>
  String(user?.tenantId) === '0' && !user?.switchTenantId && !user?.switchTenantUserId

export const allowed = (u: User | undefined, perm: string) =>
  !!u?.perms?.includes(perm) && (!/^(dev_generator|generator_template)_/.test(perm) || platformSession(u))
export function componentKey(s = '') {
  return (s || '')
    .replace(/^\/?@?\/?(views\/)?/, '')
    .replace(/\.(vue|tsx)$/, '')
    .replace(/\/{2,}/g, '/')
}
export const devOnly = (s: string) =>
  /^(vab|mall|register|modules\/(gentest|test))(\/|$)/.test(componentKey(s))
export type Route = {
  path: string
  label: string
  key: string
  children: Route[]
  hidden: boolean
  external: boolean
  redirect?: string
  icon?: string
}
export function routes(input: Menu[], dev: boolean, parent = '', platform = true): Route[] {
  return input.flatMap((m) => {
    const key = componentKey(m.component),
      external = /^https?:\/\//i.test(m.path)
    if (!platform && key.startsWith('modules/generator/')) return []
    if (!m.path || (!dev && devOnly(key)) || (!external && /[:\\]|\.\./.test(m.path))) return []
    const path = external
      ? m.path
      : ((m.path.startsWith('/') ? '' : parent + '/') + m.path).replace(/\/{2,}/g, '/')
    if (!dev && /^\/(?:deve\/(?:mall|vab)|examples|gentest|register)(?:\/|$)/.test(path)) return []
    const children = routes(m.children || [], dev, path, platform)
    if (!children.length && !external && ['Layout', 'EmptyLayout', ''].includes(key)) return []
    return [
      {
        key,
        path,
        external,
        children,
        label: m.meta?.title || m.title || m.name || path,
        icon: m.meta?.icon,
        hidden: ['true', '1'].includes(String(m.hidden)),
        redirect: m.redirect,
      },
    ]
  })
}
export function leaves(tree: Route[]): Route[] {
  return tree.flatMap((r) => (r.children.length ? leaves(r.children) : [r]))
}
export function safeRedirect(s: string | null) {
  return s && /^\/(?!\/)/.test(s) && !/[\\:]/.test(s) && !['/login', '/401', '/404'].includes(s) ? s : '/'
}
export function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : '请求失败，请重试'
}

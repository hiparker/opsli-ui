import { aiComponent, aiPath, managementMenus } from './ai-menu'
import {
  useLayoutEffect,
  useRef,
  memo,
  lazy,
  Suspense,
  useEffect,
  useState,
  useMemo,
  type ComponentType,
} from 'react'
import { HashRouter, useLocation, useNavigate, Navigate, Link } from 'react-router-dom'
import { version } from '../../../package.json'
import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import {
  platformSession,
  watchIdentity,
  session,
  useSession,
  cache,
  routes,
  leaves,
  componentKey,
  devOnly,
  type Route,
} from '@opsli/core'
import { account, bootstrap, call, sys, report } from '@opsli/api'
import { list } from '@opsli/shared'
import { UI, useUI, State, useTask, Pick, useWide, type Kit, type NavNode } from './ui'
import { Login, Brand } from './login'
import { resources, lookup } from './resources'
import { menuIcons } from './icons'
import { Crud } from './crud'
import { Dashboard } from './overview'
import { Workbench, useWorkbench, menuEntries, matchEntries } from './workbench'
import { Inbox, InboxBell } from './inbox'
import { Notices } from './notices'
import { GlobalSearch } from './global-search'
import {
  Sun,
  Moon,
  ChevronDown,
  Menu,
  PanelLeft,
  Search,
  Check,
  Settings,
  Users,
  LayoutDashboard,
  Code2,
  Activity,
  LogOut,
  Maximize,
  X,
  RefreshCw,
  LoaderCircle,
  CloudAlert,
  Building2,
  ArrowUpRight,
  BookOpen,
  Folder,
  FlaskConical,
  Home,
  Copyright,
} from 'lucide-react'
import './style.css'
import './experience.css'
import './preferences.css'
import './workbench.css'
import { Face } from './avatar'
import { Active, ViewState } from './view'
import { ChevronRight as Next, ListFilter } from 'lucide-react'
export { Link } from 'react-router-dom'
export { Crud }
export { Panel } from './panel'
export { useWide } from './ui'
export { useDelay } from './view'
export type { Kit, LoginProps, ListProps, NavNode, MenuAction } from './ui'
export type { Resource, Row } from '@opsli/shared'
export type Generated = { default: ComponentType }
type Pages = Record<string, ComponentType>
const Profile = lazy(() => import('./profile')),
  Options = lazy(() => import('./settings'))
const Demo = import.meta.env.DEV ? lazy(() => import('./demo')) : null
const Monitor = lazy(() => import('./monitor'))
const known: Pages = {
  [aiComponent]: lazy(() => import('./model-manager')),
  'index/index': Dashboard,
  personal: Profile,
  'messages/notices': () => <Notices mode="notice" />,
  'messages/templates': () => <Notices mode="template" />,
  'messages/sent': () => <Notices mode="sent" />,
  'messages/inbox': () => <Inbox />,
  'modules/system/setManagement/index': Options,
  'modules/system/monitorManagement/index': Monitor,
}
function Alerts() {
  const n = useSession((s) => s.notice)
  const { Alert } = useUI()
  const [paused, pause] = useState(false)
  const close = () => useSession.setState({ notice: undefined })
  useEffect(() => {
    pause(false)
  }, [n])
  useEffect(() => {
    if (n && !n.conflict && !paused) {
      const i = setTimeout(close, 4200)
      return () => clearTimeout(i)
    }
  }, [n, paused])
  if (!n) return null
  const conflictAction = n.conflict ? (
    <a href={location.href} target="_blank" rel="noreferrer">
      另开页面核对
    </a>
  ) : undefined
  return (
    <div
      className={'toast-host' + (paused ? ' paused' : '')}
      onMouseEnter={() => pause(true)}
      onMouseLeave={() => pause(false)}
    >
      {Alert ? (
        <Alert
          type={n.error ? 'error' : 'success'}
          text={n.text}
          action={conflictAction}
          close={close}
          floating
        />
      ) : (
        <div className={'toast ' + (n.error ? 'error' : '')} role="alert">
          {n.text}
          {conflictAction}
          <button aria-label="关闭提示" onClick={close}>
            <X size={16} />
          </button>
        </div>
      )}
      {!n.conflict && <span key={n.text + String(n.error)} className="toast-progress" aria-hidden="true" />}
    </div>
  )
}
const glyphs: Record<string, typeof Users> = {
  '/': LayoutDashboard,
  '/index': Home,
  '/system': Settings,
  '/org': Users,
  '/log': BookOpen,
  '/devops': Activity,
  '/deve': Code2,
  '/gentest': FlaskConical,
  '/examples': FlaskConical,
}
function toNavNodes(nodes: Route[], level = 0): NavNode[] {
  return nodes
    .filter((n) => !n.hidden)
    .map((n) => {
      const Glyph =
        n.icon && Object.hasOwn(menuIcons, n.icon) ? menuIcons[n.icon] : glyphs[n.path] || Folder
      const icon = level === 0 ? <Glyph size={17} /> : null
      const target = n.children.length && n.path !== '/' ? n.path : (n.children[0] || n).path
      return {
        key: n.key || target,
        path: target,
        label: n.label,
        external: n.external,
        icon,
        children: n.children.length && n.path !== '/' ? toNavNodes(n.children, level + 1) : [],
      }
    })
}

function Tree({ nodes, active, level = 0 }: { nodes: Route[]; active: string; level?: number }) {
  return (
    <>
      {nodes
        .filter((n) => !n.hidden)
        .map((n) => {
          const Glyph =
            n.icon && Object.hasOwn(menuIcons, n.icon) ? menuIcons[n.icon] : glyphs[n.path] || Folder
          const icon = level === 0 ? <Glyph size={18} /> : null
          if (n.external)
            return (
              <a key={n.path} href={n.path} target="_blank" rel="noreferrer">
                {icon}
                {n.label}
                <ArrowUpRight size={14} />
              </a>
            )
          if (n.children.length && n.path !== '/')
            return (
              <details key={n.path} open={leaves(n.children).some((r) => r.path === active)}>
                <summary>
                  {icon}
                  {n.label}
                  <ChevronDown size={14} />
                </summary>
                <div>
                  <Tree nodes={n.children} active={active} level={level + 1} />
                </div>
              </details>
            )
          const r = n.children[0] || n
          return (
            <Link key={r.path} aria-current={r.path === active ? 'page' : undefined} to={r.path}>
              {icon}
              {n.label}
            </Link>
          )
        })}
    </>
  )
}
const personal: Route = {
  key: 'personal',
  label: '个人中心',
  path: '/personal/center',
  hidden: true,
  external: false,
  children: [],
}
function Page({ route: r, pages }: { route: Route; pages: Pages }) {
  const View = Object.hasOwn(pages, r.key)
      ? pages[r.key]
      : Object.hasOwn(known, r.key)
        ? known[r.key]
        : undefined,
    resource = Object.hasOwn(resources, lookup(r.key)) ? resources[lookup(r.key)] : undefined
  if (View) return <View />
  if (resource) return <Crud resource={resource} />
  if (Demo && devOnly(r.key)) return <Demo name={r.key} />
  return <Missing />
}
const CachedPage = memo(Page)
function trail(nodes: Route[], path: string): Route[] {
  for (const node of nodes) {
    if (node.path === path && !node.children.length) return [node]
    const branch = trail(node.children, path)
    if (branch.length) return node.path === '/' ? branch : [node, ...branch]
  }
  return []
}
function Missing({ denied = false }: { denied?: boolean }) {
  return (
    <div className="empty">
      <strong>{denied ? '401 · 暂无访问权限' : '404 · 未找到页面'}</strong>
      <Link to="/">返回首页</Link>
    </div>
  )
}
const defaults = { dark: false, color: '#165dff', horizontal: false, fixed: true, tabs: true }
type Pref = typeof defaults
function Shell({ pages, pref, set }: { pages: Pages; pref: Pref; set: (p: Pref) => void }) {
  const { user, menus: rawMenus, token } = useSession(),
    menus = useMemo(() => managementMenus(rawMenus, user), [rawMenus, user]),
    { edition, Button, Panel, Breadcrumb, TabBar, NavMenu } = useUI(),
    { pathname, search: query, hash } = useLocation(),
    go = useNavigate()
  const wide = useWide()
  const [folded, fold] = useState(false),
    [mobile, setMobile] = useState(false)
  const open = wide ? folded : mobile,
    toggle = wide ? fold : setMobile
  const sidebar = useRef<HTMLElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const restoreMenuFocus = useRef(false)
  const [term, search] = useState(''),
    [pickIdx, setPickIdx] = useState(0),
    [spinning, setSpinning] = useState(false),
    [dialog, show] = useState(''),
    [tenant, choose] = useState(''),
    [tabs, setTabs] = useState<Route[]>([]),
    [refresh, bump] = useState<Record<string, number>>({}),
    [recent, remember] = useState<string[]>([])
  const { Actions, confirm, Toggle } = useUI()
  const saved = useRef(new Map<string, Map<string, unknown>>())
  const positions = useRef(new Map<string, number>())
  const strip = useRef<HTMLDivElement>(null)
  const focus = pathname === '/personalCenter/personalCenter' ? personal.path : pathname
  useLayoutEffect(() => {
    if (TabBar) return
    const node = strip.current,
      current = node?.querySelector<HTMLElement>('.active')
    if (!node || !current) return
    function align() {
      if (!node || !current) return
      const x = current.offsetLeft,
        w = current.offsetWidth
      node.style.setProperty('--tab-x', x + 'px')
      node.style.setProperty('--tab-width', w + 'px')
      if (x < node.scrollLeft) node.scrollLeft = Math.max(0, x - 10)
      else if (x + w > node.scrollLeft + node.clientWidth) node.scrollLeft = x + w - node.clientWidth + 10
    }
    align()
    const resize = new ResizeObserver(align)
    resize.observe(node)
    resize.observe(current)
    return () => resize.disconnect()
  }, [TabBar, focus, tabs, pref.tabs])
  useLayoutEffect(() => {
    if (wide) {
      restoreMenuFocus.current = false
      setMobile(false)
      return
    }
    if (!mobile) {
      if (!restoreMenuFocus.current) return
      restoreMenuFocus.current = false
      const frame = requestAnimationFrame(() => menuButton.current?.focus({ preventScroll: true }))
      return () => cancelAnimationFrame(frame)
    }
    restoreMenuFocus.current = true
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const frame = requestAnimationFrame(() => {
      const bar = sidebar.current
      if (bar && !bar.contains(document.activeElement)) {
        bar.querySelector<HTMLElement>('.nav-close')?.focus({ preventScroll: true })
      }
    })
    return () => {
      cancelAnimationFrame(frame)
      document.body.style.overflow = previous
    }
  }, [wide, mobile])
  useEffect(() => {
    const bar = sidebar.current
    if (!bar) return
    const horizontal = wide && pref.horizontal
    const close = () =>
      bar.querySelectorAll<HTMLDetailsElement>('nav > details[open]').forEach((n) => (n.open = false))
    function outside(e: PointerEvent) {
      if (!bar?.contains(e.target as Node)) close()
    }
    function shortcut(e: KeyboardEvent) {
      if (document.querySelector('.arco-modal,.ant-modal,.opsli-drawer')) return
      if (e.key === 'Escape') {
        if (horizontal) close()
        setMobile(false)
        search('')
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (e.isComposing || e.repeat) return
        setMobile(false)
        show('搜索')
      }
    }
    if (horizontal) {
      close()
      document.addEventListener('pointerdown', outside)
    } else {
      const link = bar.querySelector<HTMLElement>('[aria-current=page]')
      if (link) {
        let group = link.closest('details')
        while (group) {
          group.open = true
          group = group.parentElement?.closest('details') ?? null
        }
        link.scrollIntoView({ block: 'nearest' })
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', shortcut)
    }
  }, [focus, user, wide, pref.horizontal])
  useEffect(() => {
    function protect(e: BeforeUnloadEvent) {
      if (document.querySelector('[data-dirty=true]')) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('beforeunload', protect)
    return () => window.removeEventListener('beforeunload', protect)
  }, [])
  useLayoutEffect(() => {
    window.scrollTo(0, positions.current.get(focus) || 0)
    return () => {
      positions.current.set(focus, window.scrollY)
    }
  }, [focus])
  const task = useTask()
  const profile = useQuery({
    queryKey: ['session', useSession.getState().epoch],
    enabled: !!token && !user,
    queryFn: bootstrap,
    staleTime: Infinity,
  })
  const tenants = useQuery({
    queryKey: ['tenants'],
    enabled: dialog === '租户' && !user?.switchTenantId,
    queryFn: () => call(sys + 'tenant/findPage', 'get', { pageSize: 500, pageNo: 1 }),
  })
  const tree = useMemo(() => {
    const t = routes(menus, import.meta.env.DEV, '', platformSession(user))
    if (import.meta.env.DEV)
      t.push(
        ...routes(
          [
            {
              path: '/examples',
              component: 'Layout',
              title: '开发示例',
              children: [
                'permissions',
                'nested/menu1',
                'nested/menu1/menu1-1',
                'nested/menu1/menu1-1/menu1-1-1',
                'lodash',
                'tree',
              ].map((k, i) => ({
                path: k,
                component: 'views/vab/' + k + '/index',
                title: ['权限示例', '嵌套路由 1', '嵌套路由 1-1', '嵌套路由 1-1-1', '工具函数', '树形控件'][
                  i
                ],
              })),
            },
          ],
          true,
        ),
      )
    return t
  }, [menus, user])
  const all = leaves(tree),
    home = all.find((r) => r.key === 'index/index') || all.find((r) => !r.external && !r.hidden)
  const current =
    pathname === '/personalCenter/personalCenter' || pathname === personal.path
      ? personal
      : all.find((r) => r.path === pathname)
  useEffect(() => {
    setMobile(false)
    search('')
    if (current) {
      remember((old) => [current.path, ...old.filter((k) => k !== current.path)].slice(0, 6))
      document.title = current.label + ' · OPSLI'
      setTabs((old) => {
        const prev = old.length ? old : home ? [home] : []
        if (prev.some((t) => t.path === current.path)) return prev
        return [...prev, current]
      })
    }
  }, [pathname, menus])
  const workbench = useWorkbench(edition, user, menus, focus)
  const searchable = useMemo(() => [...menuEntries(tree).values()], [tree])
  const results = useMemo(() => matchEntries(searchable, term), [searchable, term])
  const navNodes = useMemo(() => toNavNodes(term.trim() ? results : tree), [term, results, tree])
  if (!token) {
    if (pathname === '/register' && Demo) return <Demo name="register" />
    return pathname === '/login' ? (
      <Login />
    ) : (
      <Navigate replace to={'/login?redirect=' + encodeURIComponent(pathname + query + hash)} />
    )
  }
  if (!user)
    return (
      <main className="session-status">
        {profile.isFetching || !profile.error ? (
          <div role="status">
            <LoaderCircle className="spin" size={28} />
            正在加载账户信息…
          </div>
        ) : (
          <section className="board" aria-labelledby="session-title">
            <CloudAlert size={32} />
            <h1 id="session-title">无法加载账户信息</h1>
            <p>
              {profile.error.message === 'Network Error' ? '请检查网络连接后重试' : profile.error.message}
            </p>
            <div>
              <Button primary onClick={() => profile.refetch()}>
                <RefreshCw size={15} />
                重新加载
              </Button>
              <Button onClick={() => session('')}>返回登录</Button>
            </div>
          </section>
        )}
      </main>
    )
  if (pathname === '/' || pathname === '/login') return <Navigate replace to={home?.path || '/401'} />
  const ancestors = trail(tree, focus).slice(0, -1)
  const visibleTabs = current && !tabs.some((t) => t.path === focus) ? [...tabs, current] : tabs
  const live = visibleTabs.filter(
    (t) => t.path === focus || (pref.tabs && recent.includes(t.path)) || dirty(t.path),
  )
  function dirty(path: string) {
    return Array.from(document.querySelectorAll<HTMLElement>('[data-route]')).some(
      (el) => el.dataset.route === path && el.querySelector('[data-dirty=true]'),
    )
  }
  async function closeTabs(drop: Route[]) {
    const paths = drop.filter((t) => t.path !== home?.path).map((t) => t.path)
    if (paths.some(dirty) && !(await confirm('关闭后会丢失未保存的更改，确认关闭？'))) return
    paths.forEach((k) => {
      saved.current.delete(k)
      positions.current.delete(k)
    })
    const keep = tabs.filter((t) => !paths.includes(t.path))
    setTabs(keep)
    if (paths.includes(focus)) {
      const before = tabs
        .slice(
          0,
          tabs.findIndex((t) => t.path === focus),
        )
        .filter((t) => !paths.includes(t.path))
      go(before.at(-1)?.path || keep[0]?.path || '/')
    }
  }
  function storage(path: string) {
    let state = saved.current.get(path)
    if (!state) {
      state = new Map()
      saved.current.set(path, state)
    }
    return state
  }
  async function refreshPage() {
    if (dirty(focus) && !(await confirm('刷新会丢失未保存的修改，确认刷新？'))) return
    setSpinning(true)
    setTimeout(() => setSpinning(false), 520)
    const r = current && resources[lookup(current.key)]
    const group = current?.key.startsWith('messages/')
      ? current.key === 'messages/inbox'
        ? 'inbox'
        : 'notice'
      : current?.key === 'index/index'
        ? 'recent'
        : current?.key === 'personal'
          ? 'profile-names'
          : current?.key.includes('monitor')
            ? 'system-info'
            : 'settings'
    await cache.invalidateQueries({ queryKey: r ? ['list', r.path] : [group], refetchType: 'none' })
    bump((prev) => ({ ...prev, [focus]: (prev[focus] || 0) + 1 }))
  }
  const pos = tabs.findIndex((t) => t.path === focus)
  const tabActions = [
    { label: '刷新当前', run: refreshPage },
    { label: '关闭其他', run: () => closeTabs(tabs.filter((t) => t.path !== focus)) },
    { label: '关闭左侧', run: () => closeTabs(tabs.slice(0, pos)) },
    { label: '关闭右侧', run: () => closeTabs(tabs.slice(pos + 1)) },
    { label: '关闭全部', run: () => closeTabs(tabs) },
  ]
  const tabMenuFor = (key: string) => {
    const idx = tabs.findIndex((t) => t.path === key)
    const target = tabs[idx]
    return [
      {
        label: '刷新此页',
        run: async () => {
          if (key === focus) {
            await refreshPage()
            return
          }
          go(key)
          bump((prev) => ({ ...prev, [key]: (prev[key] || 0) + 1 }))
        },
      },
      {
        label: '关闭当前',
        disabled: !target || target.path === home?.path,
        run: () => {
          if (target) void closeTabs([target])
        },
      },
      {
        label: '关闭其他',
        disabled: !tabs.some((t) => t.path !== key && t.path !== home?.path),
        run: () => void closeTabs(tabs.filter((t) => t.path !== key)),
      },
      {
        label: '关闭左侧',
        disabled: idx <= 0 || !tabs.slice(0, idx).some((t) => t.path !== home?.path),
        run: () => void closeTabs(tabs.slice(0, idx)),
      },
      {
        label: '关闭右侧',
        disabled: idx < 0 || !tabs.slice(idx + 1).some((t) => t.path !== home?.path),
        run: () => void closeTabs(tabs.slice(idx + 1)),
      },
      {
        label: '关闭全部',
        disabled: !tabs.some((t) => t.path !== home?.path),
        run: () => void closeTabs(tabs),
      },
    ]
  }
  function leave() {
    return task.run(async () => {
      await call('/system/logout', 'post')
      session('')
      go('/login')
    })
  }
  const horizontal = wide && pref.horizontal
  const flip = (k: 'dark' | 'horizontal' | 'fixed' | 'tabs') => set({ ...pref, [k]: !pref[k] })
  const crumbItems = [
    { label: '工作台', to: '/' },
    ...ancestors.map((n) => ({
      label: n.label,
      to: leaves([n]).find((t) => !t.external && !t.hidden)?.path,
    })),
    { label: current?.label || '' },
  ]
  const tabItems = tabs.map((t) => {
    const TabIcon =
      t.icon && Object.hasOwn(menuIcons, t.icon)
        ? menuIcons[t.icon]
        : glyphs[t.path] || glyphs['/' + t.path.split('/')[1]] || LayoutDashboard
    return {
      key: t.path,
      label: t.label,
      closable: t !== home && t.path !== home?.path,
      icon: <TabIcon size={14} />,
    }
  })
  return (
    <div
      className={[
        'shell',
        open ? 'toggled' : '',
        horizontal ? 'horizontal' : '',
        pref.fixed ? 'fixed' : '',
      ].join(' ')}
    >
      <aside
        className="sidebar"
        ref={sidebar}
        aria-label="主导航"
        onKeyDown={(e) => {
          if (wide || !mobile || e.key !== 'Tab') return
          const controls = [
            ...e.currentTarget.querySelectorAll<HTMLElement>(
              '.ant-menu-submenu-title,.ant-menu-item,.arco-menu-inline-header,.arco-menu-item,summary,a,button,input',
            ),
          ].filter((n) => n.offsetWidth)
          const index = controls.indexOf(document.activeElement as HTMLElement)
          if ((!e.shiftKey && index === controls.length - 1) || (e.shiftKey && index === 0)) {
            e.preventDefault()
            controls[e.shiftKey ? controls.length - 1 : 0]?.focus()
          }
        }}
      >
        <Brand />
        {!wide && (
          <button className="nav-close" aria-label="收起导航" onClick={() => setMobile(false)}>
            <X size={18} />
          </button>
        )}
        <div className="nav-search">
          <Search size={15} />
          <input
            type="search"
            value={term}
            placeholder="搜索菜单"
            aria-label="搜索菜单"
            onChange={(e) => {
              search(e.target.value)
              setPickIdx(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && results.length) {
                e.preventDefault()
                setPickIdx((i) => (i + 1) % results.length)
              }
              if (e.key === 'ArrowUp' && results.length) {
                e.preventDefault()
                setPickIdx((i) => (i - 1 + results.length) % results.length)
              }
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && term.trim() && results.length) {
                const hit = results[pickIdx] || results[0]
                go(hit.path)
                search('')
                setPickIdx(0)
                setMobile(false)
              }
              if (e.key === 'Escape' && term) {
                e.stopPropagation()
                search('')
                setPickIdx(0)
              }
            }}
          />
          {!term && wide && (
            <button
              type="button"
              className="global-key"
              aria-label="打开全局搜索"
              onClick={() => show('搜索')}
            >
              <kbd>{/Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>
            </button>
          )}
        </div>
        <nav
          aria-label="菜单"
          className={term.trim() ? 'nav-results' : ''}
          onClick={(e) => {
            const el = e.target as HTMLElement
            if (el.closest('a')) {
              setMobile(false)
              search('')
              if (horizontal && !NavMenu)
                e.currentTarget
                  .querySelectorAll<HTMLDetailsElement>(':scope > details')
                  .forEach((d) => (d.open = false))
            }
            const group = el.closest('summary')?.parentElement
            if (horizontal && !NavMenu && group?.parentElement === e.currentTarget)
              e.currentTarget.querySelectorAll<HTMLDetailsElement>(':scope > details').forEach((d) => {
                if (d !== group) d.open = false
              })
          }}
        >
          {term.trim() && !results.length ? (
            <p className="nav-none">没有匹配的菜单</p>
          ) : NavMenu ? (
            <NavMenu
              nodes={navNodes}
              active={focus}
              horizontal={horizontal}
              dark={pref.dark}
              highlightPath={term.trim() ? results[pickIdx]?.path : undefined}
              onNavigate={(path) => {
                go(path)
                search('')
                setPickIdx(0)
                setMobile(false)
              }}
            />
          ) : (
            <Tree nodes={term.trim() ? results : tree} active={pathname} />
          )}
        </nav>
        <small className="sidebar-release">
          <span>
            OPSLI <span className="release-version">v{version}</span>
          </span>
          <a
            href={edition === 'arco' ? 'https://arco.design' : 'https://ant.design/index-cn'}
            target="_blank"
            rel="noopener noreferrer"
          >
            {edition === 'arco' ? 'Arco Design' : 'Ant Design'}
            <ArrowUpRight size={13} aria-hidden="true" />
          </a>
        </small>
      </aside>
      {!wide && mobile && <button className="shade" aria-label="关闭菜单" onClick={() => toggle(false)} />}
      <div className="workspace">
        <div className="sticky">
          <header>
            <button
              ref={menuButton}
              title="切换导航"
              aria-expanded={wide ? !folded : mobile}
              onClick={() => toggle(!open)}
            >
              {!wide ? <Menu /> : <PanelLeft />}
            </button>
            {Breadcrumb ? (
              <Breadcrumb items={crumbItems} />
            ) : (
              <span className="crumb">
                <Link to="/">工作台</Link>
                {ancestors.map((n) => {
                  const link = leaves([n]).find((t) => !t.external && !t.hidden)
                  return (
                    <span key={n.path}>
                      <Next size={13} />
                      {link ? <Link to={link.path}>{n.label}</Link> : n.label}
                    </span>
                  )
                })}
                <Next size={13} />
                <b>{current?.label}</b>
              </span>
            )}
            <div className="tools">
              <InboxBell open={() => show('消息')} />
              <button title="全局搜索" aria-keyshortcuts="Control+k Meta+k" onClick={() => show('搜索')}>
                <Search />
              </button>
              <button title="刷新页面" onClick={refreshPage}>
                <RefreshCw className={spinning ? 'spin-once' : ''} />
              </button>
              <button
                title="全屏"
                onClick={async () => {
                  try {
                    if (document.fullscreenElement) await document.exitFullscreen()
                    else await document.documentElement.requestFullscreen()
                  } catch {
                    report(Error('浏览器暂不支持全屏显示'))
                  }
                }}
              >
                <Maximize />
              </button>
              <button title="切换主题" onClick={() => flip('dark')}>
                {pref.dark ? <Sun /> : <Moon />}
              </button>
              <button title="外观设置" onClick={() => show('外观')}>
                <Settings />
              </button>
              {String(user.enableSwitchTenant) === '1' && (
                <button title="切换租户" onClick={() => show('租户')}>
                  <Building2 />
                  <span>{user.switchTenantId ? '恢复系统管理' : '切换租户'}</span>
                </button>
              )}
              <Link className="avatar" to={personal.path}>
                <Face small />
                <span>{user.realName}</span>
              </Link>
              <button title="退出登录" onClick={() => show('退出')}>
                <LogOut />
              </button>
            </div>
          </header>
          {pref.tabs &&
            (TabBar ? (
              <TabBar
                items={tabItems}
                active={focus}
                onSelect={(key) => go(key)}
                onClose={(key) => {
                  const target = tabs.find((t) => t.path === key)
                  if (target) void closeTabs([target])
                }}
                menuFor={tabMenuFor}
                extra={
                  <Actions label="标签操作" items={tabActions}>
                    <button title="标签操作">
                      <ListFilter size={16} />
                    </button>
                  </Actions>
                }
              />
            ) : (
              <div className="tab-line">
                <div className="tabs" ref={strip}>
                  {tabs.map((t) => {
                    const TabIcon =
                      t.icon && Object.hasOwn(menuIcons, t.icon)
                        ? menuIcons[t.icon]
                        : glyphs[t.path] || glyphs['/' + t.path.split('/')[1]] || LayoutDashboard
                    return (
                      <div key={t.path} className={t.path === focus ? 'active' : ''}>
                        <Link to={t.path}>
                          <TabIcon size={14} />
                          {t.label}
                        </Link>
                        {t !== home && t.path !== home?.path && (
                          <button title={'关闭' + t.label} onClick={() => closeTabs([t])}>
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
                <Actions label="标签操作" items={tabActions}>
                  <button title="标签操作">
                    <ListFilter size={16} />
                  </button>
                </Actions>
              </div>
            ))}
        </div>
        <Workbench.Provider value={workbench}>
          <main className="content">
            {!current && (
              <Missing
                denied={
                  pathname === aiPath ||
                  pathname === '/401' ||
                  /^\/messages\/(notices|templates|sent)$/.test(pathname)
                }
              />
            )}
            {live.map((t) => (
              <div
                key={t.path + '-' + (refresh[t.path] || 0)}
                data-route={t.path}
                hidden={t.path !== focus}
              >
                <Suspense fallback={<State loading />}>
                  <ViewState.Provider value={storage(t.path)}>
                    <Active.Provider value={t.path === focus}>
                      <CachedPage route={t} pages={pages} />
                    </Active.Provider>
                  </ViewState.Provider>
                </Suspense>
              </div>
            ))}
          </main>
        </Workbench.Provider>
        <div className="app-footer" role="contentinfo">
          <span>Copyright</span>
          <Copyright size={13} aria-hidden="true" />
          <span>OPSLI快速开发平台 开源免费版 {new Date().getFullYear()}</span>
          {wide && (horizontal || folded) && <span className="release-version">v{version}</span>}
        </div>
      </div>
      {dialog === '消息' && <Inbox close={() => show('')} />}
      {dialog === '搜索' && (
        <GlobalSearch
          entries={searchable}
          pins={workbench.pins}
          recent={workbench.recent}
          actions={{
            消息中心: () => show('消息'),
            个人中心: () => go(personal.path),
            外观设置: () => show('外观'),
            切换主题: () => flip('dark'),
          }}
          go={go}
          close={() => show('')}
        />
      )}
      {dialog === '外观' && (
        <Panel size="small" title="外观设置" close={() => show('')}>
          <h3>主题色</h3>
          <div className="flex">
            {['#165dff', '#00856a', '#8050cf', '#c64d21'].map((c) => (
              <button
                key={c}
                aria-label={c}
                aria-pressed={pref.color === c}
                className="swatch"
                style={{ background: c }}
                onClick={() => set({ ...pref, color: c })}
              >
                {pref.color === c ? <Check size={15} /> : null}
              </button>
            ))}
          </div>
          {(['horizontal', 'fixed', 'tabs', 'dark'] as const).map((k, i) => (
            <label className="option" key={k}>
              {['横向导航', '固定头部', '多标签页', '深色模式'][i]}
              <Toggle
                label={['横向导航', '固定头部', '多标签页', '深色模式'][i]}
                checked={pref[k]}
                change={() => flip(k)}
              />
            </label>
          ))}
        </Panel>
      )}
      {dialog === '退出' && (
        <Panel
          size="confirm"
          title="退出登录"
          action="退出"
          close={() => show('')}
          save={leave}
          busy={task.busy}
        >
          {tabs.some((t) => dirty(t.path))
            ? '有未保存的修改，退出后将丢失。仍要退出吗？'
            : '确认退出当前账号？'}
        </Panel>
      )}
      {dialog === '租户' && (
        <Panel
          title={user.switchTenantId ? '恢复系统管理' : '切换租户'}
          busy={task.busy}
          save={() =>
            task.run(async () => {
              if (!user.switchTenantId && !tenant) throw Error('请选择租户')
              if (
                tabs.some((t) => dirty(t.path)) &&
                !(await confirm('切换身份将清除未保存的修改，确认切换？'))
              )
                return
              await call(account + (user.switchTenantId ? 'switchOneself' : 'switchTenant'), 'params', {
                tenantId: tenant,
              })
              session(token)
              go('/')
            })
          }
          action="确认切换"
          close={() => show('')}
        >
          {!user.switchTenantId &&
            (tenants.isError ? (
              <State error={tenants.error} retry={() => tenants.refetch()} />
            ) : (
              <Pick
                label="选择租户"
                items={list(tenants.data)
                  .filter((t) => String(t.enable) === '1')
                  .map((t) => ({ label: t.tenantName, value: t.id }))}
                value={tenant}
                onChange={choose}
              />
            ))}
          <p>切换后将关闭当前标签页并重新获取权限，未保存的修改会丢失</p>
        </Panel>
      )}
    </div>
  )
}
export function Workspace({
  kit,
  generated,
}: {
  kit: Kit
  generated: Record<string, () => Promise<Generated>>
}) {
  const key = 'opsli-' + kit.edition + '-display'
  const [pref, set] = useState<Pref>(() => {
    try {
      return { ...defaults, ...JSON.parse(localStorage.getItem(key) || '{}') }
    } catch {
      return defaults
    }
  })
  useEffect(watchIdentity, [])
  const epoch = useSession((s) => s.epoch)
  const pages = useMemo(
    () =>
      Object.fromEntries(Object.entries(generated).map(([k, fn]) => [componentKey(k.slice(2)), lazy(fn)])),
    [generated],
  )
  useEffect(() => {
    document.body.className = kit.edition + (pref.dark ? ' dark' : '')
    document.body.toggleAttribute('arco-theme', pref.dark)
    if (pref.dark) document.body.setAttribute('arco-theme', 'dark')
    document.body.style.setProperty('--brand', pref.color)
    localStorage.setItem(key, JSON.stringify(pref))
  }, [pref])
  return (
    <UI.Provider value={kit}>
      <kit.Provider dark={pref.dark} color={pref.color}>
        <QueryClientProvider client={cache}>
          <HashRouter>
            <Suspense fallback={<State loading />}>
              <Shell key={epoch} pages={pages} pref={pref} set={set} />
            </Suspense>
            <Alerts />
          </HashRouter>
        </QueryClientProvider>
      </kit.Provider>
    </UI.Provider>
  )
}

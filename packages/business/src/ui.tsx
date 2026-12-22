import { clientName } from './log-data'
import { Fragment, useLayoutEffect } from 'react'
import {
  useSyncExternalStore,
  createContext,
  useContext,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react'
import type { Row, Choice, Field } from '@opsli/shared'
import { report } from '@opsli/api'
import { useQueries, useQuery } from '@tanstack/react-query'
import { call, sys } from '@opsli/api'
import { list, validate } from '@opsli/shared'
import { LoaderCircle, Inbox, RefreshCw } from 'lucide-react'
export type Content = { children?: ReactNode }
export type ButtonProps = Content & {
  onClick?: () => void
  primary?: boolean
  danger?: boolean
  link?: boolean
  busy?: boolean
  disabled?: boolean
  submit?: boolean
  title?: string
}
export type ControlProps = { field: Field; value: unknown; onChange: (v: unknown) => void }
export type PanelProps = Content & {
  title: string
  close: () => void
  save?: () => void
  busy?: boolean
  wide?: boolean
  size?: 'confirm' | 'small' | 'normal' | 'large' | 'detail'
  dirty?: boolean
  drawer?: 'standard' | 'wide' | 'full'
  action?: string
  back?: () => void
  footer?: ReactNode
}
export type GridProps = {
  rows: Row[]
  cols: { width?: number; fixed?: boolean; title: ReactNode; key: string; render: (r: Row) => ReactNode }[]
  selected?: string[]
  select?: (ids: string[]) => void
  loading: boolean
}
export type ListProps = Content & {
  title: string
  create: ReactNode
  query: ReactNode
  advanced: boolean
  toolbar: ReactNode
  count: number
}
export type LoginProps = { art: ReactNode; form: ReactNode }
export type MenuAction = { label: string; danger?: boolean; disabled?: boolean; run: () => void }
export type NavNode = {
  key: string
  path: string
  label: string
  external: boolean
  icon?: ReactNode
  children: NavNode[]
}
export type TabItem = { key: string; label: string; closable: boolean; icon?: ReactNode }
export type AlertProps = {
  type: 'success' | 'error' | 'info' | 'warning'
  text: ReactNode
  action?: ReactNode
  close?: () => void
  floating?: boolean
}
export interface Kit {
  Steps: ComponentType<{ items: string[]; current: number }>
  Actions: ComponentType<Content & { items: MenuAction[]; label: string }>
  Toggle: ComponentType<{ checked: boolean; label: string; change: () => void }>
  Drawer: ComponentType<
    Content & {
      open: boolean
      width: string
      title: string
      close: () => void
      after: () => void
      footer: ReactNode
    }
  >
  Surface: ComponentType<PanelProps & { open: boolean; width: number; after: () => void }>
  confirm: (message: string) => Promise<boolean>

  ListPage: ComponentType<ListProps>
  LoginPage: ComponentType<LoginProps>
  LoginDialog?: ComponentType<Content & { title: string; close: () => void }>
  edition: string
  Button: ComponentType<ButtonProps>
  Control: ComponentType<ControlProps>
  Panel: ComponentType<PanelProps>
  Grid: ComponentType<GridProps>
  Pager: ComponentType<{
    page: number
    size: number
    total: number
    change: (page: number, size: number) => void
  }>
  Provider: ComponentType<Content & { dark: boolean; color: string }>
  Alert?: ComponentType<AlertProps>
  Tag?: ComponentType<{ tone?: 'default' | 'brand' | 'success' | 'warning' | 'danger'; children: ReactNode }>
  Breadcrumb?: ComponentType<{ items: { label: string; to?: string }[] }>
  TabBar?: ComponentType<{
    items: TabItem[]
    active: string
    onSelect: (key: string) => void
    onClose: (key: string) => void
    menuFor?: (key: string) => MenuAction[]
    extra?: ReactNode
  }>
  NavMenu?: ComponentType<{
    nodes: NavNode[]
    active: string
    horizontal: boolean
    dark: boolean
    onNavigate: (path: string) => void
    highlightPath?: string
  }>
  StateView?: ComponentType<{ loading?: boolean; error?: Error | null; retry?: () => void }>
}
export const UI = createContext<Kit | null>(null)
export const useUI = () => useContext(UI)!
export function useTask() {
  const [busy, set] = useState(false),
    lock = useRef(false)
  async function run(job: () => Promise<unknown>) {
    if (lock.current) return
    lock.current = true
    set(true)
    try {
      await job()
    } catch (e) {
      report(e)
    } finally {
      lock.current = false
      set(false)
    }
  }
  return { busy, run }
}
function dictionary(dict?: string) {
  return {
    queryKey: ['dict', dict],
    enabled: !!dict,
    queryFn: async () =>
      list(await call(sys + 'dict/getDictListByCode', 'get', { typeCode: dict })).map((r) => ({
        label: String(r.dictName),
        value: String(r.dictValue),
      })),
    staleTime: 300000,
  }
}
export function useDict(dict?: string) {
  return useQuery(dictionary(dict))
}

export function useFilterChoices(fields: Field[], enabled: boolean) {
  const codes = [...new Set(fields.flatMap((f) => (enabled && f.dict ? [f.dict] : [])))]
  const options = useQueries({ queries: codes.map((code) => dictionary(code)) })
  return fields.map((field) => {
    if (!enabled || !field.dict) return field
    return { ...field, choices: options[codes.indexOf(field.dict)].data ?? [] }
  })
}
export function focusInvalid(root?: HTMLElement | null) {
  requestAnimationFrame(() => {
    const el = (root || document).querySelector<HTMLElement>('.invalid input,.invalid textarea,.invalid [tabindex]')
    if (!el) return
    el.scrollIntoView({ block: 'nearest' })
    el.focus()
  })
}
export function Input(p: ControlProps) {
  const { Control } = useUI(),
    q = useDict(p.field.dict)
  const choices = p.field.choices || q.data || (p.field.dict ? [] : undefined)
  const radio =
    p.field.autoRadio &&
    choices &&
    choices.length >= 2 &&
    choices.length <= 3 &&
    choices.every((c) => c.label.length <= 8)
  return (
    <>
      <Control {...p} field={{ ...p.field, choices, kind: radio ? 'radio' : p.field.kind }} />
      {q.isError && (
        <button type="button" onClick={() => q.refetch()}>
          重新加载字典
        </button>
      )}
    </>
  )
}
export function Value({ field, value }: { field: Field; value: unknown }) {
  const { data } = useDict(field.dict)
  const kit = useContext(UI)
  if (value == null || value === '') return <>—</>
  if (field.alternatives && Array.isArray(value)) {
    const label = value
      .map((v) => (field.choices || data)?.find((o) => o.value === v)?.label || v)
      .join(' 或 ')
    return (
      <span className="cell-text" title={label}>
        {label}
      </span>
    )
  }
  const options = field.choices || data
  const label = !options
    ? String(value)
    : String(value)
        .split(',')
        .map((k) => options?.find((o) => o.value === k)?.label || k)
        .join('、')
  if (field.kind === 'bool') {
    if (kit?.Tag) return <kit.Tag tone={String(value) === '1' ? 'success' : 'default'}>{label}</kit.Tag>
    return <span className={'pill v' + value}>{label}</span>
  }
  return (
    <span className="cell-text" title={label}>
      {field.key === 'userAgent' ? clientName(label) : label}
    </span>
  )
}
const utf8Encoder = new TextEncoder()
export function utf8Bytes(val: string) {
  return utf8Encoder.encode(val).length
}
export function passwordChecks(val: string) {
  return [
    { key: 'len', label: '≥6位', ok: val.length >= 6 },
    { key: 'upper', label: '大写', ok: /[A-Z]/.test(val) },
    { key: 'lower', label: '小写', ok: /[a-z]/.test(val) },
    { key: 'digit', label: '数字', ok: /\d/.test(val) },
    { key: 'symbol', label: '特殊字符', ok: /[!@#$%^&*?.]/.test(val) },
  ]
}
export function Fields({
  editGroup,
  fields,
  row,
  set,
  errors = {},
}: {
  editGroup?: (key: string) => void
  errors?: Record<string, string>
  fields: Field[]
  row: Row
  set: (r: Row) => void
}) {
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({})
  const dirtyKeys = useRef(new Set<string>())
  const runFieldCheck = (f: Field, snapshot: Row) => {
    if (f.readonly) return
    const val = String(snapshot[f.key] ?? '').trim()
    const isPicker = !!(f.choices || f.dict || f.kind === 'date' || f.kind === 'datetime')
    if (!val && (isPicker || !dirtyKeys.current.has(f.key))) return
    const msg = validate([f], {
      [f.key]: snapshot[f.key],
      ...(f.key === 'verifyPassword' ? { password: snapshot.password, newPassword: snapshot.newPassword } : {}),
    })
    setLocalErrors((prev) => {
      if (!msg && !prev[f.key]) return prev
      if (msg === prev[f.key]) return prev
      const next = { ...prev }
      if (msg) next[f.key] = msg
      else delete next[f.key]
      return next
    })
  }
  return (
    <div className="fields">
      {fields.map((f) => {
        const val = String(row[f.key] ?? '')
        const err = errors[f.key] || localErrors[f.key]
        const Container = f.autoRadio ? 'div' : 'label'
        const bytes = f.kind === 'textarea' && f.max ? utf8Bytes(val) : 0
        const checks = f.rule === 'password' && val ? passwordChecks(val) : null
        const okCount = checks ? checks.filter((c) => c.ok).length : 0
        const strength = okCount >= 5 ? 3 : okCount >= 3 ? 2 : 1
        return (
          <Fragment key={f.key}>
            {f.group && <h3 className="field-heading">{f.group}</h3>}
            <Container
              key={f.key}
              className={
                (f.autoRadio ? 'auto-choice ' : '') +
                (f.kind === 'textarea' || f.span === 2 ? 'span ' : '') +
                (err ? 'invalid' : '')
              }
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) runFieldCheck(f, row)
              }}
            >
              <span className="field-label-row">
                <span>
                  {f.required && <i>* </i>}
                  {f.label}
                </span>
                {f.kind === 'textarea' && f.max && (
                  <em className={'field-counter' + (bytes > f.max ? ' over' : '')}>
                    {bytes} / {f.max} 字节
                  </em>
                )}
              </span>
              {editGroup && f.alternatives && Array.isArray(row[f.key]) ? (
                <button
                  className="filter-group-trigger"
                  type="button"
                  aria-label={'编辑' + f.label + '组合条件'}
                  onClick={() => editGroup(f.key)}
                >
                  <Value field={f} value={row[f.key]} />
                </button>
              ) : (
                <Input
                  field={f}
                  value={row[f.key]}
                  onChange={(v) => {
                    dirtyKeys.current.add(f.key)
                    setLocalErrors((prev) => {
                      if (
                        !prev[f.key] &&
                        !((f.key === 'password' || f.key === 'newPassword') && prev.verifyPassword)
                      )
                        return prev
                      const next = { ...prev }
                      delete next[f.key]
                      if (f.key === 'password' || f.key === 'newPassword') delete next.verifyPassword
                      return next
                    })
                    set({ ...row, [f.key]: v })
                  }}
                />
              )}
              {checks && (
                <div className={'pw-meter s' + strength} aria-label="密码强度提示">
                  <div className="pw-bars">
                    <i />
                    <i />
                    <i />
                  </div>
                  <div className="pw-tags">
                    {checks.map((c) => (
                      <span key={c.key} className={c.ok ? 'ok' : ''}>
                        {c.ok ? '✓ ' : ''}
                        {c.label}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {err ? <small className="danger-text">{err}</small> : f.hint && <small className="field-hint">{f.hint}</small>}
            </Container>
          </Fragment>
        )
      })}
    </div>
  )
}
export function Pick({
  label,
  value,
  items,
  onChange,
  multi = false,
  disabled = false,
}: {
  label: string
  items: Choice[]
  value: unknown
  onChange: (v: string) => void
  multi?: boolean
  disabled?: boolean
}) {
  return (
    <Input
      field={{ label, key: label, choices: items, kind: multi ? 'multi' : '', readonly: disabled }}
      value={value}
      onChange={(v) => onChange(String(v ?? ''))}
    />
  )
}
export function State({
  loading,
  error,
  retry,
}: {
  loading?: boolean
  error?: Error | null
  retry?: () => void
}) {
  const kit = useContext(UI)
  if (kit?.StateView) return <kit.StateView loading={loading} error={error} retry={retry} />
  return (
    <section className="empty" role="status">
      {loading ? <LoaderCircle className="spin" /> : <Inbox />}
      {loading ? '加载中…' : error?.message || '暂无数据'}
      {!loading && retry && (
        <button onClick={retry}>
          <RefreshCw size={14} />
          重新加载
        </button>
      )}
    </section>
  )
}
export function Segments({
  items,
  value,
  onChange,
}: {
  items: string[]
  value: number
  onChange: (v: number) => void
}) {
  const nav = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const root = nav.current
    const active = root?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!root || !active) return
    const sync = () => {
      root.style.setProperty('--seg-x', active.offsetLeft + 'px')
      root.style.setProperty('--seg-y', active.offsetTop + 'px')
      root.style.setProperty('--seg-w', active.offsetWidth + 'px')
      root.style.setProperty('--seg-h', active.offsetHeight + 'px')
      root.dataset.ready = 'true'
    }
    sync()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(sync)
    observer.observe(root)
    observer.observe(active)
    return () => observer.disconnect()
  }, [value, items.length])
  return (
    <nav className="segments" ref={nav}>
      {items.map((s, i) => (
        <button type="button" key={s} aria-pressed={value === i} onClick={() => onChange(i)}>
          {s}
        </button>
      ))}
    </nav>
  )
}
const screenQuery = '(min-width: 901px)'
function subscribeWidth(listener: () => void) {
  const mq = matchMedia(screenQuery)
  mq.addEventListener('change', listener)
  return () => mq.removeEventListener('change', listener)
}
export function useWide() {
  return useSyncExternalStore(subscribeWidth, () => matchMedia(screenQuery).matches)
}

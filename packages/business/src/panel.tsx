import {
  createContext,
  useContext,
  useLayoutEffect,
  type MutableRefObject,
  useState,
  useEffect,
  useRef,
  type KeyboardEvent,
} from 'react'
import { useUI, type PanelProps } from './ui'
import { useActive } from './view'
export const Dismiss = createContext<MutableRefObject<null | (() => void)> | null>(null)
const sizes = { confirm: 400, small: 460, normal: 600, large: 720, detail: 820 }
export function Panel({
  children,
  close,
  save,
  busy,
  drawer,
  dirty,
  back,
  size = 'normal',
  ...rest
}: PanelProps) {
  const { Surface, Drawer, Button, confirm } = useUI()
  const [open, setOpen] = useState(true)
  const active = useActive()
  const dismiss = useContext(Dismiss)
  useLayoutEffect(() => {
    if (!dismiss || !active) return
    dismiss.current = () => setOpen(false)
    return () => {
      dismiss.current = null
    }
  }, [dismiss, active])
  useLayoutEffect(() => {
    const node = body.current
    if (!active || !node) return
    const trigger = document.activeElement
    node.focus({ preventScroll: true })
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [active])
  // A closed Select can consume Escape before the library's modal handler.
  useLayoutEffect(() => {
    if (!active || !open) return
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || pending.current) return
      const top = Array.from(document.querySelectorAll<HTMLElement>('.arco-modal,.ant-modal,.opsli-drawer'))
        .filter((el) => el.offsetWidth)
        .at(-1)
      if (!top?.contains(body.current) || body.current?.querySelector('.full-editor')) return
      if (
        top.querySelector(
          '.arco-select-focused.arco-select-open,.ant-select-open,[aria-expanded=true][role=combobox]',
        ) ||
        Array.from(
          document.querySelectorAll<HTMLElement>(
            '.arco-select-popup,.ant-picker-dropdown,.arco-picker-container',
          ),
        ).some((node) => node.offsetWidth && getComputedStyle(node).visibility === 'visible')
      )
        return
      e.preventDefault()
      e.stopPropagation()
      void cancel()
    }
    window.addEventListener('keydown', escape, true)
    return () => window.removeEventListener('keydown', escape, true)
  })
  const pending = useRef(false)
  const body = useRef<HTMLDivElement>(null)
  const cancel = async () => {
    if (busy || pending.current || !open) return
    pending.current = true
    if (!dirty || (await confirm('放弃未保存的修改？'))) {
      setOpen(false)
    }
    pending.current = false
  }
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  function key(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing || e.defaultPrevented) return
    if (
      e.key === 'Enter' &&
      e.target instanceof HTMLInputElement &&
      e.target.type !== 'search' &&
      !e.target.closest(
        'form,[role=combobox],.arco-select,.ant-select,.arco-picker,.ant-picker,.cm-editor',
      ) &&
      save &&
      !busy
    ) {
      e.preventDefault()
      save()
    }
  }
  const content = (
    <div
      className={drawer ? 'panel-content drawer-content' : 'panel-content'}
      data-size={size}
      ref={body}
      tabIndex={-1}
      onKeyDown={key}
      data-dirty={!!dirty}
    >
      <Dismiss.Provider value={null}>{children}</Dismiss.Provider>
    </div>
  )
  if (!active) return null
  if (drawer)
    return (
      <Drawer
        open={open}
        width={
          drawer === 'full'
            ? '100vw'
            : drawer === 'wide'
              ? 'min(1220px, max(920px, 78vw), 96vw)'
              : 'min(760px, 96vw)'
        }
        title={rest.title}
        close={cancel}
        after={close}
        footer={
          rest.footer ?? (
            <div className="drawer-actions">
              <Button disabled={busy} onClick={cancel}>
                {save ? '取消' : '关闭'}
              </Button>
              {save && (
                <Button primary busy={busy} onClick={save}>
                  {rest.action || '保存'}
                </Button>
              )}
            </div>
          )
        }
      >
        {content}
      </Drawer>
    )
  return (
    <Surface
      {...rest}
      footer={
        rest.footer ??
        (back && (
          <div className="step-footer">
            <Button disabled={busy} onClick={cancel}>
              取消
            </Button>
            <Button disabled={busy} onClick={back}>
              上一步
            </Button>
            <Button primary busy={busy} onClick={save}>
              {rest.action || '保存'}
            </Button>
          </div>
        ))
      }
      open={open}
      width={rest.wide ? 1140 : sizes[size]}
      after={close}
      close={cancel}
      save={save}
      busy={busy}
    >
      {content}
    </Surface>
  )
}

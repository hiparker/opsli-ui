import { useEffect, useRef, useState } from 'react'
import { ArrowRight, LockKeyhole } from 'lucide-react'
import { useUI } from './ui'
import './quick-login.css'

// 仅开发模式加载，与 Vue 2 LoginTips 的初始化账号保持一致
const accounts = [
  ['system', '超级管理员', '演示环境不可用'],
  ['admin', '系统管理员', ''],
  ['tenant', '租户总管理员', ''],
  ['demo', '租户管理员', '全部数据'],
  ['dept', '部门管理员', '部门数据'],
  ['songyi', '租户职工', '仅本人数据'],
] as const

type Props = { busy: boolean; select: (name: string, password: string) => void }
export default function QuickLogin({ busy, select }: Props) {
  const { LoginDialog } = useUI()
  const [open, show] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const form = trigger.current?.form
    if (
      !form ||
      form.contains(document.activeElement) ||
      form.querySelector('input:not(:placeholder-shown)')
    )
      return
    const timer = window.setTimeout(() => show(true), 2000)
    const cancel = () => window.clearTimeout(timer)
    const events = ['focusin', 'pointerdown', 'input', 'keydown']
    for (const event of events) form.addEventListener(event, cancel)
    return () => {
      cancel()
      for (const event of events) form.removeEventListener(event, cancel)
    }
  }, [])
  function close() {
    show(false)
    trigger.current?.focus()
  }
  return (
    <>
      <button
        ref={trigger}
        className="quick-trigger"
        type="button"
        disabled={busy}
        onClick={() => show(true)}
      >
        快速登录
      </button>
      {open && LoginDialog && (
        <LoginDialog title="快速登录" close={close}>
          <p className="quick-hint">仅开发环境可用，选择演示账号直接登录</p>
          <div className="quick-accounts">
            {accounts.map(([name, role, scope]) => {
              const locked = name === 'system'
              return (
                <button
                  key={name}
                  type="button"
                  disabled={locked || busy}
                  onClick={() => {
                    show(false)
                    select(name, 'Aa123456.')
                  }}
                >
                  <span>
                    <strong>{role}</strong>
                    <small>
                      {name}
                      {scope && ' · ' + scope}
                    </small>
                  </span>
                  {locked ? <LockKeyhole size={16} /> : <ArrowRight size={16} />}
                </button>
              )
            })}
          </div>
        </LoginDialog>
      )}
    </>
  )
}

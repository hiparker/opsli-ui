import { lazy, Suspense, useRef, useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useUI, Input, focusInvalid, useTask, Segments } from './ui'
import { base, call, login, sendCode } from '@opsli/api'
import { safeRedirect } from '@opsli/core'
import { validate } from '@opsli/shared'
import { ArrowRight, ArrowUpRight, Code2, Table2 } from 'lucide-react'
import mark from './brand/opsli.svg'

const QuickLogin = lazy(() => import('./quick-login'))

export function Brand({ tag }: { tag?: string }) {
  return (
    <div className="brand">
      <img src={mark} width="36" height="36" alt="" />
      OPSLI
      {tag && <span className="brand-tag">{tag}</span>}
    </div>
  )
}
export function CodeButton({ send }: { send: () => Promise<unknown> }) {
  const [left, set] = useState(0),
    { busy, run } = useTask()
  useEffect(() => {
    if (left) {
      const id = setTimeout(() => set(left - 1), 1000)
      return () => clearTimeout(id)
    }
  }, [left])
  return (
    <button
      type="button"
      className="send"
      disabled={busy || !!left}
      onClick={() =>
        run(async () => {
          if ((await send()) === false) return
          set(60)
        })
      }
    >
      {left ? left + ' 秒' : '发送验证码'}
    </button>
  )
}
export function Login() {
  const { edition, Button, LoginPage } = useUI(),
    ar = edition === 'arco',
    navigate = useNavigate(),
    [params] = useSearchParams()
  const [mode, tab] = useState(0),
    [name, set] = useState(''),
    [password, pw] = useState(''),
    [verificationCode, code] = useState(''),
    [captcha, image] = useState(false),
    [uuid, refresh] = useState(() => crypto.randomUUID()),
    [ts, stamp] = useState(Date.now),
    [errors, mark] = useState<Record<string, string>>({}),
    formRef = useRef<HTMLFormElement>(null)
  const { run, busy } = useTask()
  const channel = ['', 'mobile', 'email'][mode],
    label = ['用户名 / 手机号 / 邮箱', '手机号', '邮箱'][mode]
  const validatePrincipal = (v = name) =>
    validate([{ key: 'name', label, required: true, kind: channel }], { name: v })
  const submit = (preset?: { name: string; password: string }) => {
    const principal = (preset?.name ?? name).trim()
    const secret = preset?.password ?? password
    const byCode = !preset && !!mode
    if (preset) {
      mark({})
      tab(0)
      set(principal)
      pw(secret)
      code('')
      if (captcha) return
    } else {
      const nextErr: Record<string, string> = {}
      const principalErr = validatePrincipal(principal)
      if (principalErr) nextErr.principal = principalErr
      if (!byCode && !secret.trim()) nextErr.password = '请输入密码'
      if ((byCode || captcha) && !verificationCode.trim()) nextErr.code = '请输入验证码'
      if (Object.keys(nextErr).length) {
        mark(nextErr)
        focusInvalid(formRef.current)
        return
      }
      mark({})
    }
    void run(async () => {
      try {
        await login(
          {
            principal,
            verificationCode: preset ? '' : verificationCode,
            ...(!byCode ? { password: secret, uuid } : {}),
          },
          byCode,
        )
        navigate(safeRedirect(params.get('redirect')), { replace: true })
      } catch (e) {
        if (!byCode) {
          const limit = await call('/system/slipCount', 'get', { username: principal }).catch(() => null)
          if (captcha || (limit && limit.curr >= limit.base)) {
            image(true)
            refresh(crypto.randomUUID())
            stamp(Date.now())
            code('')
          }
        }
        throw e
      }
    })
  }
  return (
    <LoginPage
      art={
        <section className="art">
          <Brand />
          <div className="hero-stage">
            <div className="hero-copy">
              <h1>{ar ? '协作有序，开发高效' : '专注业务，轻松管理'}</h1>
              <p>从组织权限到代码生成，一个工作台统一管理</p>
            </div>
            <div className="capability-deck" aria-hidden="true">
              <div className="cap-card">
                <div className="cap-head">
                  <span>RBAC 多租户权限</span>
                  <span className="cap-dot" />
                </div>
                <div className="cap-pills">
                  <span>系统管理员</span>
                  <span>数据域隔离</span>
                </div>
              </div>
              <div className="cap-card">
                <div className="cap-head">
                  <span>可视化代码生成</span>
                  <span className="cap-icons">
                    <Code2 size={14} />
                    <Table2 size={14} />
                  </span>
                </div>
                <div className="cap-bar">
                  <i />
                  <span>模板向导</span>
                </div>
              </div>
              <div className="cap-card">
                <div className="cap-head">
                  <span>实时系统监控</span>
                  <span className="cap-stat">
                    <strong>SLA</strong>
                  </span>
                </div>
                <svg className="cap-spark" viewBox="0 0 160 32" fill="none">
                  <path
                    d="M2 24 C 24 24, 34 10, 56 14 C 76 18, 92 6, 114 11 C 132 15, 144 5, 158 7"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    style={{ color: ar ? '#165dff' : '#38bdf8' }}
                  />
                  <circle cx="158" cy="7" r="3" fill={ar ? '#165dff' : '#38bdf8'} />
                </svg>
              </div>
            </div>
          </div>
          <div className="art-foot">
            OPSLI 快速开发平台 ·{' '}
            <a
              href={ar ? 'https://arco.design' : 'https://ant.design/index-cn'}
              target="_blank"
              rel="noopener noreferrer"
            >
              {ar ? 'ARCO DESIGN' : 'ANT DESIGN'}
            </a>
          </div>
        </section>
      }
      form={
        <form
          ref={formRef}
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <Brand />
          <h1>欢迎登录</h1>
          <p className="muted">使用你的账号进入 OPSLI 管理后台</p>
          <Segments
            value={mode}
            items={['账号密码', '手机验证码', '邮箱验证码']}
            onChange={(i) => {
              tab(i)
              set('')
              pw('')
              code('')
              mark({})
            }}
          />
          <label
            className={errors.principal ? 'invalid' : ''}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null) && name.trim()) {
                const msg = validatePrincipal(name)
                if (msg) mark((p) => ({ ...p, principal: msg }))
              }
            }}
          >
            {label}
            <Input
              field={{ key: 'principal', label }}
              value={name}
              onChange={(v) => {
                set(String(v))
                if (errors.principal)
                  mark((p) => {
                    const next = { ...p }
                    delete next.principal
                    return next
                  })
              }}
            />
            {errors.principal && <small className="danger-text">{errors.principal}</small>}
          </label>
          {!mode && (
            <label className={errors.password ? 'invalid' : ''}>
              密码
              <Input
                field={{ key: 'password', label: '密码', kind: 'password' }}
                value={password}
                onChange={(v) => {
                  pw(String(v))
                  if (errors.password)
                    mark((p) => {
                      const next = { ...p }
                      delete next.password
                      return next
                    })
                }}
              />
              {errors.password && <small className="danger-text">{errors.password}</small>}
            </label>
          )}
          {(!!mode || captcha) && (
            <label className={errors.code ? 'invalid' : ''}>
              验证码
              <div className="flex">
                <Input
                  field={{ key: 'code', label: '验证码' }}
                  value={verificationCode}
                  onChange={(v) => {
                    code(String(v))
                    if (errors.code)
                      mark((p) => {
                        const next = { ...p }
                        delete next.code
                        return next
                      })
                  }}
                />
                {mode ? (
                  <CodeButton
                    key={channel}
                    send={async () => {
                      const msg = validatePrincipal(name)
                      if (msg) {
                        mark((p) => ({ ...p, principal: msg }))
                        focusInvalid(formRef.current)
                        return false
                      }
                      return sendCode(channel, name)
                    }}
                  />
                ) : (
                  <button type="button" title="刷新验证码" onClick={() => stamp(Date.now())}>
                    <img alt="验证码" src={base + '/captcha?uuid=' + uuid + '&timestamp=' + ts} />
                  </button>
                )}
              </div>
              {errors.code && <small className="danger-text">{errors.code}</small>}
            </label>
          )}
          <Button submit primary busy={busy}>
            登录 <ArrowRight size={17} />
          </Button>
          <div className="between">
            {QuickLogin && (
              <Suspense fallback={null}>
                <QuickLogin busy={busy} select={(name, password) => submit({ name, password })} />
              </Suspense>
            )}
            {import.meta.env.DEV && <a href="#/register">注册演示</a>}
            <a href="https://www.opsli.com" target="_blank" rel="noreferrer">
              访问官网 <ArrowUpRight size={14} />
            </a>
          </div>
        </form>
      }
    />
  )
}

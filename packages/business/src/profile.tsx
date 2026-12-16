import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Camera,
  Shield,
  Building2,
  KeyRound,
  ShieldCheck,
  Mail,
  Smartphone,
  AtSign,
} from 'lucide-react'
import { account, api, bootstrap, call, sendCode } from '@opsli/api'
import { notify, useSession } from '@opsli/core'
import { parseFields, validate, validateAll, list, type Row, type Field } from '@opsli/shared'
import { Fields, focusInvalid, useTask, useUI, Segments } from './ui'
import { CodeButton } from './login'
import Avatar, { Face } from './avatar'

const kinds = ['修改密码', '找回密码', '修改邮箱', '修改手机']

function Security({ mode, close, done }: { mode: number; close: () => void; done: () => Promise<void> }) {
  const { Panel, Button } = useUI(),
    { busy, run } = useTask()
  const [row, set] = useState<Row>({}),
    [errors, mark] = useState<Record<string, string>>({}),
    [channel, switchTo] = useState(0),
    formRef = useRef<HTMLFormElement>(null)
  const old = channel ? 'mobile' : 'email',
    target = mode === 2 ? 'email' : 'mobile',
    verify = mode > 0 && !row.certificate
  const auth = api + 'operation/auth/' + old + '/'
  const fields: Field[] = parseFields(
    verify
      ? 'verificationCode!:验证码'
      : mode < 2
        ? (mode === 0 ? 'oldPassword!:原密码:password ' : '') +
          'newPassword!:新密码:password verifyPassword!:确认密码:password'
        : (mode === 2 ? 'email!:新邮箱:email' : 'mobile!:新手机号:mobile') + ' verificationCode!:新验证码',
  ).map((f) =>
    f.key === 'newPassword'
      ? { ...f, rule: 'password', hint: '至少6位，需包含大小写字母、数字和特殊字符' }
      : f.key === 'verificationCode'
        ? { ...f, rule: 'integer' }
        : f,
  )
  const save = () => {
    const err = validate(fields, row)
    if (err) {
      mark(validateAll(fields, row))
      focusInvalid(formRef.current)
      return
    }
    if (verify && !/^\d+$/.test(row.verificationCode)) {
      mark({ verificationCode: '验证码应为数字' })
      focusInvalid(formRef.current)
      return
    }
    void run(async () => {
      if (verify) {
        const certificate = await call(auth + 'check-code/1/' + row.verificationCode, 'post')
        set({ certificate })
        mark({})
        return
      }
      await call(
        account + ['updatePassword', 'updatePasswordByForget', 'updateEmail', 'updateMobile'][mode],
        'secure',
        row,
      )
      await done()
    })
  }
  return (
    <Panel size="small" title={kinds[mode]} close={close} busy={busy} dirty={Object.keys(row).length > 0}>
      {verify && (
        <>
          <p>请先验证当前绑定的联系方式</p>
          <Segments
            value={channel}
            items={['邮箱验证', '手机验证']}
            onChange={(v) => {
              if (!busy && v !== channel) {
                set({})
                mark({})
                switchTo(v)
              }
            }}
          />
        </>
      )}
      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <Fields
          fields={fields}
          errors={errors}
          row={row}
          set={(next) => {
            mark(
              Object.fromEntries(
                Object.entries(errors).filter(
                  ([key]) => row[key] === next[key] && !(key === 'verifyPassword' && row.newPassword !== next.newPassword),
                ),
              ),
            )
            set(next)
          }}
        />
        <div className="between">
          {(verify || mode > 1) && (
            <CodeButton
              key={verify ? old + '-old' : target}
              send={async () => {
                if (!verify) {
                  const tf = fields.find((f) => f.key === target)
                  if (tf && validate([tf], row)) {
                    mark((prev) => ({ ...prev, ...validateAll([tf], row) }))
                    focusInvalid(formRef.current)
                    return false
                  }
                }
                return verify ? call(auth + 'create-code/1', 'post') : sendCode(target, row[target], '1')
              }}
            />
          )}
          <Button primary busy={busy} submit>
            {verify ? '验证身份' : '提交修改'}
          </Button>
        </div>
      </form>
    </Panel>
  )
}

export default function Profile() {
  const user = useSession((s) => s.user)!,
    { Button, Tag } = useUI(),
    { run, busy } = useTask(),
    [mode, open] = useState(-1),
    [draft, edit] = useState<Row>(),
    [errors, mark] = useState<Record<string, string>>({}),
    profileBox = useRef<HTMLDivElement>(null)
  const org = useQuery({ queryKey: ['my-org'], queryFn: () => call(account + 'getOrg') })
  const close = () => open(-1),
    done = async () => {
      await bootstrap()
      close()
      if (mode < 0) {
        edit(undefined)
        mark({})
      }
      notify('资料已更新')
    }
  const fields: Field[] = parseFields('realName!:姓名 sign:个人签名:textarea').map((f) =>
    f.key === 'realName'
      ? { ...f, rule: 'name', max: 50 }
      : { ...f, span: 2, max: 255, hint: '最多 255 字节，将展示在左侧个人名片中' },
  )
  const changed =
    !!draft && fields.some((f) => (draft[f.key] ?? '') !== (user[f.key as keyof typeof user] ?? ''))

  const rawRoles = user.roleNames ?? user.roles
  const roleList = Array.isArray(rawRoles)
    ? rawRoles.map(String).filter(Boolean)
    : typeof rawRoles === 'string'
      ? rawRoles
          .split(/[,，、]/)
          .map((s) => s.trim())
          .filter(Boolean)
      : []

  const orgText = list(org.data)
    .map((o) => o.orgName)
    .join(' / ') || org.data?.orgName || '未分配'

  const boundCount = 1 + (user.email ? 1 : 0) + (user.mobile ? 1 : 0)
  const securityRatio = Math.round((boundCount / 3) * 100)
  const securityTone =
    boundCount === 3
      ? { label: '安全等级 · 完善', cls: 'ok', color: 'var(--ok)' }
      : boundCount === 2
        ? { label: '安全等级 · 较高', cls: 'brand', color: 'var(--brand)' }
        : { label: '安全等级 · 中等', cls: 'warn', color: 'var(--warn)' }

  const currentSign = (draft?.sign ?? user.sign ?? '') as string

  const securityItems = [
    {
      icon: KeyRound,
      title: '登录密码',
      badge: { text: '已设置', cls: 'ok' },
      desc: '当前登录账号：' + user.username,
      action: kinds[0],
    },
    {
      icon: ShieldCheck,
      title: '密码找回',
      badge: user.email || user.mobile ? { text: '可用', cls: 'ok' } : { text: '需绑定方式', cls: 'warn' },
      desc: '通过已绑定的邮箱或手机验证后重置密码',
      action: kinds[1],
    },
    {
      icon: Mail,
      title: '绑定邮箱',
      badge: user.email ? { text: '已绑定', cls: 'ok' } : { text: '未绑定', cls: 'warn' },
      desc: user.email || '绑定常用邮箱，用于登录提醒与安全校验',
      action: kinds[2],
    },
    {
      icon: Smartphone,
      title: '绑定手机',
      badge: user.mobile ? { text: '已绑定', cls: 'ok' } : { text: '未绑定', cls: 'warn' },
      desc: user.mobile || '绑定手机号，支持短信验证码与快捷登录',
      action: kinds[3],
    },
  ]

  return (
    <section>
      <div className="heading">
        <h1>个人中心</h1>
      </div>
      <div className="profile-page" data-dirty={changed}>
        <aside className="board profile-card">
          <div className="profile-cover" aria-hidden="true" />
          <div className="profile-hero">
            <button
              type="button"
              className="profile-avatar-btn"
              aria-label="编辑头像"
              onClick={() => open(4)}
            >
              <Face />
              <span className="profile-avatar-overlay" aria-hidden="true">
                <Camera size={14} />
              </span>
            </button>
            <div className="profile-identity">
              <h2>{user.realName || user.username}</h2>
              <span className="profile-handle">
                <AtSign size={12} />
                {user.username}
              </span>
            </div>
            <p className="profile-bio">{currentSign.trim() || '暂无个人签名，可在右侧填写个人简介'}</p>
            <Button onClick={() => open(4)}>
              <Camera size={14} />
              更换头像
            </Button>
          </div>

          <dl className="profile-meta-list">
            <div>
              <dt>
                <Shield size={14} />
                <span>角色身份</span>
              </dt>
              <dd className="profile-role-tags">
                {roleList.length ? (
                  roleList.map((r) =>
                    Tag ? (
                      <Tag key={r} tone="brand">
                        {r}
                      </Tag>
                    ) : (
                      <span className="role-chip" key={r}>
                        {r}
                      </span>
                    ),
                  )
                ) : (
                  <span className="muted">未分配</span>
                )}
              </dd>
            </div>
            <div>
              <dt>
                <Building2 size={14} />
                <span>所属组织</span>
              </dt>
              <dd>
                {org.isError ? (
                  <button type="button" className="query-more" onClick={() => org.refetch()}>
                    重新加载组织
                  </button>
                ) : org.isPending ? (
                  <span className="muted">加载中…</span>
                ) : (
                  orgText
                )}
              </dd>
            </div>
          </dl>

          <div className="profile-security-meter">
            <div className="between">
              <span className={'sec-meter-label ' + securityTone.cls}>{securityTone.label}</span>
              <span className="sec-meter-score">{boundCount} / 3 项已保护</span>
            </div>
            <div className="sec-meter-track" aria-hidden="true">
              <i style={{ width: securityRatio + '%', background: securityTone.color }} />
            </div>
          </div>
        </aside>

        <div className="profile-main">
          <article className="board profile-section">
            <div className="section-head">
              <div>
                <h2>基本资料</h2>
                <p>用于工作台展示、审批记录与操作署名</p>
              </div>
              {changed && <span className="sec-badge warn">未保存更改</span>}
            </div>
            <div className="profile-fields" ref={profileBox}>
              <Fields
                fields={fields}
                errors={errors}
                row={draft || user}
                set={(next) => {
                  const base = draft || user
                  mark(Object.fromEntries(Object.entries(errors).filter(([key]) => base[key] === next[key])))
                  edit(next)
                }}
              />
            </div>
            <div className="profile-form-actions">
              <Button
                primary
                disabled={!changed}
                busy={busy}
                onClick={() => {
                  const row = draft || user
                  const error = validate(fields, row)
                  if (error) {
                    mark(validateAll(fields, row))
                    focusInvalid(profileBox.current)
                    return
                  }
                  void run(async () => {
                    await call(
                      account + 'updateSelf',
                      'post',
                      Object.fromEntries(['id', 'version', 'realName', 'sign'].map((k) => [k, row[k]])),
                    )
                    await done()
                  })
                }}
              >
                保存资料
              </Button>
              {changed && (
                <Button
                  disabled={busy}
                  onClick={() => {
                    edit(undefined)
                    mark({})
                  }}
                >
                  撤销修改
                </Button>
              )}
            </div>
          </article>

          <article className="board profile-section">
            <div className="section-head">
              <div>
                <h2>账号安全</h2>
                <p>管理登录凭证、找回校验与联系方式绑定</p>
              </div>
            </div>
            <div className="security-list">
              {securityItems.map((item, i) => {
                const Icon = item.icon
                return (
                  <div className="security-row" key={item.title}>
                    <div className="security-info">
                      <span className="security-icon" aria-hidden="true">
                        <Icon size={16} />
                      </span>
                      <div className="security-copy">
                        <div className="security-title-row">
                          <strong>{item.title}</strong>
                          <span className={'sec-badge ' + item.badge.cls}>{item.badge.text}</span>
                        </div>
                        <div className="security-desc">{item.desc}</div>
                      </div>
                    </div>
                    <Button onClick={() => open(i)}>{item.action}</Button>
                  </div>
                )
              })}
            </div>
          </article>
        </div>
      </div>

      {mode === 4 ? (
        <Avatar done={done} close={close} />
      ) : (
        mode >= 0 && <Security mode={mode} done={done} close={close} />
      )}
    </section>
  )
}

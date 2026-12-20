import { useLocation, useNavigate } from 'react-router-dom'
import { AiGlobal } from './ai-global'
import { canSetGlobalAi } from './ai-menu'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, call, sys } from '@opsli/api'
import { notify, useSession, allowed } from '@opsli/core'
import { parseFields, validate, validateAll, type Field, type Row } from '@opsli/shared'
import { Fields, focusInvalid, Segments, State, useUI, useTask } from './ui'
const groups = [
  [
    '系统默认',
    'def_pass:默认重置密码:password def_role:默认角色编号 storage_type:文件存储位置:@storage_type',
  ],
  [
    '接口加密',
    'crypto_asymmetric:加密算法:@crypto_asymmetric crypto_asymmetric_public_key:公钥:textarea crypto_asymmetric_private_key:私钥:password',
  ],
  [
    'SMTP 服务',
    'email_smtp:SMTP地址 email_port:端口:number email_ssl_enable:启用SSL:bool email_account:邮箱账号 email_password:邮箱密码:password email_addresser:发件人',
  ],
  ['发信测试', 'to!:收件人:email subject!:主题 content!:正文:textarea'],
  ['本地存储', 'storage_local_domain:访问域名 storage_local_path_prefix:路径前缀'],
  [
    '又拍云',
    'storage_upyun_domain:访问域名 storage_upyun_path_prefix:路径前缀 storage_upyun_bucket_name:服务名称 storage_upyun_username:操作员 storage_upyun_password:密码:password',
  ],
  [
    '阿里云短信',
    'sms_aliyun_access_key:AccessKey sms_aliyun_access_key_secret:Secret:password sms_aliyun_captcha_template_code:模板编号 sms_aliyun_captcha_sign:短信签名',
  ],
]
const optionRules: Record<string, Partial<Field>> = {
  def_role: { rule: 'general' },
  crypto_asymmetric_public_key: { readonly: true, hint: '请通过下方「生成新密钥」更新' },
  crypto_asymmetric_private_key: { readonly: true, hint: '请通过下方「生成新密钥」更新' },
  email_port: { rule: 'integer', min: 1, maxNum: 65535 },
  storage_local_domain: { rule: 'url', hint: '须以 http:// 或 https:// 开头' },
  storage_upyun_domain: { rule: 'url', hint: '须以 http:// 或 https:// 开头' },
}
export default function Options() {
  const [idx, tab] = useState(0),
    [changes, set] = useState<Row>({}),
    { Button, confirm } = useUI(),
    { busy, run } = useTask()
  const user = useSession((s) => s.user)
  const location = useLocation()
  const navigate = useNavigate()
  const canSetAi = canSetGlobalAi(user)
  const [ai, showAi] = useState(false)
  const direct =
    location.pathname === '/system/set' && new URLSearchParams(location.search).get('group') === 'ai'
  const [aiDirty, markAi] = useState(false)
  const titles = groups.map((g) => g[0])
  if (canSetAi) titles.splice(1, 0, 'AI 全局设置')
  const active = ai && canSetAi ? 1 : canSetAi && idx > 0 ? idx + 1 : idx
  const q = useQuery({
    queryKey: ['settings'],
    queryFn: () => call(sys + 'options/findAllOptions'),
    gcTime: 0,
  })
  const fields: Field[] = parseFields(groups[idx][1]).map((f) => ({ ...f, ...(optionRules[f.key] || {}) }))
  const row = Object.fromEntries(
    fields.map((f) => [f.key, changes[f.key] ?? q.data?.[f.key]?.optionValue ?? '']),
  )
  const patch = Object.fromEntries(
    Object.entries(changes).filter(
      ([key, value]) => String(value ?? '') !== String(q.data?.[key]?.optionValue ?? ''),
    ),
  )
  const dirty = !!Object.keys(patch).length
  useEffect(() => {
    if (canSetAi && direct && !dirty) showAi(true)
  }, [canSetAi, direct, dirty])
  const [errors, mark] = useState<Record<string, string>>({}),
    formRef = useRef<HTMLFormElement>(null)
  const canEdit = allowed(user, 'system_options_update')
  const descriptions = [
    '设置初始角色、密码及文件存储方式',
    '修改密钥会影响客户端登录。请先核对公钥与私钥是否配对',
    '设置邮件服务器及发件账号',
    '使用已保存的邮件配置发送真实测试邮件',
    '配置本地文件的访问域名和路径',
    '管理云存储服务和操作员凭证',
    '配置短信签名和验证码模板',
  ]
  const save = () => {
    const err = validate(fields, row)
    if (err) {
      mark(validateAll(fields, row))
      focusInvalid(formRef.current)
      return
    }
    void run(async () => {
      if (
        !(await confirm(
          idx === 3
            ? '确认向 ' + row.to + ' 发送测试邮件？'
            : idx === 1
              ? '确认修改加密配置？这可能影响其他用户登录'
              : '确认保存「' + groups[idx][0] + '」的修改？',
        ))
      )
        return
      await call(
        idx === 3 ? api + 'tools/email/testSend' : sys + 'options/updateOptions',
        'post',
        idx === 3 ? row : patch,
      )
      notify(idx === 3 ? '邮件已提交' : '设置已保存')
      set({})
      await q.refetch()
    })
  }
  return (
    <section>
      <div className="heading">
        <h1>系统设置</h1>
      </div>
      <div className="board settings-groups" data-dirty={dirty}>
        <Segments
          items={titles}
          value={active}
          onChange={async (i) => {
            if (busy || i === active) return
            if ((!dirty && !aiDirty) || (await confirm('放弃本组未保存的更改？'))) {
              mark({})
              set({})
              markAi(false)
              if (direct && i !== 1) navigate(location.pathname, { replace: true })
              showAi(canSetAi && i === 1)
              tab(canSetAi && i >= 1 ? i - 1 : i)
            }
          }}
        />
        {canSetAi && ai ? (
          <AiGlobal onDirty={markAi} />
        ) : !q.data ? (
          <State loading={q.isLoading} error={q.error} retry={() => q.refetch()} />
        ) : (
          <form
            ref={formRef}
            className="settings-edit"
            key={idx}
            onSubmit={(e) => {
              e.preventDefault()
              if (canEdit && dirty && !busy) save()
            }}
          >
            <h2>{groups[idx][0]}</h2>
            <p className="muted">{descriptions[idx]}</p>
            <Fields
              fields={fields.map((f) => ({ ...f, readonly: f.readonly || busy || !canEdit }))}
              row={row}
              set={(v) => {
                if (idx === 1 && v.crypto_asymmetric !== row.crypto_asymmetric) {
                  set({
                    ...v,
                    crypto_asymmetric_public_key: '',
                    crypto_asymmetric_private_key: '',
                  })
                  mark({})
                  notify('加密算法已变更，请点击「生成新密钥」重新生成密钥对')
                  return
                }
                set(v)
                mark({})
              }}
              errors={errors}
            />
            {!canEdit && <p className="muted">当前账号仅可查看设置</p>}
            {canEdit && (
              <div className="flex">
                <Button primary busy={busy} disabled={!dirty} submit>
                  {idx === 3 ? '发送测试邮件' : '保存设置'}
                </Button>
                {dirty && (
                  <Button
                    disabled={busy}
                    onClick={() => {
                      set({})
                      mark({})
                    }}
                  >
                    撤销修改
                  </Button>
                )}
                {idx === 1 && (
                  <Button
                    onClick={() =>
                      run(async () => {
                        const keys = await call(sys + 'options/createCrypto', 'params', {
                          type: row.crypto_asymmetric,
                        })
                        set({
                          ...row,
                          crypto_asymmetric_public_key: keys.publicKey,
                          crypto_asymmetric_private_key: keys.privateKey,
                        })
                        notify('密钥已生成，保存后生效')
                      })
                    }
                  >
                    生成新密钥
                  </Button>
                )}
              </div>
            )}
          </form>
        )}
      </div>
    </section>
  )
}

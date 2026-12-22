import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BusinessError, call, gen } from '@opsli/api'
import { cache, notify, useSession } from '@opsli/core'
import { Link } from 'react-router-dom'
import { isModelAddress } from './model-address'
import { aiPath } from './ai-menu'
import { State, useTask, useUI } from './ui'

const keyLabels = {
  EMPTY: '未初始化',
  READY: '已初始化',
  EXTERNAL: '由服务端管理',
  RESTORE: '请恢复原主密钥并检查文件权限，切勿覆盖已有密钥',
  NO_DIRECTORY: '请先为后端指定独立、可写的持久目录，并限制为服务账号访问',
}
type Policy = {
  enabled: boolean
  allowlistEnabled: boolean
  endpoints: string[]
  restricted: boolean
  keyState: keyof typeof keyLabels
  version: number
}
const api = gen + 'models/global'
type Edit = Pick<Policy, 'enabled' | 'allowlistEnabled' | 'version'> & { addresses: string }

export function AiGlobal({ onDirty }: { onDirty: (dirty: boolean) => void }) {
  const { Button, Toggle, confirm } = useUI()
  const { busy, run } = useTask()
  const epoch = useSession((s) => s.epoch)
  const [draft, edit] = useState<Edit>()
  const [error, warn] = useState('')
  const q = useQuery({
    queryKey: ['ai-global', epoch],
    queryFn: () => call<Policy>(api),
    gcTime: 0,
    staleTime: 0,
  })
  const policy = q.data
  if (!policy) return <State loading={q.isLoading} error={q.error} retry={() => void q.refetch()} />
  const original = {
    enabled: policy.enabled,
    allowlistEnabled: policy.allowlistEnabled,
    addresses: policy.endpoints.join('\n'),
    version: policy.version,
  }
  const form = draft ?? original
  const locked = busy || q.isFetching
  function change(next?: Edit) {
    if (
      next?.enabled === original.enabled &&
      next.allowlistEnabled === original.allowlistEnabled &&
      (!next.allowlistEnabled || next.addresses === original.addresses)
    )
      next = undefined
    edit(next)
    warn('')
    onDirty(!!next)
  }
  function save(initialize: boolean) {
    if (locked || (initialize ? !!draft : !draft)) return
    const endpoints = form.addresses
      .split(/\r?\n/)
      .map((v) => v.trim())
      .filter(Boolean)
    if (
      !initialize &&
      form.allowlistEnabled &&
      (endpoints.length > 32 || endpoints.some((v) => !isModelAddress(v)))
    )
      return warn('每行一个 HTTPS 或后端本机 HTTP 地址，最多 32 个，不含凭据、查询参数或片段')
    void run(async () => {
      let message = form.enabled
        ? '保存全局设置？已启用的模型可接受新请求，实际调用可能计费'
        : '保存并关闭全平台 AI 调用？已发出的请求会继续完成，配置和历史记录保留'
      if (initialize) {
        message = '在服务器持久目录创建主密钥？密钥不会回显，初始化后请由运维人员安全备份'
      } else if (form.allowlistEnabled && !endpoints.length) {
        message += '。白名单为空，所有自定义服务将停用'
      } else if (!form.allowlistEnabled && original.allowlistEnabled) {
        message += policy?.restricted
          ? '。关闭白名单后，所有运维批准的地址都可使用'
          : '。关闭后不再按此名单限制模型地址'
      }
      if (!(await confirm(message))) return
      try {
        const version = form.version
        if (initialize) await call(api + '/initialize', 'post', { version })
        else
          await call(api, 'post', {
            enabled: form.enabled,
            allowlistEnabled: form.allowlistEnabled,
            ...(form.allowlistEnabled ? { endpoints } : {}),
            version,
          })
        change()
        notify(initialize ? '主密钥已初始化，请安全备份' : 'AI 全局设置已保存')
        await Promise.all(
          ['ai-global', 'model-settings', 'design-capabilities', 'ai-filter-status', 'import-model'].map(
            (key) => cache.invalidateQueries({ queryKey: [key] }),
          ),
        )
      } catch (e) {
        warn(
          e instanceof BusinessError && e.code === 10107
            ? '设置已被其他人修改，当前输入已保留，请核对后重新加载'
            : e instanceof Error
              ? e.message
              : '操作失败，请重试',
        )
      }
    })
  }
  return (
    <section className="settings-edit ai-global" data-dirty={!!draft || busy}>
      <div className="ai-global-line">
        <h2>AI 全局设置</h2>
        <Button
          link
          disabled={locked}
          onClick={async () => {
            if (draft && !(await confirm('重新加载会放弃当前修改，确认继续？'))) return
            if ((await q.refetch()).isSuccess) change()
          }}
        >
          重新加载
        </Button>
      </div>
      <div className="ai-global-line">
        <strong>启用 AI 服务</strong>
        <div className="ai-global-state">
          <Toggle
            label="启用 AI 服务"
            checked={form.enabled}
            change={() => {
              if (!locked) change({ ...form, enabled: !form.enabled })
            }}
          />
          <span>{form.enabled ? '开启' : '关闭'}</span>
        </div>
      </div>
      <p className="muted">控制业务设计、AI 助手、筛选与分析、智能导入和连接测试。关闭后保留配置和记录</p>
      <div className="ai-global-line">
        <strong>加密主密钥</strong>
        <span>{keyLabels[policy.keyState]}</span>
        {policy.keyState === 'EMPTY' && (
          <Button disabled={locked || !!draft} onClick={() => save(true)}>
            初始化主密钥
          </Button>
        )}
      </div>
      <p className="muted">
        {policy.keyState === 'EMPTY' && draft
          ? '请先保存或撤销当前修改，再初始化主密钥'
          : '用于加密 API Key，仅保存在服务器，页面不显示密钥'}
      </p>
      <div className="ai-global-line">
        <strong>服务地址白名单</strong>
        <div className="ai-global-state">
          <Toggle
            label="启用服务地址白名单"
            checked={form.allowlistEnabled}
            change={() => {
              if (!locked) change({ ...form, allowlistEnabled: !form.allowlistEnabled })
            }}
          />
          <span>{form.allowlistEnabled ? '已启用' : '未启用'}</span>
        </div>
      </div>
      <p className="muted">
        {form.allowlistEnabled
          ? '仅允许名单内的地址，关闭后保留已保存的名单'
          : '在「模型配置」中填写一次 API 地址即可'}
        {policy.restricted ? '。运维设置的地址限制始终生效' : '。支持公网和内网 HTTPS、后端本机 HTTP'}
      </p>
      {form.allowlistEnabled && (
        <>
          <label htmlFor="ai-endpoints">
            <strong>允许的服务地址</strong>
          </label>
          <textarea
            id="ai-endpoints"
            className="native"
            rows={4}
            disabled={locked}
            value={form.addresses}
            aria-describedby="ai-address-help"
            placeholder="每行一个可信的模型服务地址"
            onChange={(e) => change({ ...form, addresses: e.target.value })}
          />
          <p className="muted" id="ai-address-help">
            每行一个地址，最多 32 个。HTTP 仅限后端本机的 localhost、127.0.0.1 或
            [::1]。留空保存将停用所有自定义服务
          </p>
        </>
      )}
      {(error || q.isError) && <p role="alert">{error || '加载最新设置失败，请重新加载'}</p>}
      <div className="flex">
        <Button primary disabled={locked || !draft} onClick={() => save(false)}>
          保存全局设置
        </Button>
        {draft && <span className="muted">未保存</span>}
        {draft ? (
          <Button disabled={locked} onClick={() => change()}>
            撤销修改
          </Button>
        ) : (
          <Link to={aiPath}>前往模型配置</Link>
        )}
      </div>
    </section>
  )
}

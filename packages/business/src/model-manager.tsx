import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BusinessError, call, gen } from '@opsli/api'
import { cache, useSession } from '@opsli/core'
import { State, useTask, useUI } from './ui'
import { Link } from 'react-router-dom'
import { isModelAddress, isLocalHttp } from './model-address'
import { canManageAi, canSetGlobalAi } from './ai-menu'
import './model-manager.css'

type Setting = {
  model: string
  enabled: boolean
  dailyLimit: number
  timeoutSeconds: number
  version: number
}
type Configuration = {
  setting: Setting
  configured: boolean
  models: string[]
  usedToday: number
  endpoint?: string
  globalEnabled?: boolean
  customReady?: boolean
  keyConfigured?: boolean
  keyNeedsUpdate?: boolean
  keyless?: boolean
  permitted?: boolean
}
type Probe = { model: string; elapsedMs: number; tokens: number | null }
type RecordRow = {
  time: string
  operator: string
  model: string
  purpose: 'TEST' | 'DESIGN' | 'FILTER' | 'ASSISTANT' | 'ANALYSIS' | 'IMPORT'
  outcome: string
  elapsedMs: number | null
  promptTokens: number | null
  completionTokens: number | null
  totalTokens: number | null
}
type History = {
  summary: {
    calls: number
    success: number
    failed: number
    tests: number
    tokens: number | null
    reported: number
  }
  rows: RecordRow[]
}
const endpoint = gen + 'models/'
const results: Record<string, string> = {
  SUCCESS: '成功',
  TIMEOUT: '超时',
  UNAVAILABLE: '服务不可用',
  HTTP_ERROR: '服务拒绝',
  AUTH: '鉴权失败',
  BAD_REQUEST: '请求被拒绝',
  LIMIT: '服务限流或额度不足',
  INVALID: '草稿不合规',
  PENDING: '待回执',
  INTERRUPTED: '已中断',
}
const format = (value?: number | null) => (value == null ? '未上报' : Number(value).toLocaleString('zh-CN'))
const errorText = (e: unknown) => (e instanceof BusinessError ? e.message : '请求失败，请检查网络后重试')

const purposes = {
  DESIGN: '业务设计',
  FILTER: 'AI 筛选',
  ANALYSIS: 'AI 数据分析',
  ASSISTANT: 'AI 助手',
  IMPORT: '智能导入',
  TEST: '连接测试',
}
const states = { SUCCESS: '成功', FAILED: '失败', PENDING: '待回执' }
type Summary = History['summary']
type UsageGroup = { purpose: RecordRow['purpose']; summary: Summary }

export default function ModelManager() {
  const user = useSession((s) => s.user)
  return canManageAi(user) ? <Management /> : <div className="empty">401 · 暂无访问权限</div>
}

function Management() {
  const { Button, Toggle, confirm } = useUI()
  const epoch = useSession((s) => s.epoch)
  const admin = useSession((s) => canSetGlobalAi(s.user))
  const { busy, run } = useTask()
  const [tab, select] = useState(0)
  const [days, period] = useState(1)
  const [purpose, filter] = useState('')
  const [result, status] = useState('')
  const [page, turn] = useState(1)
  const [draft, edit] = useState<Setting>()
  const [adding, add] = useState(false)
  const [address, setAddress] = useState<string>()
  const [secret, setSecret] = useState('')
  function reset() {
    setSecret('')
    setAddress(undefined)
    add(false)
    edit(undefined)
  }
  const [message, report] = useState('')
  const [error, warn] = useState('')
  const [testing, probe] = useState<AbortController>()
  const query = useQuery({
    queryKey: ['model-settings', epoch],
    gcTime: 0,
    enabled: tab === 0,
    staleTime: 0,
    queryFn: () => call<Configuration>(endpoint + 'configuration'),
  })
  const config = query.data
  const current = draft ?? config?.setting
  const custom = adding || !!config?.keyConfigured
  const url = address ?? config?.endpoint ?? ''
  const changedUrl = url.trim() !== (config?.endpoint ?? '')
  const local = isLocalHttp(url)
  const needsKey = !changedUrl && config?.keyNeedsUpdate
  const ready = custom ? config?.customReady : config?.configured
  const dirty =
    adding ||
    changedUrl ||
    !!secret ||
    (!!draft &&
      !!config &&
      (Object.keys(draft) as (keyof Setting)[]).some((k) => draft[k] !== config.setting[k]))
  const change = (patch: Partial<Setting>) => {
    if (!current || busy) return
    edit({ ...current, ...patch })
    warn('')
    report('')
  }
  async function reload() {
    if (dirty && !(await confirm('重新加载将放弃当前配置修改，确认继续？'))) return
    const result = await query.refetch()
    if (result.isSuccess) {
      reset()
      report('')
      warn('')
    }
  }
  function save() {
    if (!current || !config || !dirty) return
    if (custom) {
      if (!isModelAddress(url))
        return warn('请填写 HTTPS 服务地址，HTTP 仅限后端本机 localhost、127.0.0.1 或 [::1]')
      if (!/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(current.model)) return warn('请核对模型名称')
      if (needsKey && !secret) return warn('原密钥无法读取，请重新填写 API Key')
      if (!local && (adding || changedUrl) && !secret) return warn('首次配置或更换地址时请填写 API Key')
      if (secret && !/^[!-~]{1,2048}$/.test(secret)) return warn('API Key 不能包含空格、换行或非英文字符')
    } else if (!config.models.includes(current.model)) return warn('请选择服务器允许的模型')
    if (
      !Number.isInteger(current.timeoutSeconds) ||
      current.timeoutSeconds < 1 ||
      current.timeoutSeconds > 20
    )
      return warn('超时须为 1 至 20 秒的整数')
    if (!Number.isInteger(current.dailyLimit) || current.dailyLimit < 1 || current.dailyLimit > 10000)
      return warn('每日额度须为 1 至 10000 次的整数')
    void run(async () => {
      warn('')
      report('')
      try {
        if (custom) {
          await call(endpoint + 'custom', 'secure', { ...current, endpoint: url.trim(), apiKey: secret })
          reset()
          await query.refetch()
        } else {
          await call(endpoint + 'save', 'post', current)
          cache.setQueryData(['model-settings', epoch], {
            ...config,
            setting: { ...current, version: current.version + 1 },
          })
          reset()
        }
        report('平台模型配置已保存')
        await cache.invalidateQueries({ queryKey: ['design-capabilities'] })
      } catch (e) {
        warn(
          e instanceof BusinessError && e.code === 10107
            ? '配置已被修改，已保留输入。请核对后重新加载'
            : errorText(e),
        )
      }
    })
  }
  async function remove() {
    if (
      !config?.keyConfigured ||
      dirty ||
      !(await confirm('移除自定义服务将删除平台保存的密钥并停用助手调用，保留历史记录，确认移除？'))
    )
      return
    void run(async () => {
      report('')
      warn('')
      try {
        await call(endpoint + 'removeCustom', 'post', { version: config.setting.version })
        reset()
        await query.refetch()
        await cache.invalidateQueries({ queryKey: ['design-capabilities'] })
        report('已移除自定义服务，助手调用已停用')
      } catch (e) {
        warn(errorText(e))
      }
    })
  }
  function test() {
    if (!current || dirty || config?.globalEnabled === false) return
    void run(async () => {
      const controller = new AbortController()
      warn('')
      report('')
      probe(controller)
      try {
        const result = await call<Probe>(
          endpoint + 'test',
          'post',
          { version: current.version },
          undefined,
          controller.signal,
        )
        report(
          '连接成功 · ' + result.model + ' · ' + result.elapsedMs + ' ms · Token ' + format(result.tokens),
        )
      } catch (e) {
        warn(
          controller.signal.aborted ? '已停止等待，服务端调用可能仍在继续，请稍后查看记录' : errorText(e),
        )
      } finally {
        probe(undefined)
        await query.refetch()
      }
    })
  }
  return (
    <section className="model-manager" data-dirty={dirty || busy}>
      <div className="heading">
        <h1>AI 管理</h1>
      </div>
      <div className="board">
        <div className="model-tabs" role="group" aria-label="AI 管理视图">
          {['模型配置', '调用记录', '用量统计'].map((name, i) => (
            <button
              type="button"
              key={name}
              aria-pressed={tab === i}
              disabled={busy}
              onClick={async () => {
                if (i === tab || (dirty && !(await confirm('放弃未保存的模型配置？')))) return
                reset()
                warn('')
                report('')
                select(i)
              }}
            >
              {name}
            </button>
          ))}
        </div>
        {tab !== 0 ? (
          <>
            <div className="model-heading">
              <div>
                <Choice
                  label="统计周期"
                  options={{ 1: '今天', 7: '近 7 天', 30: '近 30 天' }}
                  value={String(days)}
                  onChange={(v) => {
                    period(Number(v))
                    turn(1)
                  }}
                />
                {tab === 1 && (
                  <>
                    <Choice
                      label="调用用途"
                      options={purposes}
                      value={purpose}
                      all="全部用途"
                      onChange={(v) => {
                        filter(v)
                        turn(1)
                      }}
                    />
                    <Choice
                      label="调用结果"
                      options={states}
                      value={result}
                      all="全部结果"
                      onChange={(v) => {
                        status(v)
                        turn(1)
                      }}
                    />
                  </>
                )}
              </div>
              <span>平台共享 · 北京时间</span>
            </div>
            {tab === 1 ? (
              <Calls epoch={epoch} days={days} page={page} turn={turn} purpose={purpose} result={result} />
            ) : (
              <Usage
                epoch={epoch}
                days={days}
                inspect={(value) => {
                  filter(value)
                  status('')
                  turn(1)
                  select(1)
                }}
              />
            )}
          </>
        ) : !config || !current ? (
          <State loading={query.isLoading} error={query.error} retry={() => void query.refetch()} />
        ) : (
          <>
            <div className="model-heading">
              <div>
                <strong>平台共享模型</strong>
                <span
                  className={config.globalEnabled !== false && config.setting.enabled ? 'model-on' : ''}
                >
                  {config.globalEnabled === false
                    ? '全局已关闭'
                    : config.setting.enabled
                      ? '已启用'
                      : '未启用'}
                </span>
                <span>
                  今日已用 {config.usedToday} / {config.setting.dailyLimit} 次
                </span>
              </div>
              {admin && <Link to="/system/set?group=ai">AI 全局设置</Link>}
              <Button link disabled={busy || query.isFetching} onClick={() => void reload()}>
                重新加载
              </Button>
            </div>
            {config.globalEnabled === false && (
              <p role="status">全平台已暂停模型调用和连接测试，仍可保存配置、查看历史和用量</p>
            )}
            <div className="model-source">
              <strong>{custom ? '自定义服务' : '本机服务'}</strong>
              {config.keyConfigured ? (
                <Button link disabled={busy || dirty} onClick={() => void remove()}>
                  移除自定义服务
                </Button>
              ) : adding ? (
                <Button
                  link
                  disabled={busy}
                  onClick={async () => {
                    if (!(await confirm('放弃本次自定义配置并返回本机服务？'))) return
                    reset()
                    warn('')
                    report('')
                  }}
                >
                  返回本机服务
                </Button>
              ) : (
                <Button
                  link
                  disabled={busy || dirty}
                  onClick={() => {
                    add(true)
                    change({ model: '', enabled: false })
                  }}
                >
                  配置自定义服务
                </Button>
              )}
            </div>
            {custom && !config.customReady && (
              <p role="alert">
                {admin
                  ? '请在「AI 全局设置」中检查主密钥状态和地址限制'
                  : '请联系平台超级管理员检查主密钥状态和地址限制'}
              </p>
            )}
            {custom && config.customReady && config.keyConfigured && !config.permitted && (
              <p role="alert">该服务地址未获授权，请核对 AI 全局设置和运维白名单</p>
            )}
            {custom && needsKey && !secret && (
              <p role="alert">当前主密钥无法读取原 API Key，请重新填写并保存后再测试</p>
            )}
            {!custom && !config.configured && (
              <p role="status">请配置自定义服务，或由管理员在后端设置本机模型</p>
            )}
            {!custom && config.setting.model && !config.models.includes(config.setting.model) && (
              <p role="alert">原模型已移除，请重新选择</p>
            )}
            <fieldset disabled={busy || !ready} className="model-form">
              {custom ? (
                <>
                  <label className="model-address">
                    API 地址
                    <input
                      className="native"
                      autoComplete="off"
                      type="url"
                      maxLength={512}
                      placeholder="服务根地址、版本路径或完整对话接口"
                      value={url}
                      onChange={(e) => {
                        setAddress(e.target.value)
                        setSecret('')
                        change({})
                      }}
                    />
                  </label>
                  <label>
                    模型名称
                    <input
                      className="native"
                      autoComplete="off"
                      maxLength={128}
                      value={current.model}
                      onChange={(e) => change({ model: e.target.value })}
                    />
                  </label>
                  <label>
                    API Key
                    <input
                      className="native"
                      type="password"
                      autoComplete="new-password"
                      maxLength={2048}
                      value={secret}
                      placeholder={
                        needsKey
                          ? '请重新输入 API Key'
                          : config.keyConfigured && !changedUrl && !config.keyless
                            ? '已加密保存，留空保留原密钥'
                            : local
                              ? '本机服务无需鉴权时可留空'
                              : '请输入服务密钥'
                      }
                      onChange={(e) => {
                        setSecret(e.target.value)
                        change({})
                      }}
                    />
                  </label>
                </>
              ) : (
                <label>
                  本机模型
                  <select
                    className="native"
                    aria-label="本机模型"
                    value={current.model}
                    onChange={(e) => change({ model: e.target.value })}
                  >
                    <option value="">选择模型</option>
                    {config.models.map((m) => (
                      <option value={m} key={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="model-enabled">
                <Toggle
                  checked={current.enabled}
                  label="允许助手调用"
                  change={() => {
                    if (ready) change({ enabled: !current.enabled })
                  }}
                />
                允许助手调用
              </div>
              <label>
                每日额度（次）
                <input
                  className="native"
                  type="number"
                  min="1"
                  max="10000"
                  value={current.dailyLimit || ''}
                  onChange={(e) => change({ dailyLimit: Number(e.target.value) })}
                />
              </label>
              <label>
                超时（秒）
                <input
                  className="native"
                  type="number"
                  min="1"
                  max="20"
                  value={current.timeoutSeconds || ''}
                  onChange={(e) => change({ timeoutSeconds: Number(e.target.value) })}
                />
              </label>
            </fieldset>
            {custom && (
              <p>
                支持兼容 Chat Completions 的 HTTPS 服务和后端本机 HTTP
                {local
                  ? '。本机指 OPSLI 后端所在机器，免鉴权服务可留空 API Key'
                  : '。更换地址不会沿用原密钥'}
              </p>
            )}
            <p>每日北京时间零点重置，连接测试和各项 AI 功能共用额度，失败也计入</p>
            <div className="model-probe">
              <Button primary busy={busy && !testing} disabled={busy || !dirty || !ready} onClick={save}>
                保存配置
              </Button>
              {testing ? (
                <Button onClick={() => testing.abort()}>停止等待</Button>
              ) : (
                <Button
                  disabled={
                    busy ||
                    dirty ||
                    !ready ||
                    config.globalEnabled === false ||
                    (custom
                      ? needsKey || !config.permitted || !config.keyConfigured
                      : !config.models.includes(current.model)) ||
                    config.usedToday >= config.setting.dailyLimit
                  }
                  onClick={test}
                >
                  测试连接
                </Button>
              )}
              <span>
                {testing
                  ? '正在校验返回的单表草稿…'
                  : dirty
                    ? '请先保存配置再测试'
                    : config.usedToday >= config.setting.dailyLimit
                      ? '今日额度已用完'
                      : custom
                        ? needsKey
                          ? '请重新保存 API Key'
                          : '向已保存的地址发送虚构设备需求，可能产生费用'
                        : '使用固定的虚构需求，可在启用前测试'}
              </span>
            </div>
            {query.isError && <p role="alert">配置刷新失败，请重新加载</p>}
            {error && (
              <p className="danger-text" role="alert">
                {error}
              </p>
            )}
            {message && <p role="status">{message}</p>}
          </>
        )}
      </div>
    </section>
  )
}

function Choice({
  label,
  options,
  value,
  all,
  onChange,
}: {
  label: string
  options: Record<string, string>
  value: string
  all?: string
  onChange: (v: string) => void
}) {
  return (
    <label>
      {label}
      <select
        className="native"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {all && <option value="">{all}</option>}
        {Object.entries(options).map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}

const pending = (s: Summary) => s.calls - s.success - s.failed

function Usage({
  epoch,
  days,
  inspect,
}: {
  epoch: number
  days: number
  inspect: (value: string) => void
}) {
  const { Button } = useUI()
  const query = useQuery({
    queryKey: ['model-usage', epoch, days],
    gcTime: 0,
    staleTime: 0,
    queryFn: () => call<UsageGroup[]>(endpoint + 'usage', 'get', { days }),
  })
  const groups = query.data
  if (!groups || query.error)
    return <State loading={query.isLoading} error={query.error} retry={() => void query.refetch()} />
  const sum = (key: keyof Summary) => groups.reduce((total, g) => total + (g.summary[key] ?? 0), 0)
  const calls = sum('calls'),
    reported = sum('reported')
  return (
    <>
      <div className="model-heading model-summary">
        <strong>全部用途</strong>
        <Button link disabled={query.isFetching} onClick={() => void query.refetch()}>
          刷新统计
        </Button>
      </div>
      {!calls ? (
        <p role="status">此周期暂无用量</p>
      ) : (
        <>
          <dl className="model-stats">
            {Object.entries({
              调用总数: calls,
              成功: sum('success'),
              失败: sum('failed'),
              待回执: calls - sum('success') - sum('failed'),
              '已上报 Token': reported ? sum('tokens') : null,
            }).map(([title, n]) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{format(n)}</dd>
              </div>
            ))}
          </dl>
          <p>
            {format(reported)} / {format(calls)} 次调用上报总 Token，未上报的部分不计入用量
          </p>
          <table className="model-log model-breakdown" aria-label="按用途统计">
            <thead>
              <tr>
                {['调用用途', '调用次数', '成功', '失败', '待回执', '已上报 Token', '明细'].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map(({ purpose, summary: s }) => (
                <tr key={purpose}>
                  <td>{purposes[purpose] ?? '其他用途'}</td>
                  <td data-name="调用次数">{format(s.calls)}</td>
                  <td data-name="成功">{format(s.success)}</td>
                  <td data-name="失败">{format(s.failed)}</td>
                  <td data-name="待回执">{format(pending(s))}</td>
                  <td data-name="已上报 Token">{format(s.tokens)}</td>
                  <td>
                    {purposes[purpose] && (
                      <Button link onClick={() => inspect(purpose)}>
                        查看记录
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  )
}

function Calls({
  epoch,
  days,
  page,
  turn,
  purpose,
  result,
}: {
  epoch: number
  days: number
  page: number
  turn: (page: number) => void
  purpose: string
  result: string
}) {
  const { Button } = useUI()
  const query = useQuery({
    queryKey: ['model-history', epoch, days, page, purpose, result],
    gcTime: 0,
    staleTime: 0,
    queryFn: () => call<History>(endpoint + 'history', 'get', { days, page, purpose, result }),
  })
  const data = query.data
  const s = data?.summary
  return (
    <>
      <div className="model-heading model-summary">
        <strong>{s && !query.error ? '共 ' + format(s.calls) + ' 条记录' : '调用明细'}</strong>
        <Button link disabled={query.isFetching} onClick={() => void query.refetch()}>
          刷新记录
        </Button>
      </div>
      {!s || !data || query.error ? (
        <State loading={query.isLoading} error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          {!data.rows.length ? (
            <p role="status">没有符合条件的调用记录</p>
          ) : (
            <table className="model-log" aria-label="调用记录">
              <thead>
                <tr>
                  {['时间', '操作人 ID', '模型', '用途', '结果', '耗时', '输入 / 输出 / 总 Token'].map(
                    (h) => (
                      <th key={h}>{h}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row, i) => (
                  <tr key={i}>
                    <td>{row.time}</td>
                    <td data-name="操作人 ID">{row.operator}</td>
                    <td data-name="模型">{row.model}</td>
                    <td>{purposes[row.purpose] ?? '其他用途'}</td>
                    <td className={['SUCCESS', 'PENDING'].includes(row.outcome) ? '' : 'danger-text'}>
                      {results[row.outcome] ?? '未知结果'}
                    </td>
                    <td>{row.elapsedMs == null ? '—' : row.elapsedMs + ' ms'}</td>
                    <td data-name="输入 / 输出 / 总 Token">
                      {[row.promptTokens, row.completionTokens, row.totalTokens].map(format).join(' / ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {(s.calls > 10 || page > 1) && (
            <div className="model-pages">
              <Button disabled={page === 1} onClick={() => turn(page - 1)}>
                上一页
              </Button>
              <span>
                {page} / {Math.max(1, Math.ceil(s.calls / 10))}
              </span>
              <Button disabled={page * 10 >= s.calls} onClick={() => turn(page + 1)}>
                下一页
              </Button>
            </div>
          )}
        </>
      )}
    </>
  )
}

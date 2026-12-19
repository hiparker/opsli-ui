import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BusinessError, call, gen } from '@opsli/api'
import { cache, useSession } from '@opsli/core'
import { State, useTask, useUI } from './ui'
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
  customReady?: boolean
  keyConfigured?: boolean
  permitted?: boolean
}
type Probe = { model: string; elapsedMs: number; tokens: number | null }
type RecordRow = {
  time: string
  operator: string
  model: string
  purpose: 'TEST' | 'DESIGN' | 'FILTER' | 'IMPORT'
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

export default function ModelManager({ close }: { close: () => void }) {
  const { Panel, Button, Toggle, confirm } = useUI()
  const epoch = useSession((s) => s.epoch)
  const { busy, run } = useTask()
  const [history, showHistory] = useState(false)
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
    staleTime: Infinity,
    queryFn: () => call<Configuration>(endpoint + 'configuration'),
  })
  const config = query.data
  const current = draft ?? config?.setting
  const custom = adding || !!config?.keyConfigured
  const url = address ?? config?.endpoint ?? ''
  const changedUrl = url.trim() !== (config?.endpoint ?? '')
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
      if (!/^https:\/\/[^\s?#@]+$/i.test(url.trim()))
        return warn('请填写允许的 HTTPS API 地址，不含凭据、参数或片段')
      if (!/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(current.model)) return warn('请核对模型名称')
      if ((adding || changedUrl) && !secret) return warn('首次配置或更换地址时请填写 API Key')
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
    if (!current || dirty) return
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
    <Panel
      title="模型管理"
      close={close}
      dirty={dirty}
      size="large"
      wide={history}
      busy={busy}
      save={!history && dirty && ready ? save : undefined}
      action="保存配置"
    >
      <div className="model-manager">
        <div className="model-tabs" role="group" aria-label="模型管理视图">
          {['模型配置', '用量与调用记录'].map((name, i) => (
            <button
              type="button"
              key={name}
              aria-pressed={history === !!i}
              disabled={busy}
              onClick={() => showHistory(!!i)}
            >
              {name}
            </button>
          ))}
        </div>
        {history ? (
          <Calls epoch={epoch} />
        ) : !config || !current ? (
          <State loading={query.isLoading} error={query.error} retry={() => void query.refetch()} />
        ) : (
          <>
            <div className="model-heading">
              <div>
                <strong>平台共享模型</strong>
                <span>
                  今日已用 {config.usedToday} / {config.setting.dailyLimit} 次
                </span>
              </div>
              <Button link disabled={busy || query.isFetching} onClick={() => void reload()}>
                重新加载
              </Button>
            </div>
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
              <p role="alert">服务端尚未配置有效的加密主密钥和允许地址，请联系管理员</p>
            )}
            {custom && config.customReady && config.keyConfigured && !config.permitted && (
              <p role="alert">原地址已停用，请更换地址和密钥</p>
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
                      placeholder="HTTPS 服务根地址、版本路径或完整对话接口"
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
                        config.keyConfigured && !changedUrl
                          ? '已加密保存，留空保留原密钥'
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
              <p>仅支持兼容 Chat Completions 的 HTTPS 服务。更换地址需重新输入密钥，建议先测试再启用</p>
            )}
            <p>每日北京时间零点重置。连接测试和生成共用额度，失败也计入</p>
            <div className="model-probe">
              {testing ? (
                <Button onClick={() => testing.abort()}>停止等待</Button>
              ) : (
                <Button
                  disabled={
                    busy ||
                    dirty ||
                    !ready ||
                    (custom
                      ? !config.permitted || !config.keyConfigured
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
                        ? '向已保存的地址发送虚构设备需求，可能产生费用'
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
    </Panel>
  )
}

function Calls({ epoch }: { epoch: number }) {
  const { Button } = useUI()
  const [days, period] = useState(1)
  const [page, turn] = useState(1)
  const query = useQuery({
    queryKey: ['model-history', epoch, days, page],
    gcTime: 0,
    staleTime: 0,
    queryFn: () => call<History>(endpoint + 'history', 'get', { days, page }),
  })
  const data = query.data
  const s = data?.summary
  return (
    <>
      <div className="model-heading">
        <label>
          统计周期
          <select
            className="native"
            aria-label="统计周期"
            value={days}
            onChange={(e) => {
              period(Number(e.target.value))
              turn(1)
            }}
          >
            <option value="1">今天</option>
            <option value="7">近 7 天</option>
            <option value="30">近 30 天</option>
          </select>
        </label>
        <Button link disabled={query.isFetching} onClick={() => void query.refetch()}>
          刷新记录
        </Button>
      </div>
      {!s || !data || query.error ? (
        <State loading={query.isLoading} error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          <dl className="model-stats">
            {Object.entries({
              调用总数: s.calls,
              成功: s.success,
              失败: s.failed,
              连接测试: s.tests,
              '已上报 Token': s.tokens,
            }).map(([title, n]) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{format(n)}</dd>
              </div>
            ))}
          </dl>
          <p>
            平台汇总 · 北京时间 · {s.reported} / {s.calls} 次调用上报总 Token，用量不含未上报部分
          </p>
          {!data.rows.length ? (
            <p role="status">此周期暂无调用记录</p>
          ) : (
            <table className="model-log">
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
                    <td>
                      {row.purpose === 'TEST'
                        ? '连接测试'
                        : row.purpose === 'FILTER'
                          ? 'AI 筛选'
                          : row.purpose === 'IMPORT'
                            ? '智能导入'
                            : '业务设计'}
                    </td>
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

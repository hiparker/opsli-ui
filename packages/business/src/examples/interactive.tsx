import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { notify, useSession, allowed } from '@opsli/core'
import { useUI, Segments } from '../ui'
import { useActive } from '../view'
import { CopyButton, DownloadButton } from './tools'

export function Socket() {
  const { Button } = useUI(),
    active = useActive(),
    ref = useRef<WebSocket>()
  const [mode, choose] = useState(0),
    [phase, set] = useState('未连接'),
    [url, address] = useState(''),
    [body, edit] = useState('你好，OPSLI'),
    [lines, log] = useState<string[]>([])
  const connected = phase === '已连接',
    busy = phase === '连接中'
  function append(text: string) {
    log((old) => [new Date().toLocaleTimeString() + '  ' + text, ...old].slice(0, 80))
  }
  function disconnect() {
    ref.current?.close()
    ref.current = undefined
    set('未连接')
  }
  useEffect(() => {
    if (!active) disconnect()
    return () => {
      ref.current?.close()
      ref.current = undefined
    }
  }, [active])
  function connect() {
    if (!mode) {
      append('已连接到本地回显')
      set('已连接')
      return
    }
    try {
      if (!/^wss?:\/\//.test(url)) throw Error()
      const ws = new WebSocket(url)
      ref.current = ws
      set('连接中')
      ws.onopen = () => {
        if (ws === ref.current) {
          set('已连接')
          append('服务已连接')
        }
      }
      ws.onmessage = (e) => {
        if (ws === ref.current) append('收到  ' + e.data)
      }
      ws.onerror = () => {
        if (ws === ref.current) append('连接失败，请检查服务地址')
      }
      ws.onclose = () => {
        if (ws === ref.current) {
          disconnect()
          append('服务已断开')
        }
      }
    } catch {
      notify('请填写可用的 ws:// 或 wss:// 地址', true)
    }
  }
  return (
    <>
      <div className="between">
        <Segments
          items={['本地回显', '连接服务']}
          value={mode}
          onChange={(n) => {
            disconnect()
            choose(n)
          }}
        />
        <span className={'lab-state stage' + Number(connected)}>{phase}</span>
      </div>
      <div className="lab-bar">
        {mode ? (
          <input
            className="native lab-grow"
            aria-label="服务地址"
            disabled={connected || busy}
            placeholder="wss://…"
            value={url}
            onChange={(e) => address(e.target.value)}
          />
        ) : (
          <span className="muted">本地回显模式在浏览器内模拟消息收发</span>
        )}
        <Button
          primary={!connected}
          onClick={() => {
            if (connected || busy) {
              disconnect()
              append('已断开')
            } else connect()
          }}
        >
          {connected || busy ? '断开' : '连接'}
        </Button>
        <Button disabled={!lines.length} onClick={() => log([])}>
          清空
        </Button>
      </div>
      <pre className="lab-console" role="log">
        {lines.join('\n') || '等待连接…'}
      </pre>
      <form
        className="lab-bar"
        onSubmit={(e) => {
          e.preventDefault()
          if (!connected || !body.trim()) return
          if (mode && ref.current?.readyState !== WebSocket.OPEN) return notify('连接已断开', true)
          append('发送  ' + body)
          if (mode) ref.current?.send(body)
          else append('收到  ' + body)
          edit('')
        }}
      >
        <input
          className="native lab-grow"
          aria-label="消息"
          value={body}
          onChange={(e) => edit(e.target.value)}
        />
        <Button primary submit disabled={!connected || !body.trim()}>
          发送
        </Button>
      </form>
    </>
  )
}

const locations = [
  ['北京', '天安门广场', 39.905, 116.397],
  ['上海', '外滩', 31.239, 121.49],
  ['杭州', '西湖', 30.248, 120.149],
  ['深圳', '市民中心', 22.543, 114.057],
] as const
export function MapDemo() {
  const { Button } = useUI(),
    [point, move] = useState(0),
    [online, set] = useState(false),
    [zoom, scale] = useState(3),
    [loaded, ready] = useState(false)
  const [, label, lat, lon] = locations[point],
    delta = 0.32 / 2 ** zoom
  const link =
    'https://www.openstreetmap.org/?mlat=' +
    lat +
    '&mlon=' +
    lon +
    '#map=' +
    (zoom + 10) +
    '/' +
    lat +
    '/' +
    lon
  return (
    <>
      <div className="lab-bar">
        <Segments
          items={locations.map((p) => p[0])}
          value={point}
          onChange={(v) => {
            move(v)
            ready(false)
          }}
        />
        <div className="flex lab-right">
          <Button disabled={!zoom} onClick={() => scale(zoom - 1)}>
            缩小
          </Button>
          <Button disabled={zoom === 6} onClick={() => scale(zoom + 1)}>
            放大
          </Button>
        </div>
      </div>
      <div className="lab-map">
        {online ? (
          <iframe
            title="地图"
            referrerPolicy="no-referrer"
            onLoad={() => ready(true)}
            src={
              'https://www.openstreetmap.org/export/embed.html?bbox=' +
              [lon - delta, lat - delta, lon + delta, lat + delta].join(',') +
              '&layer=mapnik&marker=' +
              lat +
              ',' +
              lon
            }
          />
        ) : (
          <div>
            <span className="muted">坐标预览 · 缩放级别 {zoom + 10}</span>
            <h2>{label}</h2>
            <p>
              {lat}° N　{lon}° E
            </p>
            <Button primary onClick={() => set(true)}>
              加载 OpenStreetMap 交互地图
            </Button>
          </div>
        )}
      </div>
      <div className="lab-bar">
        {online && (
          <Button
            onClick={() => {
              set(false)
              ready(false)
            }}
          >
            {loaded ? '关闭地图' : '取消加载'}
          </Button>
        )}
        <CopyButton text={lat + ', ' + lon} label="复制坐标" />
        <a target="_blank" rel="noreferrer" href={link}>
          打开地图网站 ↗
        </a>
      </div>
    </>
  )
}
export function Verify() {
  const { Button } = useUI()
  const [task, generate] = useState([7, 3]),
    [answer, edit] = useState(''),
    [msg, set] = useState('')
  return (
    <form
      className="lab-stack lab-narrow"
      onSubmit={(e) => {
        e.preventDefault()
        set(answer.trim() && Number(answer) === task[0] + task[1] ? '验证成功' : '结果有误，请重试')
      }}
    >
      <div className="lab-challenge">{task.join(' + ')} = ?</div>
      <label>
        计算结果
        <input
          className="native"
          inputMode="numeric"
          value={answer}
          onChange={(e) => {
            set('')
            edit(e.target.value)
          }}
        />
      </label>
      <div className="flex">
        <Button primary submit disabled={!answer.trim()}>
          验证
        </Button>
        <Button
          onClick={() => {
            generate([(task[0] % 9) + 1, Math.ceil(Math.random() * 8)])
            edit('')
            set('')
          }}
        >
          换一道题
        </Button>
        <output>{msg}</output>
      </div>
    </form>
  )
}
export function Errors() {
  const [mode, choose] = useState(0),
    [entries, write] = useState<string[]>([]),
    { Button } = useUI()
  return (
    <>
      <div className="lab-bar">
        <Segments items={['脚本异常', '请求失败', '表单错误']} value={mode} onChange={choose} />
        <Button
          primary
          onClick={() =>
            write(
              [
                new Date().toLocaleTimeString() +
                  '  ' +
                  [
                    'TypeError · 读取未定义的字段',
                    'HTTP 503 · 示例服务暂不可用',
                    'ValidationError · 请填写名称',
                  ][mode],
                ...entries,
              ].slice(0, 50),
            )
          }
        >
          模拟错误
        </Button>
        <Button onClick={() => write([])} disabled={!entries.length}>
          清空日志
        </Button>
        <DownloadButton text={entries.join('\n')} name="errors.txt" />
      </div>
      <pre role="log" className="lab-console">
        {entries.join('\n') || '暂无错误，选择类型后点击模拟错误'}
      </pre>
    </>
  )
}
export function Permissions() {
  const { Button } = useUI()
  const [role, select] = useState(1)
  const user = useSession((s) => s.user),
    [term, query] = useState('')
  const perms = user?.perms || [],
    results = perms.filter((p) => p.includes(term.trim()))
  return (
    <>
      <h2>模拟按钮权限</h2>
      <div className="lab-bar">
        <Segments items={['只读成员', '编辑成员', '管理员']} value={role} onChange={select} />
        {['查看', '编辑', '删除'].slice(0, role + 1).map((action) => (
          <Button
            key={action}
            danger={action === '删除'}
            onClick={() => notify('模拟' + action + '成功，未更改任何数据')}
          >
            {action}
          </Button>
        ))}
      </div>
      <h2>当前账号权限</h2>
      <div className="lab-bar">
        <input
          className="native lab-grow"
          aria-label="权限标识"
          placeholder="搜索或输入完整权限标识"
          value={term}
          onChange={(e) => query(e.target.value)}
        />
        <span className="muted">
          {results.length} / {perms.length} 条
        </span>
      </div>
      {term.trim() && (
        <div className="lab-bar">
          <strong>{allowed(user, term.trim()) ? '拥有该权限' : '没有该项权限'}</strong>
          <CopyButton text={term.trim()} />
        </div>
      )}
      <div className="lab-perms">
        {results.map((p) => (
          <button key={p} onClick={() => query(p)}>
            {p}
          </button>
        ))}
      </div>
    </>
  )
}
export function Nested({ name }: { name: string }) {
  const [params, write] = useSearchParams()
  const path = (p: string) => '/examples/nested/' + p + (params.size ? '?' + params.toString() : '')
  const paths = ['menu1', 'menu1/menu1-1', 'menu1/menu1-1/menu1-1-1']
  const i = paths.findIndex((p) => name === 'vab/nested/' + p + '/index')
  return (
    <>
      <nav className="lab-nested">
        {paths.map((p, n) => (
          <Link key={p} aria-current={i === n ? 'page' : undefined} to={path(p)}>
            {['一级菜单', '二级菜单', '三级菜单'][n]}
          </Link>
        ))}
      </nav>
      <label className="lab-bar">
        跨层级参数
        <input
          className="native lab-grow"
          aria-label="跨层级参数"
          placeholder="内容会显示在地址栏"
          maxLength={48}
          value={params.get('section') || ''}
          onChange={(e) => write(e.target.value ? { section: e.target.value } : {}, { replace: true })}
        />
      </label>
      <pre>{path(paths[i])}</pre>
      <div className="lab-bar">
        {i > 0 && <Link to={path(paths[i - 1])}>← 返回上级</Link>}
        {i < 2 && (
          <Link className="lab-right" to={path(paths[i + 1])}>
            进入下级 →
          </Link>
        )}
      </div>
    </>
  )
}
export function Utils() {
  const [text, set] = useState('设计, 前端, 设计, 测试, 前端, 产品'),
    [mode, choose] = useState(0)
  const input = text
    .split(/[,，\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
  const result =
    mode === 0
      ? [...new Set(input)]
      : mode === 1
        ? [...input].sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }))
        : Object.fromEntries([...new Set(input)].map((s) => [s, input.filter((x) => x === s).length]))
  return (
    <>
      <div className="lab-bar">
        <Segments items={['去重', '排序', '计数']} value={mode} onChange={choose} />
      </div>
      <div className="lab-split">
        <section>
          <h2>输入 · {input.length} 项</h2>
          <textarea aria-label="原始数据" value={text} rows={8} onChange={(e) => set(e.target.value)} />
        </section>
        <section>
          <div className="between">
            <h2>处理结果</h2>
            <CopyButton text={JSON.stringify(result)} />
          </div>
          <pre>{JSON.stringify(result, null, 2)}</pre>
        </section>
      </div>
    </>
  )
}

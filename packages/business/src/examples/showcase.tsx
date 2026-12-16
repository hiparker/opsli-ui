import { useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  Camera,
  Cloud,
  Home,
  Mail,
  Music,
  Star,
  Watch,
  ShieldCheck,
  Settings,
  User,
  Users,
  KeyRound,
  Calendar,
  Clock,
  Sun,
  Moon,
  Heart,
  Globe,
  Search,
  Folder,
  FileText,
  Database,
  Server,
  Send,
  MapPin,
  Briefcase,
  Building,
  Activity,
  Coffee,
  Phone,
  Gift,
  Tablet,
  Layers,
  Compass,
  ChartColumn,
  Image,
  Monitor,
  Code,
  Box,
  ArrowLeft,
  ArrowRight,
  Bell,
  CheckCircle,
  Download,
  Upload,
  RefreshCw,
  Plus,
  Trash2,
  Eye,
  Share2,
  Printer,
  Pencil,
  Filter,
  Link,
  MessageSquare,
  ShoppingCart,
  Tag,
  Trophy,
  Wifi,
} from 'lucide-react'
import { useUI, Segments, State } from '../ui'
import { Chart } from '../overview'
import { CopyButton, DownloadButton } from './tools'
import { notify } from '@opsli/core'
import { useActive } from '../view'

const sets = [
  {
    name: '应用',
    icons: {
      Home,
      Settings,
      User,
      Users,
      KeyRound,
      Calendar,
      Clock,
      ShieldCheck,
      Folder,
      FileText,
      Database,
      Server,
      Layers,
      ChartColumn,
      Monitor,
      Code,
      Box,
      BookOpen,
      Building,
      Briefcase,
    },
    labels:
      '首页 设置 用户 团队 密钥 日期 时钟 安全 目录 文档 数据库 服务器 图层 图表 显示器 开发 包装 书籍 公司 工作',
  },
  {
    name: '操作',
    icons: {
      Search,
      Send,
      ArrowLeft,
      ArrowRight,
      Bell,
      CheckCircle,
      Download,
      Upload,
      RefreshCw,
      Plus,
      Trash2,
      Eye,
      Share2,
      Printer,
      Pencil,
      Filter,
      Link,
      MessageSquare,
      ShoppingCart,
      Tag,
    },
    labels:
      '搜索 发送 后退 前进 通知 完成 下载 上传 刷新 新增 删除 查看 分享 打印 编辑 筛选 链接 消息 购物车 标签',
  },
  {
    name: '生活',
    icons: {
      Camera,
      Cloud,
      Mail,
      Music,
      Star,
      Watch,
      Sun,
      Moon,
      Heart,
      Globe,
      MapPin,
      Activity,
      Coffee,
      Phone,
      Gift,
      Tablet,
      Compass,
      Image,
      Trophy,
      Wifi,
    },
    labels:
      '相机 云 邮件 音乐 收藏 手表 太阳 月亮 爱心 地球 定位 活动 咖啡 电话 礼物 平板 指南针 图片 奖杯 网络',
  },
]
const library = sets.flatMap(({ icons, labels }, category) =>
  Object.entries(icons).map(([name, Icon], i) => ({
    name,
    Icon,
    category,
    label: labels.split(' ')[i],
    color: ['#2563eb', '#038674', '#b66600', '#9954c8', '#cc4669'][i % 5],
  })),
)
export function Icons({ style }: { style: string }) {
  const [q, query] = useState(''),
    [category, filter] = useState(0),
    [item, choose] = useState(library[0]),
    [size, zoom] = useState(32)
  const line = style === 'remixIcon' ? 1.35 : 2,
    colors = style === 'colorfulIcon'
  const results = library.filter(
    (x) =>
      (!category || category === x.category + 1) &&
      (x.label + x.name).toLowerCase().includes(q.trim().toLowerCase()),
  )
  const code =
    'import { ' +
    item.name +
    " } from 'lucide-react'\n\n<" +
    item.name +
    ' size={' +
    size +
    '} strokeWidth={' +
    line +
    '}' +
    (colors ? ' color="' + item.color + '"' : '') +
    ' />'
  return (
    <>
      <div className="lab-bar">
        <label className="lab-search">
          <Search size={16} />
          <input placeholder="输入中文或英文名称" value={q} onChange={(e) => query(e.target.value)} />
        </label>
        <Segments items={['全部', ...sets.map((x) => x.name)]} value={category} onChange={filter} />
        <span className="muted">{results.length} 个图标</span>
      </div>
      <div className="lab-inspect">
        <div>
          {results.length ? (
            <div className="lab-icons">
              {results.map((x) => (
                <button
                  key={x.name}
                  title={x.name}
                  aria-pressed={item.name === x.name}
                  onClick={() => choose(x)}
                >
                  <x.Icon
                    size={24}
                    strokeWidth={line}
                    color={colors ? x.color : undefined}
                    fill={colors ? x.color + '22' : 'none'}
                  />
                  {x.label}
                </button>
              ))}
            </div>
          ) : (
            <State />
          )}
        </div>
        <section className="lab-stack">
          <div className="icon-preview">
            <item.Icon size={size} strokeWidth={line} color={colors ? item.color : undefined} />
            <strong>{item.name}</strong>
          </div>
          <label>
            预览尺寸 · {size}px
            <input
              type="range"
              min="16"
              max="84"
              step="2"
              value={size}
              onChange={(e) => zoom(+e.target.value)}
            />
          </label>
          <pre>{code}</pre>
          <div className="flex">
            <CopyButton text={code} label="复制源码" />
            <CopyButton text={item.name} label="复制名称" />
          </div>
        </section>
      </div>
    </>
  )
}

const views = [487, 510, 385, 647, 593, 753, 812, 657, 779, 713, 802, 951, 829, 1052]
const visitors = [189, 240, 173, 356, 298, 402, 431, 328, 416, 399, 431, 501, 421, 559]
export function Charts() {
  const [kind, chart] = useState(0),
    [period, range] = useState(0),
    [metric, choose] = useState(0)
  const values = (metric ? visitors : views).slice(period ? 0 : 7),
    labels = values.map((_, i) => '6/' + (15 - values.length + i))
  return (
    <>
      <div className="between">
        <Segments items={['浏览量', '独立访客']} value={metric} onChange={choose} />
        <Segments items={['近 7 天', '近 14 天']} value={period} onChange={range} />
      </div>
      <div className="lab-stats">
        {['日均', '峰值', '最低'].map((s, i) => (
          <div key={s}>
            <span className="muted">
              {s}
              {metric ? '访客数' : '浏览量'}
            </span>
            <strong>
              {[
                Math.round(values.reduce((a, b) => a + b) / values.length),
                Math.max(...values),
                Math.min(...values),
              ][i].toLocaleString()}
            </strong>
          </div>
        ))}
      </div>
      <Chart labels={labels} values={values} bar={kind === 1} />
      <div className="between">
        <Segments items={['折线图', '柱状图']} value={kind} onChange={chart} />
        <DownloadButton
          text={['日期,' + (metric ? '访客' : '浏览量'), ...labels.map((d, i) => d + ',' + values[i])].join(
            '\n',
          )}
          name="traffic.csv"
        />
      </div>
    </>
  )
}
const projects = [
  ['设计规范', '颜色、字号和基础间距', '设计', '12'],
  ['报表中心', '运营指标与定期报告', '数据', '18'],
  ['用户目录', '成员、组织与权限', '开发', '24'],
  ['服务监控', '服务可用性与历史趋势', '数据', '9'],
  ['组件库', '主题和交互状态', '设计', '32'],
  ['接口文档', '联调示例与变更记录', '开发', '16'],
]
export function Cards() {
  const [saved, set] = useState([1]),
    [filter, pick] = useState(0),
    [id, open] = useState(-1),
    [hidden, hide] = useState<number[]>([])
  const { Button, Panel } = useUI()
  const items = projects
    .map((p, i) => ({ p, i }))
    .filter(({ i }) => !hidden.includes(i) && (!filter || saved.includes(i)))
  return (
    <>
      <div className="lab-bar">
        <Segments items={['全部项目', '我的收藏']} value={filter} onChange={pick} />
        <span className="muted">{items.length} 个项目</span>
        {!!hidden.length && <Button onClick={() => hide(hidden.slice(0, -1))}>撤销移除</Button>}
      </div>
      {!items.length ? (
        <State />
      ) : (
        <div className="lab-cards">
          {items.map(({ p: [name, desc, tag, count], i }) => {
            const Icon = [Layers, ChartColumn, Users, Activity, Box, BookOpen][i]
            return (
              <article key={name}>
                <div className="between">
                  <Icon size={23} />
                  <button
                    title={saved.includes(i) ? '取消收藏' : '收藏'}
                    aria-pressed={saved.includes(i)}
                    onClick={() => set(saved.includes(i) ? saved.filter((x) => x !== i) : [...saved, i])}
                  >
                    <Star size={18} fill={saved.includes(i) ? 'currentColor' : 'none'} />
                  </button>
                </div>
                <h2>{name}</h2>
                <p>{desc}</p>
                <div className="between">
                  <span className="muted">
                    {tag} · {count} 项
                  </span>
                  <Button link onClick={() => open(i)}>
                    查看详情
                  </Button>
                </div>
              </article>
            )
          })}
        </div>
      )}
      {id >= 0 && (
        <Panel size="small" title={projects[id][0]} close={() => open(-1)}>
          <p>{projects[id][1]}</p>
          <div className="lab-bar">
            <Button
              danger
              onClick={() => {
                hide([...hidden, id])
                open(-1)
              }}
            >
              从列表移除
            </Button>
          </div>
        </Panel>
      )}
    </>
  )
}
export function Components() {
  const { Button, Toggle, Panel, confirm } = useUI()
  const [name, set] = useState('部署完成'),
    [level, edit] = useState(0),
    [on, enable] = useState(true),
    [modal, open] = useState(false),
    [result, write] = useState('等待操作')
  return (
    <div className="lab-split">
      <section className="lab-stack">
        <h2>消息设置</h2>
        <label>
          提示内容
          <input className="native" value={name} onChange={(e) => set(e.target.value)} />
        </label>
        <Segments items={['成功', '错误']} value={level} onChange={edit} />
        <div className="option">
          启用操作
          <Toggle label="启用操作" checked={on} change={() => enable(!on)} />
        </div>
      </section>
      <section>
        <h2>交互预览</h2>
        <div className="lab-bar">
          <Button
            disabled={!on || !name.trim()}
            primary
            onClick={() => {
              notify(name, !!level)
              write('消息已送达')
            }}
          >
            显示通知
          </Button>
          <Button disabled={!on} onClick={() => open(true)}>
            打开弹窗
          </Button>
          <Button
            disabled={!on}
            onClick={async () => write((await confirm('确认应用当前配置？')) ? '已确认' : '已取消')}
          >
            二次确认
          </Button>
        </div>
        <p role="status">{result}</p>
      </section>
      {modal && (
        <Panel
          size="small"
          title="消息预览"
          close={() => open(false)}
          action="发送"
          save={() => {
            notify(name, !!level)
            open(false)
            write('消息已送达')
          }}
        >
          <p>{name}</p>
        </Panel>
      )}
    </div>
  )
}
export function Loading() {
  const { Button } = useUI()
  const [phase, set] = useState('idle'),
    [failure, fail] = useState(false)
  const [delay, timing] = useState(1500)
  useEffect(() => {
    if (phase !== 'busy') return
    const id = setTimeout(() => set(failure ? 'error' : 'ready'), delay)
    return () => clearTimeout(id)
  }, [phase, failure, delay])
  return (
    <div className="lab-split">
      <section className="lab-stack">
        <label>
          响应时间 · {delay} ms
          <input
            type="range"
            min={300}
            max={4000}
            step={100}
            disabled={phase === 'busy'}
            value={delay}
            onChange={(e) => timing(+e.target.value)}
          />
        </label>
        <label>
          <input
            disabled={phase === 'busy'}
            type="checkbox"
            checked={failure}
            onChange={(e) => fail(e.target.checked)}
          />{' '}
          模拟请求失败
        </label>
        <div className="flex">
          <Button primary busy={phase === 'busy'} onClick={() => set('busy')}>
            开始加载
          </Button>
          {phase === 'busy' && <Button onClick={() => set('idle')}>取消</Button>}
        </div>
      </section>
      <section aria-live="polite">
        {phase === 'busy' ? (
          <div className="skeleton" role="status" aria-label="正在加载" />
        ) : phase === 'error' ? (
          <State
            error={Error('模拟请求失败')}
            retry={() => {
              fail(false)
              set('busy')
            }}
          />
        ) : phase === 'ready' ? (
          <>
            <h2>加载完成</h2>
            {projects.slice(0, 4).map(([name, desc]) => (
              <div className="option" key={name}>
                {name}
                <span className="muted">{desc}</span>
              </div>
            ))}
          </>
        ) : (
          <State />
        )}
      </section>
    </div>
  )
}
export function Widgets() {
  const { Button } = useUI(),
    active = useActive()
  const [id, select] = useState(0),
    [charge, level] = useState(68),
    [snow, toggle] = useState(false)
  const person = [
    ['陈雨', '产品设计'],
    ['周林', '前端开发'],
    ['李佳', '内容运营'],
  ][id]
  return (
    <div className="lab-cards">
      <article>
        <h2>成员名片</h2>
        <div className="lab-person">
          <strong>{person[0][0]}</strong>
          {person.join(' · ')}
        </div>
        <Button onClick={() => select((id + 1) % 3)}>切换成员</Button>
      </article>
      <article>
        <h2>电量指示</h2>
        <div className="lab-charge">
          <div style={{ width: charge + '%' }} />
          <strong>{charge}%</strong>
        </div>
        <input
          type="range"
          aria-label="电量"
          value={charge}
          onChange={(e) => level(Number(e.target.value))}
        />
      </article>
      <article>
        <h2>降雪效果</h2>
        <div className="lab-snow">
          {Array.from({ length: 32 }, (_, i) => (
            <i
              key={i}
              style={{
                left: ((i * 17) % 99) + '%',
                top: ((i * 29) % 98) + '%',
                animationDelay: -(i % 7) * 0.52 + 's',
                animationPlayState: snow && active ? 'running' : 'paused',
              }}
            />
          ))}
        </div>
        <Button onClick={() => toggle(!snow)}>{snow ? '暂停' : '开始降雪'}</Button>
      </article>
    </div>
  )
}
export function Scrolling({ kind }: { kind: string }) {
  const { Button } = useUI(),
    [position, set] = useState(0),
    el = useRef<HTMLDivElement>(null)
  function go(i: number) {
    el.current?.scrollTo({
      top: i * 256,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  return (
    <>
      <div className="lab-bar">
        {['第一组', '第二组', '第三组', '第四组'].map((n, i) => (
          <Button key={n} onClick={() => go(i)}>
            {n}
          </Button>
        ))}
        <output className="lab-right">已滚动 {position}px</output>
      </div>
      <div className="lab-scroll-wrap">
        <div
          className="lab-scroll"
          data-sticky={kind === 'sticky'}
          ref={el}
          tabIndex={0}
          onScroll={(e) => set(Math.round(e.currentTarget.scrollTop))}
        >
          {['设计', '开发', '测试', '交付'].map((name, i) => (
            <section key={i}>
              <h3>{name}</h3>
              {projects.map(([title, desc]) => (
                <div className="between" key={title}>
                  <span>{title}</span>
                  <small>{desc}</small>
                </div>
              ))}
            </section>
          ))}
        </div>
        {kind === 'betterScroll' && <progress aria-label="滚动进度" value={position} max={768} />}
        {kind === 'backToTop' && position > 60 && (
          <button className="lab-top" onClick={() => go(0)}>
            返回顶部 ↑
          </button>
        )}
      </div>
    </>
  )
}

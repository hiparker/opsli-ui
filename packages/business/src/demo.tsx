import { useState, lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import { RotateCcw } from 'lucide-react'
import { notify } from '@opsli/core'
import { parseFields, validate, type Row } from '@opsli/shared'
import { CodeButton } from './login'
import { Fields, useUI, State } from './ui'
import { Articles, ActivityForm, Cities } from './examples/data'
import { Icons, Charts, Cards, Components, Loading, Widgets, Scrolling } from './examples/showcase'
import { Socket, MapDemo, Verify, Errors, Permissions, Nested, Utils } from './examples/interactive'
import { Pictures, QR, Video, UploadFiles } from './examples/media'
import './demo.css'
const Mall = lazy(() => import('./examples/shop'))
const Writing = lazy(() => import('./examples/writing').then((m) => ({ default: m.Writing })))
function Register() {
  const { Button } = useUI()
  const [row, set] = useState<Row>({})
  const [challenge, issue] = useState<{ phone: string; code: string }>()
  const [success, finish] = useState(false)
  const fields = parseFields(
    'username!:用户名 phone!:手机号:mobile phoneCode!:手机验证码 password!:密码:password',
  )
  const submit = () => {
    const error = validate(fields, row)
    if (error) return notify(error, true)
    if (!challenge || challenge.phone !== row.phone || challenge.code !== row.phoneCode)
      return notify('验证码无效，请使用当前手机号获取的演示验证码', true)
    if (row.password.length < 6) return notify('密码不能少于 6 位', true)
    set({})
    issue(undefined)
    finish(true)
  }
  return (
    <div className="registration">
      <h1>模拟注册</h1>
      <p>请使用测试信息，所有内容仅保留在当前页面，不发送短信或创建后台账号</p>
      {success ? (
        <h2>注册成功</h2>
      ) : (
        <>
          <Fields fields={fields} row={row} set={set} />
          <CodeButton
            send={async () => {
              const error = validate([fields[1]], row)
              if (error) throw Error(error)
              issue({ phone: row.phone, code: String(100000 + Math.floor(Math.random() * 900000)) })
            }}
          />
          {challenge?.phone === row.phone && challenge && <output>演示验证码 {challenge.code}</output>}
          <Button primary onClick={submit}>
            注册
          </Button>
        </>
      )}
      <Link to="/login">返回登录</Link>
    </div>
  )
}
function example(name: string) {
  const [, key, sub] = name.split('/')
  if (name.startsWith('mall/'))
    return ['模拟商城', '仅演示下单与支付流程，不产生真实交易', <Mall name={name} />] as const
  switch (key) {
    case 'table':
      return sub === 'inlineEditTable'
        ? (['行内编辑', '编辑后按 Enter 保存或 Esc 取消', <Articles inline />] as const)
        : (['综合表格', '筛选、排序、批量维护文章，导出当前筛选结果', <Articles inline={false} />] as const)
    case 'icon':
      return [
        sub === 'remixIcon' ? '小清新图标' : sub === 'colorfulIcon' ? '多彩图标' : '常规图标',
        '选择图标，预览并复制 React 源码',
        <Icons style={sub} />,
      ] as const
    case 'form':
      return ['活动表单', '填写活动信息并实时预览', <ActivityForm />] as const
    case 'tree':
      return ['部门树', '勾选部门或整个分组，右侧可移除已选项', <Cities />] as const
    case 'webSocket':
      return ['WebSocket 调试', '连接后发送消息，查看收发记录', <Socket />] as const
    case 'map':
      return ['地图选点', '选择地点后可加载在线地图', <MapDemo />] as const
    case 'verify':
      return ['算术验证码', '本地验证示例，不用于真实登录', <Verify />] as const
    case 'player':
      return ['视频播放器', '本地播放，文件不会上传', <Video />] as const
    case 'upload':
      return ['文件上传', '本地文件队列，支持批量选择和拖放', <UploadFiles />] as const
    case 'qrCode':
      return ['二维码生成', '输入内容后可调整样式并下载矢量图', <QR />] as const
    case 'magnifier':
      return ['图片放大镜', '在图片上移动指针或触摸查看局部细节', <Pictures compare={false} />] as const
    case 'imgComparison':
      return ['图像拖拽比对', '拖动分隔线或使用方向键比较两张图片', <Pictures compare />] as const
    case 'markdown':
    case 'markdownEditor':
    case 'editor':
    case 'codeGenerator':
      return [
        {
          markdown: 'Markdown 阅读器',
          markdownEditor: 'Markdown 编辑器',
          editor: '富文本编辑器',
          codeGenerator: '表单代码生成',
        }[key],
        '修改内容并复制或导出结果',
        <Writing kind={key} />,
      ] as const
    case 'card':
      return ['项目卡片', '查看项目详情、收藏和移除项目', <Cards />] as const
    case 'echarts':
      return ['访问趋势', '按时间和指标查看示例数据', <Charts />] as const
    case 'loading':
      return ['加载与重试', '调整延时并模拟不同请求结果', <Loading />] as const
    case 'element':
      return ['常用组件', '组合使用通知、弹窗和二次确认', <Components />] as const
    case 'smallComponents':
      return ['小组件', '成员切换、电量调节和降雪控制', <Widgets />] as const
    case 'betterScroll':
    case 'sticky':
    case 'backToTop':
      return [
        { betterScroll: '滚动侦测', sticky: '分组吸附', backToTop: '返回顶部' }[key],
        '点击分组定位，滚动列表观察变化',
        <Scrolling kind={key} />,
      ] as const
    case 'errorLog':
      return ['错误日志模拟', '生成演示错误并导出本地日志', <Errors />] as const
    case 'permissions':
      return ['权限检查', '查询当前账号的权限标识', <Permissions />] as const
    case 'nested':
      return ['嵌套路由', '切换层级并查看实际页面路径', <Nested name={name} />] as const
    case 'lodash':
      return ['数据处理', '输入逗号或换行分隔的数据', <Utils />] as const
    default:
      return ['未找到示例', name, <Link to="/">返回首页</Link>] as const
  }
}
export default function Demo({ name }: { name: string }) {
  const [rev, reset] = useState(0),
    { Button } = useUI()
  if (name === 'register')
    return (
      <section className="demo board">
        <Register />
      </section>
    )
  const [title, desc, content] = example(name)
  return (
    <section className="demo">
      <div className="heading">
        <div>
          <h1>{title}</h1>
          <p className="muted">{desc}</p>
        </div>
        <Button onClick={() => reset(rev + 1)}>
          <RotateCcw size={14} />
          重置示例
        </Button>
      </div>
      <div key={name + rev} className="board lab-body">
        <Suspense fallback={<State loading />}>{content}</Suspense>
      </div>
    </section>
  )
}

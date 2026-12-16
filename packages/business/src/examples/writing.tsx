import { useRef, useState } from 'react'
import Markdown from 'react-markdown'
import { Bold, Italic, Underline, List, Undo2, Redo2, Heading2, Code2 } from 'lucide-react'
import { useUI, Segments } from '../ui'
import { CopyButton, DownloadButton } from './tools'

const intro =
  '# 团队协作手册\n\n> 使用 Markdown 组织一份清晰的项目说明。\n\n## 发布前检查\n\n- 核对 **权限和菜单**\n- 完成桌面与移动端测试\n- 在测试环境运行 `pnpm test`\n\n## 更新记录\n\n支持实时预览、切换阅读模式和导出文档。'
export function Documents({ read }: { read: boolean }) {
  const [text, set] = useState(intro),
    [mode, toggle] = useState(read ? 1 : 0)
  const input = useRef<HTMLTextAreaElement>(null)
  const { Button } = useUI()
  function wrap(prefix: string, suffix: string) {
    const node = input.current
    if (!node) return
    const { selectionStart: a, selectionEnd: b } = node,
      part = text.slice(a, b) || '文字'
    set(text.slice(0, a) + prefix + part + suffix + text.slice(b))
    requestAnimationFrame(() => {
      node.focus()
      node.setSelectionRange(a + prefix.length, a + prefix.length + part.length)
    })
  }
  return (
    <>
      <div className="lab-bar">
        <Segments items={['编辑与预览', '阅读', '源码']} value={mode} onChange={toggle} />
        <div className="lab-right flex">
          <CopyButton text={text} />
          <DownloadButton text={text} name="notes.md" />
        </div>
      </div>
      <div className={mode === 0 ? 'lab-split' : 'lab-single'}>
        {mode !== 1 && (
          <section>
            <div className="lab-bar">
              <Button title="二级标题" onClick={() => wrap('## ', '')}>
                <Heading2 size={16} />
              </Button>
              <Button title="加粗" onClick={() => wrap('**', '**')}>
                <Bold size={16} />
              </Button>
              <Button title="行内代码" onClick={() => wrap('`', '`')}>
                <Code2 size={16} />
              </Button>
              <span className="muted lab-right">{text.length} 字符</span>
            </div>
            <textarea
              className="lab-source"
              ref={input}
              aria-label="Markdown"
              rows={15}
              value={text}
              onChange={(e) => set(e.target.value)}
            />
          </section>
        )}
        {mode !== 2 && (
          <article className="lab-article">
            <Markdown skipHtml disallowedElements={['img']}>
              {text || '还没有内容'}
            </Markdown>
          </article>
        )}
      </div>
    </>
  )
}
const format = [
  ['bold', '加粗', Bold],
  ['italic', '斜体', Italic],
  ['underline', '下划线', Underline],
  ['insertUnorderedList', '无序列表', List],
  ['undo', '撤销', Undo2],
  ['redo', '重做', Redo2],
] as const
const initial =
  '<h2>项目周报</h2><p>选择文字后，可以调整<strong>文本格式</strong>或创建清单。</p><ul><li>本周进展</li><li>下周计划</li></ul>'
export function Rich() {
  const ref = useRef<HTMLDivElement>(null)
  const [html, set] = useState(initial),
    [show, preview] = useState(false)
  const { Button } = useUI()
  return (
    <>
      <div className="lab-bar">
        {format.map(([cmd, name, Icon]) => (
          <button
            key={cmd}
            className="lab-format"
            aria-label={name}
            title={name}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              ref.current?.focus()
              document.execCommand(cmd)
              set(ref.current?.innerHTML || '')
            }}
          >
            <Icon size={17} />
          </button>
        ))}
        <div className="lab-right flex">
          <Button onClick={() => preview(!show)}>{show ? '隐藏源码' : '查看源码'}</Button>
          <CopyButton text={html} label="复制 HTML" />
        </div>
      </div>
      <div
        className="lab-article lab-rich"
        role="textbox"
        aria-label="富文本"
        aria-multiline
        contentEditable
        suppressContentEditableWarning
        ref={ref}
        onInput={(e) => set(e.currentTarget.innerHTML)}
        onDrop={(e) => e.preventDefault()}
        onPaste={(e) => {
          e.preventDefault()
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
        }}
      >
        <h2>项目周报</h2>
        <p>
          选择文字后，可以调整<strong>文本格式</strong>或创建清单。
        </p>
        <ul>
          <li>本周进展</li>
          <li>下周计划</li>
        </ul>
      </div>
      {show && <pre>{html}</pre>}
    </>
  )
}
export function Snippet() {
  const { Toggle } = useUI(),
    [title, set] = useState('客户联系表'),
    [fields, change] = useState('姓名，部门，手机，邮箱'),
    [required, check] = useState(true)
  const labels = [
    ...new Set(
      fields
        .split(/[，,\n]/)
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ]
  const source = [
    'export default function ContactForm() {',
    '  return (',
    '    <form>',
    '      <h2>{' + JSON.stringify(title) + '}</h2>',
    ...labels.map(
      (name, i) =>
        '      <label>{' +
        JSON.stringify(name) +
        '}<input name="field' +
        (i + 1) +
        '"' +
        (required ? ' required' : '') +
        ' /></label>',
    ),
    '      <button type="submit">提交</button>',
    '    </form>',
    '  )',
    '}',
  ].join('\n')
  return (
    <div className="lab-split">
      <section className="lab-stack">
        <label>
          表单标题
          <input className="native" value={title} onChange={(e) => set(e.target.value)} />
        </label>
        <label>
          字段名称（用逗号分隔）
          <textarea rows={3} value={fields} onChange={(e) => change(e.target.value)} />
        </label>
        <div className="option">
          字段必填
          <Toggle label="字段必填" checked={required} change={() => check(!required)} />
        </div>
        <h2>{title}</h2>
        {labels.map((label) => (
          <input
            className="native"
            key={label}
            placeholder={label}
            aria-label={label}
            required={required}
          />
        ))}
      </section>
      <section>
        <div className="lab-bar">
          <CopyButton text={source} label="复制代码" />
          <DownloadButton text={source} name="ContactForm.tsx" />
        </div>
        <pre>{source}</pre>
      </section>
    </div>
  )
}
export function Writing({ kind }: { kind: string }) {
  if (kind === 'editor') return <Rich />
  if (kind === 'codeGenerator') return <Snippet />
  return <Documents read={kind === 'markdown'} />
}

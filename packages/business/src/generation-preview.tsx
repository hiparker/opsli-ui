import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, ChevronUp, Copy, FolderOpen } from 'lucide-react'
import { notify } from '@opsli/core'
import {
  compareRevisions,
  incremental,
  lineDiff,
  type Comparison,
  type Preview,
  type Source,
} from './generated-files'
import './generation-preview.css'

export function GenerationPreview({
  preview,
  readOnly,
  selected,
  select,
  children,
  busy,
  local,
  baseline,
  compare,
}: {
  preview: Preview
  selected: number[]
  readOnly?: boolean
  select?: (indices: number[]) => void
  children: ReactNode
  busy: boolean
  local?: Comparison[]
  baseline?: Source[]
  compare?: (files: File[], show: (result: Comparison[]) => void) => void
}) {
  const [summary, setSummary] = useState(false)
  const history = useMemo(
    () => baseline && compareRevisions(baseline, preview.files),
    [baseline, preview.files],
  )
  const changes = !readOnly && !local ? incremental(preview) : undefined
  const matches = history?.files ?? local
  const changed = matches?.findIndex((item) => item.status === '变更') ?? -1
  const [pos, choose] = useState(Math.max(0, changed))
  const [diff, showDiff] = useState(changed >= 0)
  const folder = useRef<HTMLInputElement>(null)
  const files = history?.files ?? preview.files
  const file = files[pos]
  const original = matches?.[pos]?.original
  const lines = useMemo(
    () => (diff && original !== undefined ? lineDiff(original, file.content) : null),
    [diff, original, file],
  )
  const code = useRef<HTMLPreElement>(null)
  const [change, setChange] = useState(0)
  const starts = useMemo(
    () =>
      history && lines
        ? lines.flatMap((line, i) =>
            line.kind !== 'same' && (!i || lines[i - 1].kind === 'same') ? [i] : [],
          )
        : [],
    [history, lines],
  )
  useLayoutEffect(() => {
    const pane = code.current
    const first = pane?.children[starts[change]] as HTMLElement | undefined
    if (pane && first) pane.scrollTop = first.offsetTop - 54
  }, [starts, change, summary])
  const toggle = (i: number) =>
    select?.(selected.includes(i) ? selected.filter((n) => n !== i) : [...selected, i])
  const changeFile = (i: number) => {
    setChange(0)
    choose(i)
    showDiff(matches?.[i]?.status === '变更')
  }
  return (
    <section className="gen-preview" aria-label="生成文件预览">
      <div className="gp-tools">
        <div className="gp-switch">
          <button type="button" aria-pressed={!summary} onClick={() => setSummary(false)}>
            {history ? '文件对比' : '代码预览'} · {files.length}
          </button>
          <button type="button" aria-pressed={summary} onClick={() => setSummary(true)}>
            {history ? '参数对比' : '参数核对'}
          </button>
        </div>
        {history && !summary && (
          <span className="gen-note">
            {Object.entries(history.counts)
              .map(([label, n]) => label + ' ' + n)
              .join(' · ')}
          </span>
        )}
        {!summary && changes && select && compare && (
          <div className="gp-increment">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                select(changes.indices)
                if (changes.indices.length) changeFile(changes.indices[0])
              }}
            >
              仅选增量
            </button>
            <button type="button" disabled={busy} onClick={() => select(files.map((_, i) => i))}>
              全选
            </button>
          </div>
        )}
        {!summary && !readOnly && compare && (
          <>
            <input
              hidden
              type="file"
              multiple
              {...{ webkitdirectory: '' }}
              ref={folder}
              aria-label="选择本地代码目录"
              onChange={(e) => {
                const input = Array.from(e.currentTarget.files ?? [])
                e.currentTarget.value = ''
                if (!input.length) return
                compare?.(input, (result) => {
                  const first = result.findIndex((r) => r.status === '变更')
                  choose(Math.max(0, first))
                  showDiff(first >= 0)
                })
              }}
            />
            <button type="button" disabled={busy} onClick={() => folder.current?.click()}>
              <FolderOpen size={15} /> {local ? '重新对比' : '对比本地目录'}
            </button>
          </>
        )}
      </div>
      {summary ? (
        children
      ) : (
        <>
          <div className="gp-grid">
            <div className="gp-files" aria-label="生成文件">
              {files.map(({ path }, i) => (
                <div key={path} className={pos === i ? 'chosen' : ''}>
                  {!readOnly && (
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={selected.includes(i)}
                      onChange={() => toggle(i)}
                      aria-label={'生成 ' + path}
                    />
                  )}
                  <button type="button" title={path} aria-current={i === pos} onClick={() => changeFile(i)}>
                    <span>{path.split('/').pop()}</span>
                    <small>{matches?.[i]?.status ?? changes?.status[i] ?? path.split('/')[0]}</small>
                  </button>
                </div>
              ))}
            </div>
            <div className="gp-mobile">
              <select
                aria-label="查看文件"
                value={pos}
                onChange={(e) => changeFile(Number(e.target.value))}
              >
                {files.map(({ path }, i) => (
                  <option key={path} value={i}>
                    {history
                      ? [
                          history.files[i].status,
                          path.split('/').pop(),
                          path.slice(0, path.lastIndexOf('/') + 1),
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : [
                          path.split('/').pop(),
                          local?.[i]?.status ?? changes?.status[i] ?? path.split('/')[0],
                        ].join(' · ')}
                  </option>
                ))}
              </select>
              {!readOnly && (
                <label>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={selected.includes(pos)}
                    onChange={() => toggle(pos)}
                  />
                  生成此文件
                </label>
              )}
            </div>
            <div className="gp-view">
              <div className="gp-path">
                <code title={file.path}>
                  <span>{file.path.slice(0, file.path.lastIndexOf('/') + 1)}</span>
                  {file.path.split('/').pop()}
                </code>
                {starts.length > 1 && (
                  <div className="gp-jump">
                    <button
                      type="button"
                      aria-label="上一处差异"
                      disabled={change === 0}
                      onClick={() => setChange(change - 1)}
                    >
                      <ChevronUp size={15} />
                    </button>
                    <span aria-live="polite">
                      {change + 1}/{starts.length}
                    </span>
                    <button
                      type="button"
                      aria-label="下一处差异"
                      disabled={change === starts.length - 1}
                      onClick={() => setChange(change + 1)}
                    >
                      <ChevronDown size={15} />
                    </button>
                  </div>
                )}
                {original !== undefined && (
                  <button type="button" aria-pressed={diff} onClick={() => showDiff(!diff)}>
                    {diff ? '看源码' : '看差异'}
                  </button>
                )}
                <button
                  type="button"
                  title="复制生成源码"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(file.content)
                      notify('已复制生成源码')
                    } catch {
                      notify('复制失败，请手动选择代码复制')
                    }
                  }}
                >
                  <Copy size={15} />
                </button>
              </div>
              <pre
                ref={code}
                key={pos + String(diff)}
                className={lines ? undefined : 'gp-source'}
                tabIndex={0}
                aria-label={lines ? (history ? '基准与目标代码差异' : '本地与生成代码差异') : '生成源码'}
              >
                {lines
                  ? lines.map((line, i) => (
                      <span className={'gp-' + line.kind} key={i}>
                        <i>{line.before ?? ''}</i>
                        <i>{line.after ?? ''}</i>
                        {line.kind === 'add' ? '+ ' : line.kind === 'remove' ? '- ' : '  '}
                        {line.text}
                        {'\n'}
                      </span>
                    ))
                  : file.content}
              </pre>
            </div>
          </div>
          {history && (
            <div className="gp-caption">
              <span>− 基准 / + 目标</span>
              <span>只对比当次下载的文件，单侧文件不代表新增或删除</span>
            </div>
          )}
          {!readOnly && (
            <div className="gp-caption">
              <span aria-live="polite">
                <Check size={14} />
                已选 {selected.length} / {files.length}
              </span>
              <span>
                {local
                  ? '默认选新增文件 · − 本地 / + 生成'
                  : changes
                    ? '同模板历史 · ' +
                      (changes.indices.length
                        ? '新增 ' + changes.added + ' · 变更 ' + changes.changed
                        : '无增量文件')
                    : compare
                      ? '可选上次解压的目录进行对比，源码不上传'
                      : '每张表至少选择一个文件'}
              </span>
            </div>
          )}
        </>
      )}
    </section>
  )
}

import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, Copy, FolderOpen } from 'lucide-react'
import { notify } from '@opsli/core'
import { lineDiff, type Comparison, type Preview } from './generated-files'
import './generation-preview.css'

export function GenerationPreview({
  preview,
  readOnly,
  selected,
  select,
  children,
  busy,
  local,
  compare,
}: {
  preview: Preview
  selected: number[]
  readOnly?: boolean
  select?: (indices: number[]) => void
  children: ReactNode
  busy: boolean
  local?: Comparison[]
  compare?: (files: File[], show: (result: Comparison[]) => void) => void
}) {
  const [summary, setSummary] = useState(false)
  const changed = local?.findIndex((item) => item.status === '变更') ?? -1
  const [pos, choose] = useState(Math.max(0, changed))
  const [diff, showDiff] = useState(changed >= 0)
  const folder = useRef<HTMLInputElement>(null)
  const files = preview.files
  const file = files[pos]
  const original = local?.[pos]?.original
  const lines = useMemo(
    () => (diff && original !== undefined ? lineDiff(original, file.content) : null),
    [diff, original, file],
  )
  const toggle = (i: number) =>
    select?.(selected.includes(i) ? selected.filter((n) => n !== i) : [...selected, i])
  const changeFile = (i: number) => {
    choose(i)
    showDiff(local?.[i]?.status === '变更')
  }
  return (
    <section className="gen-preview" aria-label="生成文件预览">
      <div className="gp-tools">
        <div className="gp-switch">
          <button type="button" aria-pressed={!summary} onClick={() => setSummary(false)}>
            代码预览 · {files.length}
          </button>
          <button type="button" aria-pressed={summary} onClick={() => setSummary(true)}>
            参数核对
          </button>
        </div>
        {!summary && !readOnly && (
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
                    <small>{local?.[i]?.status ?? path.split('/')[0]}</small>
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
                    {path.split('/').pop()} · {local?.[i]?.status ?? path.split('/')[0]}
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
                key={pos + String(diff)}
                className={lines ? undefined : 'gp-source'}
                tabIndex={0}
                aria-label={lines ? '本地与生成代码差异' : '生成源码'}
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
          {!readOnly && (
            <div className="gp-caption">
              <span aria-live="polite">
                <Check size={14} />
                已选 {selected.length} / {files.length}
              </span>
              <span>
                {local ? '默认选新增文件 · − 本地 / + 生成' : '可选上次解压的目录进行对比，源码不上传'}
              </span>
            </div>
          )}
        </>
      )}
    </section>
  )
}

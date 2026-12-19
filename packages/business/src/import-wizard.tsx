import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Download, Sparkles, Upload } from 'lucide-react'
import { api, BusinessError, call, saveBlob } from '@opsli/api'
import { notify, useSession } from '@opsli/core'
import type { Resource } from '@opsli/shared'
import { Pick, useTask, useUI, useWide } from './ui'
import { workbenchKey } from './workbench'
import {
  matchSheet,
  mappingIssue,
  savedMapping,
  errorReport,
  type Sheet,
  type Preview,
} from './import-mapping'
import './import-wizard.css'

const base = api + 'excel/smart/'
type Status = { enabled: boolean; remote: boolean; version: number }

export default function ImportWizard({
  resource,
  close,
  done,
}: {
  resource: Resource
  close: () => void
  done: () => void
}) {
  const { Panel, Button, Steps, edition } = useUI()
  const { run, busy } = useTask()
  const scope = workbenchKey(
    edition,
    useSession((s) => s.user),
  )
  const [file, choose] = useState<File>()
  const [source, inspect] = useState<Sheet>()
  const [selecting, setSelecting] = useState(false)
  const sheet = selecting ? undefined : source
  const [keys, assign] = useState<string[]>([])
  const [saved, save] = useState<string[]>()
  const [result, preview] = useState<Preview>()
  const [page, turn] = useState(0)
  const [errors, showErrors] = useState(false)
  const [error, warn] = useState('')
  const [assisted, mark] = useState(false)
  const status = useQuery({
    queryKey: ['import-model', resource.path, scope],
    queryFn: ({ signal }) =>
      call<Status>(base + 'capabilities', 'get', { resource: resource.path }, undefined, signal),
    enabled: !!sheet && !result,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
  const size = useWide() ? 5 : 3
  const rows = result?.preview
  const step = result ? 2 : sheet ? 1 : 0
  const count = rows ? (errors ? rows.issues.length : rows.samples.length) : keys.length
  const pages = Math.max(1, Math.ceil(count / size))
  const current = Math.min(page, pages - 1)
  const start = current * size
  const columns = sheet?.columns ?? []
  const mapped = keys.flatMap((k) => columns.filter((c) => c.key === k))
  const missing = sheet && mappingIssue(sheet, keys)
  const storeKey = (s: Sheet) =>
    'opsli-import:' + JSON.stringify([scope, resource.path, s.headers, s.columns])
  const reset = () => {
    turn(0)
    warn('')
    preview(undefined)
    showErrors(false)
  }
  function form() {
    const body = new FormData()
    body.append('resource', resource.path)
    if (file) body.append('file', file)
    if (sheet) body.append('mapping', keys.join(','))
    return body
  }
  function suggest() {
    const model = status.data
    if (!model?.enabled || assisted) return
    void run(async () => {
      warn('')
      const body = form()
      body.append('version', String(model.version))
      body.append('remote', String(model.remote))
      try {
        const suggestions = await call<Record<string, string>>(base + 'suggest', 'post', body)
        const next = keys.slice()
        for (const [position, key] of Object.entries(suggestions)) {
          const index = Number(position) - 1
          if (next[index] !== '' || next.includes(key) || !columns.some((c) => c.key === key)) throw Error()
          next[index] = key
        }
        assign(next)
        turn(0)
        if (!Object.keys(suggestions).length) warn('未找到可靠匹配，请手动选择字段')
      } catch (e) {
        warn(e instanceof BusinessError ? e.message : '匹配失败，请手动选择字段')
      }
      mark(true)
    })
  }
  function remember() {
    if (!sheet || missing || !scope) return
    try {
      if (saved && saved.every((key, i) => key === keys[i])) {
        localStorage.removeItem(storeKey(sheet))
        save(undefined)
        notify('已删除此表头的映射方案')
      } else {
        localStorage.setItem(storeKey(sheet), JSON.stringify(keys))
        save(keys)
        notify('已保存，相同表头下次自动复用')
      }
    } catch {
      warn('浏览器存储不可用，可继续预检')
    }
  }
  function next() {
    if (!file) return warn('请选择 Excel 文件')
    if (rows?.invalidRows || (result && !result.ticket)) {
      reset()
      inspect(undefined)
      choose(undefined)
      return
    }
    if (selecting && source) {
      setSelecting(false)
      return
    }
    if (missing) return warn(missing)
    void run(async () => {
      warn('')
      try {
        if (!sheet) {
          const data = await call<Sheet>(base + 'inspect', 'post', form())
          const prior = scope ? savedMapping(storeKey(data), data) : undefined
          setSelecting(false)
          inspect(data)
          save(prior)
          assign(prior || matchSheet(data))
          mark(false)
          turn(0)
        } else if (!result) {
          const checked = await call<Preview>(base + 'preview', 'post', form())
          preview(checked)
          showErrors(checked.preview.invalidRows > 0)
          turn(0)
        } else {
          const body = form()
          body.append('ticket', result.ticket)
          await call<number>(base + 'confirm', 'post', body)
          done()
        }
      } catch (e) {
        if (result) preview({ ...result, ticket: '' })
        warn(
          e instanceof BusinessError
            ? e.message
            : result
              ? '提交状态未知，请先核对列表，勿重复提交'
              : '文件处理失败，请检查格式或稍后重试',
        )
      }
    })
  }
  const same = saved && saved.every((k, i) => keys[i] === k)
  return (
    <Panel
      title={'智能导入 · ' + resource.title}
      size={step ? 'detail' : 'normal'}
      close={close}
      busy={busy}
      dirty={!!file}
      save={next}
      back={
        step
          ? () => {
              reset()
              if (!result) setSelecting(true)
            }
          : undefined
      }
      action={
        !sheet
          ? source
            ? '继续匹配'
            : '读取表头'
          : !result
            ? '开始预检'
            : !result.ticket
              ? '重新选择文件'
              : '确认导入 ' + rows?.total + ' 行'
      }
    >
      <div className="import-wizard">
        <Steps items={['选择文件', '匹配字段', '预检确认']} current={step} />
        {!sheet ? (
          <>
            <label className="excel-picker">
              <Upload size={24} />
              <strong>{file?.name || '选择 Excel 文件'}</strong>
              <span>{file ? '点击更换文件' : '支持 .xls 和 .xlsx，最大 10 MB'}</span>
              <input
                type="file"
                accept=".xls,.xlsx"
                aria-label="选择 Excel 文件"
                disabled={busy}
                onChange={(event) => {
                  const item = event.target.files?.[0]
                  if (!item) return
                  const valid =
                    /\.xlsx?$/i.test(item.name) && item.size > 0 && item.size <= 10 * 1024 * 1024
                  inspect(undefined)
                  choose(valid ? item : undefined)
                  warn(valid ? '' : '请选择 10 MB 以内的非空 Excel 文件')
                  event.target.value = ''
                }}
              />
            </label>
            <p>
              只读取第一个工作表，首行为表头。最多 64 列、10 万行，仅新增{resource.detail ? '主表' : ''}
              记录，不覆盖原数据
            </p>
          </>
        ) : !rows ? (
          <>
            <div className="import-toolbar">
              <strong>
                已匹配 {mapped.length} / {keys.length} 列
              </strong>
              {status.data?.enabled && (
                <Button
                  disabled={busy || assisted || !keys.includes('') || mapped.length === columns.length}
                  onClick={suggest}
                >
                  <Sparkles size={14} />
                  {assisted ? '已尝试匹配' : 'AI 匹配'}
                </Button>
              )}
              <Button disabled={busy || !!missing || !scope} onClick={remember}>
                {same ? '删除已保存方案' : saved ? '更新映射方案' : '保存映射方案'}
              </Button>
            </div>
            <p>
              {same ? '已应用本机保存的方案。' : ''}
              {!status.data?.enabled
                ? '当前可用表头匹配和手动选择'
                : '点击 AI 匹配仅发送待匹配表头和候选字段，不发送数据行。' +
                  (status.data.remote ? '远程调用可能计费，请先核对表头' : '使用本机模型')}
            </p>
            <div className="import-columns">
              {sheet.headers.slice(start, start + size).map((label, i) => {
                const n = start + i
                return (
                  <div className="import-pair" key={n}>
                    <span title={label}>
                      {n + 1}. {label}
                    </span>
                    <ArrowRight size={15} aria-hidden />
                    <Pick
                      label={'第' + (n + 1) + '列映射'}
                      value={keys[n] || undefined}
                      disabled={busy}
                      items={[
                        { label: '忽略此列', value: '-' },
                        ...columns
                          .filter((c) => c.key === keys[n] || !keys.includes(c.key))
                          .map((c) => ({
                            label: c.label + (c.required ? ' *' : '') + ' · ' + c.kind,
                            value: c.key,
                          })),
                      ]}
                      onChange={(key) => {
                        warn('')
                        assign(keys.map((k, j) => (j === n ? key : k)))
                      }}
                    />
                  </div>
                )
              })}
            </div>
            <p>{missing || '带 * 为必填字段。未匹配和忽略的列不会写入，预检不调用模型'}</p>
          </>
        ) : (
          <>
            <div className="import-toolbar">
              <strong>
                共 {rows.total} 行 · 通过 {rows.total - rows.invalidRows} 行 · 错误 {rows.invalidRows} 行
              </strong>
              {rows.invalidRows > 0 && (
                <>
                  {!!rows.samples.length && (
                    <Button
                      disabled={busy}
                      onClick={() => {
                        turn(0)
                        showErrors(!errors)
                      }}
                    >
                      {errors ? '查看通过数据' : '查看错误'}
                    </Button>
                  )}
                  <Button
                    disabled={busy}
                    onClick={() =>
                      saveBlob(
                        new Blob([errorReport(rows.issues)], { type: 'text/csv;charset=utf-8' }),
                        '导入错误.csv',
                      )
                    }
                  >
                    <Download size={14} />
                    下载错误报告
                  </Button>
                </>
              )}
            </div>
            <p>
              {rows.invalidRows
                ? '尚未写入。请调整映射或修正文件后重新预检'
                : '仅新增数据，确认前请核对内容。预检结果 10 分钟有效'}
              {!errors ? '，最多预览前 20 行' : ''}
              {mapped.length < keys.length && '。未导入 ' + (keys.length - mapped.length) + ' 列'}
            </p>
            <div
              className="import-review"
              tabIndex={0}
              role="region"
              aria-label={errors ? '错误明细' : '数据预览'}
            >
              <table>
                <thead>
                  <tr>
                    <th>原行号</th>
                    {errors ? (
                      <>
                        <th>原列号</th>
                        <th>目标字段</th>
                        <th>错误原因</th>
                      </>
                    ) : (
                      mapped.map((c) => <th key={c.key}>{c.label}</th>)
                    )}
                  </tr>
                </thead>
                <tbody>
                  {errors
                    ? rows.issues.slice(start, start + size).map((issue, i) => (
                        <tr key={i}>
                          <td>{issue.row}</td>
                          <td>{issue.column || '整行'}</td>
                          <td>{issue.field || '—'}</td>
                          <td title={issue.message}>{issue.message}</td>
                        </tr>
                      ))
                    : rows.samples.slice(start, start + size).map((row) => (
                        <tr key={row.row}>
                          <td>{row.row}</td>
                          {row.values.map((v, i) => (
                            <td title={v} key={i}>
                              {v || '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {pages > 1 && (
          <div className="import-pages">
            <Button disabled={busy || !current} onClick={() => turn(current - 1)}>
              上一页
            </Button>
            <span>
              {current + 1} / {pages}
            </span>
            <Button disabled={busy || current + 1 === pages} onClick={() => turn(current + 1)}>
              下一页
            </Button>
          </div>
        )}
        {error && (
          <div className="pref-error" role="alert">
            {error}
          </div>
        )}
      </div>
    </Panel>
  )
}

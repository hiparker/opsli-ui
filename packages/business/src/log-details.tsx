import { useEffect, useRef, useState } from 'react'
import { Check, Copy, ChevronRight, Monitor } from 'lucide-react'
import { notify } from '@opsli/core'
import { parseFields, type Resource, type Row, type Field } from '@opsli/shared'
import { useUI, useTask, Value } from './ui'
import { logText } from './log-data'
import './log-details.css'

const extra = parseFields(
  'id:记录编号 userId:用户编号 tenantId:租户编号 orgIds:组织编号 createBy:创建人编号 updateBy:更新人编号 updateTime:更新时间 version:版本号',
)
const content = parseFields(
  'method:请求方法 requestUri:请求地址 remoteAddr:来源地址 userAgent:客户端 args:请求参数 returnValue:返回结果 exception:异常信息',
)
const full = new Set([
  'params',
  'args',
  'exception',
  'description',
  'returnValue',
  'requestUri',
  'method',
  'title',
  'userAgent',
])
export function LogDetails({ resource, row, close }: { resource: Resource; row: Row; close: () => void }) {
  const { Panel, Button } = useUI()
  const { run } = useTask()
  const [copiedKey, setCopiedKey] = useState('')
  const timer = useRef<number>()
  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])
  const copy = (key: string, text: string, label: string) =>
    run(async () => {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      if (timer.current) clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopiedKey(''), 1500)
      notify('已复制' + label)
    })
  const present = (f: Field) => row[f.key] != null && row[f.key] !== ''
  const fields = [
    ...resource.fields,
    ...content.filter((f) => !resource.fields.some((col) => col.key === f.key)),
  ].filter(present)
  function item(f: Field) {
    const value = row[f.key],
      raw = typeof value === 'string' ? value : logText(value)
    const client = f.key === 'userAgent'
    const isCopied = copiedKey === f.key
    return (
      <div className={'log-item' + (full.has(f.key) ? ' log-full' : '')} key={f.key}>
        <span className="log-label">{f.label}</span>
        <div className="log-value">
          {client && (
            <strong>
              <Monitor size={15} />
              <Value field={f} value={value} />
            </strong>
          )}
          {full.has(f.key) ? <pre>{logText(value)}</pre> : <Value field={f} value={value} />}
        </div>
        <button
          type="button"
          className={isCopied ? 'copied' : ''}
          title={isCopied ? '已复制' : '复制' + f.label}
          aria-label={'复制' + f.label}
          onClick={() => copy(f.key, raw, f.label)}
        >
          {isCopied ? <Check size={14} /> : <Copy size={14} />}
        </button>
      </div>
    )
  }
  const meta = extra.filter(present)
  const copyAll = () => {
    const bundle = Object.fromEntries(
      [...fields, ...meta].map((f) => [f.label, typeof row[f.key] === 'string' ? row[f.key] : logText(row[f.key])]),
    )
    return copy('__all__', JSON.stringify(bundle, null, 2), '完整日志')
  }
  return (
    <Panel size="large" title={resource.title + '详情'} close={close}>
      <div className="log-head-bar">
        <span className="muted">共 {fields.length + meta.length} 项记录字段</span>
        <Button onClick={copyAll}>
          {copiedKey === '__all__' ? <Check size={14} /> : <Copy size={14} />}
          {copiedKey === '__all__' ? '已复制完整日志' : '复制完整日志'}
        </Button>
      </div>
      <div className="log-info">
        {fields.filter((f) => !full.has(f.key)).map(item)}
        {fields.filter((f) => full.has(f.key)).map(item)}
      </div>
      {!!meta.length && (
        <details className="log-meta">
          <summary>
            <ChevronRight size={15} />
            更多信息
          </summary>
          <div className="log-info">{meta.map(item)}</div>
        </details>
      )}
    </Panel>
  )
}

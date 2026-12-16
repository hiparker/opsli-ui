import { useState } from 'react'
import { Button, ConfigProvider, Space } from 'antd'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { ListProps, LoginProps } from '@opsli/business'

export function LoginPage({ art, form }: LoginProps) {
  return (
    <main className="login pro-login">
      {art}
      <section className="form-wrap">
        <ConfigProvider componentSize="large">{form}</ConfigProvider>
      </section>
    </main>
  )
}

export function ListPage({ title, create, query, advanced, toolbar, count, children }: ListProps) {
  const [expanded, set] = useState(false)
  return (
    <section className="pro-list">
      <div className="heading">
        <div>
          <h1>{title}</h1>
        </div>
        {create}
      </div>
      {query && (
        <div className={'board filters ' + (advanced && !expanded ? 'brief' : '')}>
          {query}
          {advanced && (
            <Button type="link" aria-expanded={expanded} onClick={() => set(!expanded)}>
              {expanded ? '收起条件' : '高级查询'}
              {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </Button>
          )}
        </div>
      )}
      <div className="board">
        <div className="between actions">
          <strong>
            查询结果　<span>{count} 条记录</span>
          </strong>
          <Space wrap>{toolbar}</Space>
        </div>
        {children}
      </div>
    </section>
  )
}

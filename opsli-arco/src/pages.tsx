import { Divider, Space } from '@arco-design/web-react'
import type { ListProps, LoginProps } from '@opsli/business'

export function LoginPage({ art, form }: LoginProps) {
  return (
    <main className="login">
      {art}
      <section className="form-wrap">{form}</section>
    </main>
  )
}

export function ListPage({ title, create, query, toolbar, count, children }: ListProps) {
  return (
    <section className="compact-list">
      <div className="heading">
        <div>
          <h1>{title}</h1>
        </div>
        {create}
      </div>
      <div className="board">
        {query}
        {query && <Divider style={{ margin: '14px 0', borderColor: 'var(--line)' }} />}
        <div className="between actions">
          <strong>共 {count} 条记录</strong>
          <Space wrap>{toolbar}</Space>
        </div>
        {children}
      </div>
    </section>
  )
}

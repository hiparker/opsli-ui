import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ListPage, LoginPage } from './pages'
import { createRoot } from 'react-dom/client'
import {
  Alert,
  Breadcrumb,
  Button,
  ConfigProvider,
  DatePicker,
  Drawer,
  Dropdown,
  Empty,
  Input,
  InputNumber,
  Menu,
  Modal,
  Pagination,
  Radio,
  Select,
  Spin,
  Steps,
  Switch,
  Table,
  Tabs,
  Tag,
} from '@arco-design/web-react'
import zh from '@arco-design/web-react/es/locale/zh-CN'
import '@arco-design/web-react/dist/css/arco.css'
import { X, RefreshCw } from 'lucide-react'
import { Panel, Workspace, Link, useWide, useDelay, type Kit, type Generated, type NavNode, type MenuAction } from '@opsli/business'
import type { Row } from '@opsli/shared'
import './theme.css'

function ancestorKeys(nodes: NavNode[], target: string): string[] {
  for (const n of nodes) {
    if (n.path === target) return []
    const sub = ancestorKeys(n.children, target)
    if (sub.length || n.children.some((c) => c.path === target)) return [n.path, ...sub]
  }
  return []
}

function ArcoNavMenu({
  nodes,
  active,
  horizontal,
  dark,
  onNavigate,
  highlightPath,
}: {
  nodes: NavNode[]
  active: string
  horizontal: boolean
  dark: boolean
  onNavigate: (path: string) => void
  highlightPath?: string
}) {
  const [openKeys, setOpenKeys] = useState<string[]>(() => (horizontal ? [] : ancestorKeys(nodes, active)))
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (horizontal) setOpenKeys([])
    else {
      const next = ancestorKeys(nodes, active)
      if (next.length) setOpenKeys((prev) => [...new Set([...prev, ...next])])
    }
  }, [active, horizontal, nodes])

  useEffect(() => {
    if (!horizontal) return
    const outside = (e: PointerEvent) => {
      const sidebar = rootRef.current?.closest('.sidebar')
      if (!sidebar?.contains(e.target as Node)) setOpenKeys([])
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [horizontal])

  const renderNodes = (list: NavNode[]) =>
    list.map((n) => {
      if (n.external) {
        return (
          <Menu.Item key={n.path}>
            <a href={n.path} target="_blank" rel="noreferrer">
              {n.icon}
              <span>{n.label}</span>
            </a>
          </Menu.Item>
        )
      }
      if (n.children.length && n.path !== '/') {
        return (
          <Menu.SubMenu
            key={n.path}
            title={
              <>
                {n.icon}
                <span>{n.label}</span>
              </>
            }
          >
            {renderNodes(n.children)}
          </Menu.SubMenu>
        )
      }
      return (
        <Menu.Item key={n.path}>
          <Link
            to={n.path}
            tabIndex={-1}
            aria-current={n.path === active ? 'page' : undefined}
            data-selected={highlightPath === n.path ? 'true' : undefined}
            onClick={(e) => e.preventDefault()}
          >
            {n.icon}
            <span>{n.label}</span>
          </Link>
        </Menu.Item>
      )
    })

  return (
    <div ref={rootRef} className="nav-menu-host">
      <Menu
        mode={horizontal ? 'horizontal' : 'vertical'}
        theme={dark ? 'dark' : 'light'}
        ellipsis={false}
        levelIndent={16}
        triggerProps={{
          trigger: 'click',
          getPopupContainer: (node) => node.closest('.sidebar') || document.body,
        }}
        selectedKeys={highlightPath ? [highlightPath] : [active]}
        openKeys={openKeys}
        onClickSubMenu={(key, keys) => {
          setOpenKeys(horizontal ? (openKeys.includes(key) ? [] : [key]) : keys)
        }}
        onClickMenuItem={(key) => {
          if (!/^https?:\/\//.test(key)) onNavigate(key)
          if (horizontal) setOpenKeys([])
        }}
      >
        {renderNodes(nodes)}
      </Menu>
    </div>
  )
}

function ArcoTabBar({
  items,
  active,
  onSelect,
  onClose,
  menuFor,
  extra,
}: {
  items: { key: string; label: string; closable: boolean; icon?: React.ReactNode }[]
  active: string
  onSelect: (key: string) => void
  onClose: (key: string) => void
  menuFor?: (key: string) => MenuAction[]
  extra?: React.ReactNode
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const sync = () => {
      const el = wrap.querySelector<HTMLElement>('.arco-tabs-header-title-active')
      el?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
    }
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [active, items.length])

  return (
    <div className="tab-line" ref={wrapRef}>
      <Tabs
        className="opsli-tabs tabs"
        type="line"
        size="small"
        activeTab={active}
        onChange={onSelect}
        extra={extra}
      >
        {items.map((item) => {
          const actions = menuFor?.(item.key)
          const labelNode = (
            <span
              className={item.key === active ? 'tab-label active' : 'tab-label'}
              onAuxClick={(e) => {
                if (e.button === 1 && item.closable) {
                  e.preventDefault()
                  onClose(item.key)
                }
              }}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.closable && (
                <button
                  type="button"
                  className="tab-close"
                  title={'关闭' + item.label}
                  aria-label={'关闭' + item.label}
                  onClick={(e) => {
                    e.stopPropagation()
                    onClose(item.key)
                  }}
                >
                  <X size={12} />
                </button>
              )}
            </span>
          )
          return (
            <Tabs.TabPane
              key={item.key}
              title={
                actions?.length ? (
                  <Dropdown
                    trigger="contextMenu"
                    position="bl"
                    droplist={
                      <Menu>
                        {actions.map((act) => (
                          <Menu.Item
                            key={act.label}
                            disabled={act.disabled}
                            onClick={(e) => {
                              e.stopPropagation()
                              act.run()
                            }}
                          >
                            {act.label}
                          </Menu.Item>
                        ))}
                      </Menu>
                    }
                  >
                    {labelNode}
                  </Dropdown>
                ) : (
                  labelNode
                )
              }
            />
          )
        })}
      </Tabs>
    </div>
  )
}

const kit: Kit = {
  ListPage,
  LoginPage,
  LoginDialog: ({ title, close, children }) => (
    <Modal
      visible
      focusLock
      autoFocus
      escToExit
      maskClosable={false}
      style={{ width: 'min(560px, 94vw)' }}
      title={title}
      onCancel={close}
      footer={null}
    >
      {children}
    </Modal>
  ),
  edition: 'arco',
  Provider: ({ color, children }) => (
    <ConfigProvider locale={zh} theme={{ primaryColor: color }}>
      {children}
    </ConfigProvider>
  ),
  Alert: ({ type, text, action, close, floating }) => (
    <div className={floating ? 'opsli-alert-float' : 'opsli-alert-inline'}>
      <Alert
        type={type}
        showIcon
        content={text}
        action={action}
        closable={!!close}
        onClose={close}
        closeElement={
          <span aria-label="关闭提示">
            <X size={14} />
          </span>
        }
      />
    </div>
  ),
  Tag: ({ tone = 'default', children }) => (
    <Tag
      size="small"
      color={
        tone === 'success'
          ? 'green'
          : tone === 'danger'
            ? 'red'
            : tone === 'warning'
              ? 'orange'
              : tone === 'brand'
                ? 'arcoblue'
                : 'gray'
      }
    >
      {children}
    </Tag>
  ),
  Breadcrumb: ({ items }) => (
    <Breadcrumb className="crumb">
      {items.map((item, i) => (
        <Breadcrumb.Item key={item.label + i}>
          {item.to && i < items.length - 1 ? <Link to={item.to}>{item.label}</Link> : <b>{item.label}</b>}
        </Breadcrumb.Item>
      ))}
    </Breadcrumb>
  ),
  TabBar: ArcoTabBar,
  NavMenu: ArcoNavMenu,
  StateView: ({ loading, error, retry }) =>
    loading ? (
      <div className="empty" role="status">
        <Spin />
        <span>加载中…</span>
      </div>
    ) : (
      <div className="empty" role="status">
        <Empty description={error?.message || '暂无数据'} />
        {retry && (
          <Button size="small" icon={<RefreshCw size={13} />} onClick={retry}>
            重新加载
          </Button>
        )}
      </div>
    ),
  Button: ({ primary, danger, link, busy, submit, children, ...rest }) => (
    <Button
      {...rest}
      htmlType={submit ? 'submit' : 'button'}
      aria-busy={!!busy}
      disabled={busy || rest.disabled}
      loading={useDelay(!!busy)}
      type={link ? 'text' : primary ? 'primary' : 'secondary'}
      status={danger ? 'danger' : undefined}
    >
      {children}
    </Button>
  ),
  Steps: ({ items, current }) => (
    <Steps current={current + 1} size="small">
      {items.map((title) => (
        <Steps.Step key={title} title={title} />
      ))}
    </Steps>
  ),
  Panel,
  confirm: (message) =>
    new Promise((resolve) => {
      Modal.confirm({
        title: '请确认',
        content: message,
        okText: '确认',
        cancelText: '取消',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      })
    }),
  Toggle: ({ checked, label, change }) => (
    <Switch aria-label={label} size="small" checked={checked} onChange={change} />
  ),
  Actions: ({ items, children }) => (
    <Dropdown
      trigger="click"
      droplist={
        <Menu>
          {items.map((item) => (
            <Menu.Item key={item.label} disabled={item.disabled} onClick={item.run}>
              <span className={item.danger ? 'danger-text' : ''}>{item.label}</span>
            </Menu.Item>
          ))}
        </Menu>
      }
    >
      {children as React.ReactElement}
    </Dropdown>
  ),
  Drawer: ({ open, width, title, close, after, footer, children }) => (
    <Drawer
      wrapClassName="opsli-drawer"
      title={title}
      visible={open}
      width={width}
      focusLock
      autoFocus
      escToExit={false}
      maskClosable={false}
      onCancel={close}
      afterClose={after}
      unmountOnExit
      footer={footer}
    >
      {children}
    </Drawer>
  ),
  Surface: ({ open, after, width, title, busy, save, close, action, footer, children }) => (
    <Modal
      visible={open}
      escToExit
      autoFocus
      focusLock
      maskClosable={false}
      style={{ width: 'min(' + width + 'px, 94vw)' }}
      afterClose={after}
      unmountOnExit
      title={title}
      onCancel={close}
      onOk={save}
      okText={action || '保存'}
      cancelText="取消"
      okButtonProps={{ disabled: !!busy }}
      confirmLoading={useDelay(!!busy)}
      footer={footer ?? (save ? undefined : null)}
    >
      {children}
    </Modal>
  ),
  Grid: ({ cols, rows, loading, selected, select }) => {
    return (
      <Table<Row>
        rowKey="id"
        size="small"
        loading={loading}
        data={rows}
        pagination={false}
        scroll={{ x: cols.reduce((sum, col) => sum + (col.width || 144), select ? 44 : 0) }}
        rowSelection={
          select
            ? { columnWidth: 44, selectedRowKeys: selected, onChange: (keys) => select(keys.map(String)) }
            : undefined
        }
        columns={cols.map((c) => ({
          title: c.title,
          dataIndex: c.key,
          key: c.key,
          width: c.width,
          fixed: c.key === 'actions' ? 'right' : c.fixed ? 'left' : undefined,
          render: (_, r) => c.render(r),
        }))}
      />
    )
  },
  Pager: ({ page, size, total, change }) => (
    <Pagination
      total={total}
      current={page}
      simple={!useWide()}
      pageSize={size}
      sizeCanChange
      onPageSizeChange={(s) => change(1, s)}
      onChange={(p, s) => change(s === size ? p : 1, s)}
    />
  ),
  Control: ({ field: f, value, onChange }) => {
    const val = String(value ?? ''),
      hint = f.label,
      disabled = f.readonly
    if (f.kind === 'radio' && f.choices) {
      return (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center' }}>
          <Radio.Group
            aria-label={hint}
            disabled={disabled}
            value={val || undefined}
            onChange={onChange}
            options={f.choices}
          />
          {!f.required && val && !disabled && (
            <Button size="small" type="text" onClick={() => onChange('')}>
              清空
            </Button>
          )}
        </div>
      )
    }
    if (f.choices) {
      const many = f.kind === 'multi'
      return (
        <Select
          aria-label={hint}
          className="opsli-select"
          placeholder={hint}
          allowClear
          showSearch
          disabled={disabled}
          mode={many ? 'multiple' : undefined}
          options={f.choices}
          value={many ? (val ? val.split(',') : []) : val || undefined}
          onChange={(v) => onChange(Array.isArray(v) ? v.join(',') : (v ?? ''))}
        />
      )
    }
    if (f.kind === 'date' || f.kind === 'datetime') {
      const fmt = f.kind === 'datetime' ? 'YYYY-MM-DD HH:mm:ss' : 'YYYY-MM-DD'
      return (
        <DatePicker
          style={{ width: '100%' }}
          placeholder={hint}
          disabled={disabled}
          allowClear
          showTime={f.kind === 'datetime'}
          format={fmt}
          value={val || undefined}
          inputProps={{ 'aria-label': hint }}
          onChange={(str) => onChange(str ?? '')}
        />
      )
    }
    if (f.kind === 'number') {
      const n = val === '' ? undefined : Number(val)
      return (
        <InputNumber
          aria-label={hint}
          style={{ width: '100%' }}
          placeholder={hint}
          disabled={disabled}
          min={f.min}
          max={f.maxNum}
          precision={f.rule === 'integer' ? 0 : undefined}
          value={n !== undefined && Number.isFinite(n) ? n : undefined}
          onChange={(v) => onChange(v == null ? '' : String(v))}
        />
      )
    }
    const props = {
      'aria-label': hint,
      placeholder: hint,
      disabled,
      value: val,
      onChange: (v: string) => onChange(v),
    }
    if (f.kind === 'textarea') return <Input.TextArea {...props} autoSize={{ minRows: 3, maxRows: 6 }} />
    if (f.kind === 'password') return <Input.Password {...props} autoComplete="new-password" />
    return <Input {...props} addBefore={f.prefix} allowClear />
  },
}
const generated = import.meta.env.DEV
  ? import.meta.glob<Generated>('./views/modules/**/index.tsx')
  : import.meta.glob<Generated>([
      './views/modules/**/index.tsx',
      '!./views/modules/gentest/**',
      '!./views/modules/test/**',
    ])
createRoot(document.getElementById('root')!).render(<Workspace kit={kit} generated={generated} />)

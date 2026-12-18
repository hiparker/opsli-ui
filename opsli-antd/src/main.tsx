import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ListPage, LoginPage } from './pages'
import { createRoot } from 'react-dom/client'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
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
  theme,
  type MenuProps,
} from 'antd'
import zh from 'antd/locale/zh_CN'
import { X, RefreshCw } from 'lucide-react'

import { Panel, Workspace, Link, useWide, useDelay, type Kit, type Generated, type NavNode, type MenuAction } from '@opsli/business'
import type { Row } from '@opsli/shared'
import './theme.css'

dayjs.locale('zh-cn')

function ancestorKeys(nodes: NavNode[], target: string): string[] {
  for (const n of nodes) {
    if (n.path === target) return []
    const sub = ancestorKeys(n.children, target)
    if (sub.length || n.children.some((c) => c.path === target)) return [n.path, ...sub]
  }
  return []
}

function AntdNavMenu({
  nodes,
  active,
  horizontal,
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

  const mapItems = (list: NavNode[]): NonNullable<MenuProps['items']> =>
    list.map((n) => {
      if (n.external) {
        return {
          key: n.path,
          icon: n.icon,
          label: (
            <a href={n.path} target="_blank" rel="noreferrer">
              {n.label}
            </a>
          ),
        }
      }
      if (n.children.length && n.path !== '/') {
        return {
          key: n.path,
          icon: n.icon,
          label: n.label,
          children: mapItems(n.children),
        }
      }
      return {
        key: n.path,
        icon: n.icon,
        label: (
          <Link
            to={n.path}
            tabIndex={-1}
            aria-current={n.path === active ? 'page' : undefined}
            data-selected={highlightPath === n.path ? 'true' : undefined}
            onClick={(e) => e.preventDefault()}
          >
            {n.label}
          </Link>
        ),
      }
    })

  return (
    <div ref={rootRef} className="nav-menu-host">
      <Menu
        mode={horizontal ? 'horizontal' : 'inline'}
        theme="dark"
        inlineIndent={16}
        disabledOverflow={horizontal}
        triggerSubMenuAction="click"
        getPopupContainer={(node) => node.closest('.sidebar') || document.body}
        selectedKeys={highlightPath ? [highlightPath] : [active]}
        openKeys={openKeys}
        onOpenChange={(keys) => setOpenKeys(horizontal ? keys.slice(-1) : keys)}
        onClick={({ key }) => {
          if (!/^https?:\/\//.test(key)) onNavigate(key)
          if (horizontal) setOpenKeys([])
        }}
        items={mapItems(nodes)}
      />
    </div>
  )
}

function AntdTabBar({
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
      const el = wrap.querySelector<HTMLElement>('.ant-tabs-tab-active')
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
        activeKey={active}
        onChange={onSelect}
        tabBarExtraContent={extra}
        items={items.map((item) => {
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
          return {
            key: item.key,
            label: actions?.length ? (
              <Dropdown
                trigger={['contextMenu']}
                menu={{
                  items: actions.map((act) => ({
                    key: act.label,
                    label: act.label,
                    disabled: act.disabled,
                    onClick: ({ domEvent }) => {
                      domEvent.stopPropagation()
                      act.run()
                    },
                  })),
                }}
              >
                {labelNode}
              </Dropdown>
            ) : (
              labelNode
            ),
          }
        })}
      />
    </div>
  )
}

const kit: Kit = {
  ListPage,
  LoginPage,
  LoginDialog: ({ title, close, children }) => (
    <Modal
      open
      centered
      mask={{ closable: false }}
      width="min(560px, 94vw)"
      title={title}
      onCancel={close}
      footer={null}
    >
      {children}
    </Modal>
  ),
  edition: 'antd',
  Provider: ({ dark, color, children }) => (
    <ConfigProvider
      locale={zh}
      theme={{
        algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          colorPrimary: color,
          borderRadius: 6,
          borderRadiusLG: 10,
          controlHeight: 32,
          fontSize: 14,
          fontFamily: 'var(--font-ui)',
          fontWeightStrong: 500,
          colorBgLayout: dark ? '#0c1018' : '#f2f4f8',
          colorBgContainer: dark ? '#141b26' : '#ffffff',
          colorBgElevated: dark ? '#192231' : '#ffffff',
          colorBorderSecondary: dark ? '#232f42' : '#e5eaf2',
        },
        components: {
          Table: {
            headerBg: dark ? '#192231' : '#f7f9fc',
            headerColor: dark ? '#a0b1c8' : '#4e5969',
            borderColor: dark ? '#232f42' : '#e5eaf2',
            rowHoverBg: dark ? '#1c2638' : '#f5f8ff',
          },
          Input: {
            activeBorderColor: color,
            hoverBorderColor: color,
          },
          InputNumber: {
            activeBorderColor: color,
            hoverBorderColor: color,
          },
          DatePicker: {
            activeBorderColor: color,
            hoverBorderColor: color,
          },
          Select: {
            activeBorderColor: color,
            hoverBorderColor: color,
          },
          Button: {
            fontWeight: 500,
          },
          Tabs: {
            horizontalMargin: '0',
            inkBarColor: color,
            itemSelectedColor: color,
            itemHoverColor: color,
            itemColor: dark ? '#a0b1c8' : '#4e5969',
          },
          Menu: {
            darkItemBg: 'transparent',
            darkSubMenuItemBg: 'transparent',
            darkPopupBg: '#0f172a',
            darkItemSelectedBg: color,
            itemHeight: 40,
            subMenuItemBorderRadius: 6,
            itemBorderRadius: 6,
            itemMarginInline: 8,
            itemMarginBlock: 2,
          },
          Modal: {
            borderRadiusLG: 12,
          },
        },
      }}
    >
      {children}
    </ConfigProvider>
  ),
  Alert: ({ type, text, action, close, floating }) => (
    <div className={floating ? 'opsli-alert-float' : 'opsli-alert-inline'}>
      <Alert
        type={type}
        showIcon
        title={text}
        action={action}
        closable={
          close
            ? {
                onClose: close,
                closeIcon: (
                  <span aria-label="关闭提示">
                    <X size={14} />
                  </span>
                ),
              }
            : false
        }
      />
    </div>
  ),
  Tag: ({ tone = 'default', children }) => (
    <Tag
      variant="filled"
      color={
        tone === 'success'
          ? 'success'
          : tone === 'danger'
            ? 'error'
            : tone === 'warning'
              ? 'warning'
              : tone === 'brand'
                ? 'processing'
                : 'default'
      }
    >
      {children}
    </Tag>
  ),
  Breadcrumb: ({ items }) => (
    <Breadcrumb
      className="crumb"
      items={items.map((item, i) => ({
        title: item.to && i < items.length - 1 ? <Link to={item.to}>{item.label}</Link> : <b>{item.label}</b>,
      }))}
    />
  ),
  TabBar: AntdTabBar,
  NavMenu: AntdNavMenu,
  StateView: ({ loading, error, retry }) =>
    loading ? (
      <div className="empty" role="status">
        <Spin description="加载中…" />
      </div>
    ) : (
      <div className="empty" role="status">
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={error?.message || '暂无数据'}>
          {retry && (
            <Button size="small" icon={<RefreshCw size={13} />} onClick={retry}>
              重新加载
            </Button>
          )}
        </Empty>
      </div>
    ),
  Button: ({ primary, danger, link, busy, submit, children, ...rest }) => (
    <Button
      {...rest}
      htmlType={submit ? 'submit' : 'button'}
      aria-busy={!!busy}
      disabled={busy || rest.disabled}
      loading={useDelay(!!busy)}
      type={link ? 'link' : primary ? 'primary' : 'default'}
      danger={danger}
    >
      {children}
    </Button>
  ),
  Steps: ({ items, current }) => (
    <Steps current={current} size="small" responsive={false} items={items.map((title) => ({ title }))} />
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
      trigger={['click']}
      menu={{
        items: items.map((item) => ({
          key: item.label,
          label: item.label,
          danger: item.danger,
          disabled: item.disabled,
          onClick: item.run,
        })),
      }}
    >
      {children as React.ReactElement}
    </Dropdown>
  ),
  Drawer: ({ open, width, title, close, after, footer, children }) => (
    <Drawer
      rootClassName="opsli-drawer"
      title={title}
      open={open}
      size={width}
      push={false}
      keyboard={false}
      mask={{ closable: false }}
      onClose={close}
      afterOpenChange={(visible) => {
        if (!visible) after()
      }}
      destroyOnHidden
      footer={footer}
    >
      {children}
    </Drawer>
  ),
  Surface: ({ open, after, width, title, busy, save, close, action, footer, children }) => (
    <Modal
      open={open}
      centered
      mask={{ closable: false }}
      width={'min(' + width + 'px, 94vw)'}
      afterClose={after}
      destroyOnHidden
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
        dataSource={rows}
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
      showSizeChanger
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
            onChange={(e) => onChange(e.target.value)}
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
          style={{ width: '100%' }}
          placeholder={hint}
          allowClear
          showSearch
          disabled={disabled}
          mode={many ? 'multiple' : undefined}
          options={f.choices}
          value={many ? (val ? val.split(',') : []) : val || undefined}
          onChange={(v) => onChange(Array.isArray(v) ? v.join(',') : (v ?? ''))}
          filterOption={(input, opt) => String(opt?.label).toLowerCase().includes(input.toLowerCase())}
        />
      )
    }
    if (f.kind === 'date' || f.kind === 'datetime') {
      const fmt = f.kind === 'datetime' ? 'YYYY-MM-DD HH:mm:ss' : 'YYYY-MM-DD'
      const parsed = val ? dayjs(val) : null
      return (
        <DatePicker
          aria-label={hint}
          style={{ width: '100%' }}
          placeholder={hint}
          disabled={disabled}
          allowClear
          showTime={f.kind === 'datetime'}
          format={fmt}
          value={parsed && parsed.isValid() ? parsed : null}
          onChange={(_, str) => onChange(Array.isArray(str) ? (str[0] ?? '') : (str ?? ''))}
        />
      )
    }
    if (f.kind === 'number') {
      const n = val === '' ? null : Number(val)
      return (
        <InputNumber
          aria-label={hint}
          style={{ width: '100%' }}
          placeholder={hint}
          disabled={disabled}
          min={f.min}
          max={f.maxNum}
          precision={f.rule === 'integer' ? 0 : undefined}
          value={n !== null && Number.isFinite(n) ? n : null}
          onChange={(v) => onChange(v == null ? '' : String(v))}
        />
      )
    }
    const props = {
      'aria-label': hint,
      placeholder: hint,
      disabled,
      value: val,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
    }
    if (f.kind === 'textarea') return <Input.TextArea {...props} autoSize={{ minRows: 3, maxRows: 6 }} />
    if (f.kind === 'password') return <Input.Password {...props} autoComplete="new-password" />
    return <Input {...props} addonBefore={f.prefix} allowClear />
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

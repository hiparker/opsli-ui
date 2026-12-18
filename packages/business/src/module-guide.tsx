import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { call, gen, sys } from '@opsli/api'
import { allowed, routes, useSession } from '@opsli/core'
import { list, choices, type Row } from '@opsli/shared'
import { Pick, State, useTask, useUI } from './ui'
import type { EditorProps } from './crud'
import './module-guide.css'

type Guide = { row: Row; completed: string; start: (name: string) => void; close: () => void }

const feedback: Record<string, string> = {
  新增: '表定义已保存，本次操作未修改业务表',
  生成代码: '已请求下载，请核对 ZIP 中的文件后再合入项目',
  同步: '已确认表结构同步，请核对数据库和生成代码的字段',
  生成菜单: '已创建菜单和权限按钮，尚未给角色授权',
}

export function ModuleGuide({ row, completed, start, close }: Guide) {
  const { Panel, Button, edition } = useUI()
  const user = useSession((s) => s.user)
  const can = (op: string) => allowed(user, 'dev_generator_' + op)
  const info = useQuery({
    queryKey: ['module-guide', row.id],
    gcTime: 0,
    retry: false,
    queryFn: () => call<Row | null>(gen + 'logs/getByTableId', 'get', { tableId: row.id }),
  })
  const log = info.data
  const target =
    String(log?.templateId) === '2050101000000000100'
      ? 'arco'
      : String(log?.templateId) === '2050101000000000200'
        ? 'antd'
        : undefined
  const modulePath = log?.moduleName && log?.subModuleName ? log.moduleName + '/' + log.subModuleName : ''
  return (
    <Panel title="模块接入" size="large" close={close}>
      <div className="module-guide">
        <header>
          <strong>{row.comments}</strong> <code>{row.tableName}</code>
        </header>
        {feedback[completed] && <p role="status">{feedback[completed]}</p>}
        <section>
          <div>
            <strong>代码预览与下载</strong>
            <p>选择模板和作者，核对文件差异。已有代码请先对比本地目录</p>
          </div>
          {can('create') ? (
            <Button primary={!log} onClick={() => start('生成代码')}>
              生成代码
            </Button>
          ) : (
            <span>需生成权限</span>
          )}
        </section>
        <section>
          <div>
            <strong>数据库变更</strong>
            <p>预览 SQL 和字段差异，确认后才会同步。已有数据和索引保留</p>
          </div>
          {can('sync') ? <Button onClick={() => start('同步')}>同步预览</Button> : <span>需同步权限</span>}
        </section>
        <section>
          <div>
            <strong>编译与部署</strong>
            {info.isError ? (
              <State loading={false} error={info.error} retry={() => void info.refetch()} />
            ) : modulePath ? (
              <>
                <p>
                  最近生成的接口 <code>/api/v1/{modulePath}</code>
                </p>
                <p>
                  将 API 和业务代码分别合入后端模块。
                  {target ? '页面目录' : '请按模板目录合入页面，React 示例'}{' '}
                  <code>
                    opsli-{target ?? edition}/src/views/modules/{modulePath}
                  </code>
                  ，编译通过后先更新后端
                </p>
                {target && target !== edition && (
                  <p role="status">最近一次生成的是另一套前端，请核对代码模板</p>
                )}
              </>
            ) : (
              <p>
                {info.isLoading
                  ? '正在读取生成记录…'
                  : '生成代码后显示接口与前端目录。下载不会自动修改或部署项目'}
              </p>
            )}
          </div>
        </section>
        <section>
          <div>
            <strong>菜单与角色授权</strong>
            <p>部署后核对菜单和按钮。创建后在角色管理中单独授权，重新登录验证</p>
          </div>
          {can('createMenu') && allowed(user, 'system_menu_select') ? (
            <Button disabled={!log || completed === '生成菜单'} onClick={() => start('生成菜单')}>
              生成菜单
            </Button>
          ) : (
            <span>需菜单查看与生成权限</span>
          )}
        </section>
      </div>
    </Panel>
  )
}

type Plan = {
  path: string
  parent: string
  title: string
  fingerprint: string
  menu: { component: string; url: string; buttons: { title: string; permission: string }[] }
}

export function MenuConfirmation({ row, done, close }: EditorProps) {
  const { Panel } = useUI()
  const { busy, run } = useTask()
  const [parent, choose] = useState('')
  const [plan, show] = useState<Plan>()
  const q = useQuery({
    queryKey: ['module-parents', row.id],
    gcTime: 0,
    retry: false,
    queryFn: async () => list(await call(sys + 'menu/findList')),
  })
  const save = () =>
    run(async () => {
      if (!parent) throw Error('请选择上级菜单')
      const params = { menuParentId: parent, tableId: row.id }
      if (!plan) {
        const data = await call<Plan>(gen + 'logs/menuPreview', 'params', params)
        if (!data?.fingerprint || !data.path || !data.menu?.buttons?.length)
          throw Error('未获取菜单预览，请确认后端已升级')
        show(data)
        return
      }
      try {
        await call(gen + 'logs/confirmMenu', 'params', { ...params, fingerprint: plan.fingerprint })
        done()
      } catch (e) {
        show(undefined)
        throw e
      }
    })
  return (
    <Panel
      title="生成菜单"
      size="large"
      close={close}
      busy={busy}
      save={q.data ? save : undefined}
      action={plan ? '确认创建' : '预览菜单'}
      back={plan ? () => show(undefined) : undefined}
    >
      {!q.data ? (
        <State loading={q.isLoading} error={q.error} retry={() => void q.refetch()} />
      ) : !plan ? (
        <>
          <Pick
            label="上级菜单"
            items={choices(
              q.data.filter((m) => m.type !== '2' && String(m.id) !== '0'),
              'menuName',
            )}
            value={parent}
            onChange={choose}
          />
          <p>按最近一次生成记录预览，确认前不会写入菜单或授权</p>
        </>
      ) : (
        <div className="module-guide">
          <strong>
            {plan.parent} / {plan.title}
          </strong>
          <p>
            菜单地址 <code>{plan.path}</code>
          </p>
          <p>
            页面组件 <code>{plan.menu.component}</code>
          </p>
          {!routes([{ path: plan.path, component: plan.menu.component, title: plan.title }], false)
            .length && (
            <p role="alert">此路径或组件在生产环境中不可见，请返回选择正式业务目录或更换模块名</p>
          )}
          <ul>
            {plan.menu.buttons.map((b) => (
              <li key={b.permission}>
                {b.title} <code>{b.permission}</code>
              </li>
            ))}
          </ul>
          <p>将新增 1 个菜单和 {plan.menu.buttons.length} 个按钮，不会修改角色授权</p>
        </div>
      )}
    </Panel>
  )
}

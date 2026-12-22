import { aiPath, canManageAi } from './ai-menu'
import { useNavigate } from 'react-router-dom'
import { arrange, persist, readFilters, readTablePref, reversedRange } from './list-preferences'
import { ResizeHandle } from './resize-handle'
import { refreshInbox } from './inbox'
import { selectBatchPage } from './generation-batch'
import { ListStatistics } from './list-statistics'
import { AiFilter } from './ai-filter'
import { FilterEditor } from './list-panels'
import { workbenchKey } from './workbench'
import { LogDetails } from './log-details'
import { Dismiss } from './panel'
import {
  Actions,
  Sort,
  OrgTree,
  columnWidth,
  highlightParts,
  TableTools,
  useGridFrame,
} from './table-tools'
import { useActive, useDelay, useViewState } from './view'
import { useWide, type MenuAction } from './ui'
import { useEffect, useState, useMemo, useRef, lazy, Suspense } from 'react'
import { useQueries, useQuery, keepPreviousData } from '@tanstack/react-query'
import { BusinessError, api, account, call, sys, upload, excel } from '@opsli/api'
import { useSession, cache, notify, allowed } from '@opsli/core'
import {
  flatten,
  filters,
  list,
  choices,
  validate,
  validateAll,
  type Resource,
  type Row,
  type Page,
  type Field,
} from '@opsli/shared'
import {
  orgGroup,
  columns,
  detail,
  editFields,
  listParams,
  tableCapabilities,
  normalizeMenuDraft,
  payload,
  users,
} from './resources'
import { Fields, Value, Pick, useFilterChoices, focusInvalid, useUI, useTask, State } from './ui'
import {
  Plus,
  Trash2,
  ChartColumn,
  ArrowDownToLine,
  Search,
  Sparkles,
  ChevronRight,
  Upload,
  Bookmark,
  X,
} from 'lucide-react'
import { menuIcons } from './icons'
import { Assignment } from './assignment'
const ImportWizard = lazy(() => import('./import-wizard'))
const Generator = lazy(() => import('./generator'))
export type Action = { name: string; row: Row }
export type EditorProps = Action & { close: () => void; done: () => void; resource: Resource }
const title = (r: Row) =>
  r.realName ||
  r.roleName ||
  r.menuName ||
  r.typeName ||
  r.tenantName ||
  r.tableName ||
  r.tempName ||
  r.name ||
  r.orgName ||
  r.areaName ||
  r.optionName ||
  r.dictName ||
  r.id
function Edit({ row, resource: r, close, done }: EditorProps) {
  const { Panel, Alert } = useUI(),
    [data, set] = useState<Row>({ ...r.defaults, ...row }),
    { busy, run } = useTask()
  const [conflict, setConflict] = useState(false)
  const latest = useQuery({
    queryKey: ['latest', r.path, row.id],
    enabled: false,
    gcTime: 0,
    queryFn: () => call(api + r.path + '/get', 'get', { id: row.id }),
  })
  const [errors, mark] = useState<Record<string, string>>({})
  const fieldset = useRef<HTMLDivElement>(null)
  const user = useSession((s) => s.user)
  const maySwitch =
    !r.list && !user?.switchTenantId && (user?.izSuperAdmin || allowed(user, 'system_user_tenant'))
  const fields = editFields(r, data).filter((f) => f.key !== 'enableSwitchTenant' || maySwitch)
  const org = r.path === 'system/org',
    menu = r.path === 'system/menu',
    isUserEdit = r.path === users.path && !!row.id,
    lockParent = (org && !!row.id) || ((org || menu) && !row.id && !!row.parentId && row.parentId !== '0')
  const parent = useQuery({
    queryKey: ['tree', r.path, row.id],
    enabled: org || menu,
    queryFn: () =>
      call(sys + (org ? 'org/findTreeByDef' : 'menu/findMenuTreePage'), 'get', {
        id: row.id,
        isGen: true,
        parentId: '0',
      }),
  })
  const save = () => {
    const error = validate(fields, data)
    if (error) {
      mark(validateAll(fields, data))
      focusInvalid(fieldset.current)
      return
    }
    void run(async () => {
      const body = payload(r, data)
      if (r.ownerField && r.ownerId) body[r.ownerField] = r.ownerId
      if (!maySwitch) delete body.enableSwitchTenant
      if (org && !data.id && data.parentCode) body.orgCode = data.parentCode + '_' + body.orgCode
      try {
        await call(api + r.path + (row.id ? '/update' : '/insert'), 'post', body)
      } catch (error) {
        if (error instanceof BusinessError && error.code === 10107) setConflict(true)
        throw error
      }
      done()
    })
  }
  return (
    <Panel
      drawer={r.editor === 'page' || r.editor === 'drawer' ? 'standard' : undefined}
      dirty={JSON.stringify({ ...r.defaults, ...row }) !== JSON.stringify(data)}
      size={fields.length > 6 ? 'large' : fields.length < 3 ? 'small' : 'normal'}
      title={(row.id ? '编辑' : '新增') + r.title.replace(/管理$/, '')}
      close={close}
      save={save}
      busy={busy}
    >
      {conflict && (
        <aside className="conflict">
          <strong>此记录已变更，当前输入已保留</strong>
          <button type="button" disabled={latest.isFetching} onClick={() => latest.refetch()}>
            {latest.isFetching ? '正在读取…' : '查看最新数据'}
          </button>
          {latest.isError && <p>无法读取最新记录，请检查权限或返回列表确认记录是否存在</p>}
          {latest.data && (
            <dl>
              {fields
                .filter((f) => f.kind !== 'password' && f.key in latest.data)
                .map((f) => (
                  <div key={f.key}>
                    <dt>{f.label}</dt>
                    <dd>
                      <Value field={f} value={latest.data[f.key]} />
                    </dd>
                  </div>
                ))}
            </dl>
          )}
        </aside>
      )}
      {isUserEdit && Alert && (
        <div className="form-notice">
          <Alert type="info" text="修改手机号或邮箱将直接更新该账号的绑定联系方式" />
        </div>
      )}
      {(org || menu) && (
        <label>
          上级节点
          <Pick
            label="选择上级"
            disabled={lockParent}
            value={data.parentId}
            items={[
              { value: '0', label: '根节点' },
              ...choices(list(parent.data), org ? 'orgName' : 'menuName').filter(
                (n) => n.value !== data.id && n.value !== '0',
              ),
            ]}
            onChange={(parentId) =>
              set({
                ...data,
                parentId,
                parentCode: flatten(list(parent.data)).find((n) => n.id === parentId)?.orgCode,
              })
            }
          />
        </label>
      )}
      <div ref={fieldset}>
        <Fields
          fields={fields}
          errors={errors}
          row={data}
          set={(next) => {
            if (menu && next.type !== data.type) {
              mark({})
              set(normalizeMenuDraft(next, data.type))
              return
            }
            mark(
              Object.fromEntries(
                Object.entries(errors).filter(
                  ([key]) => data[key] === next[key] && !(key === 'verifyPassword' && data.password !== next.password),
                ),
              ),
            )
            set(next)
          }}
        />
      </div>
      {menu && data.type !== '2' && (
        <div className="flex">
          {Object.entries(menuIcons).map(([icon, Icon]) => (
            <button
              key={icon}
              title={icon}
              className="chip"
              aria-pressed={data.icon === icon}
              onClick={() => set({ ...data, icon })}
            >
              <Icon size={18} />
            </button>
          ))}
        </div>
      )}
    </Panel>
  )
}
function RelatedRecord({ resource, row, close }: EditorProps) {
  const { Panel, Button } = useUI()
  const [page, turn] = useState(1)
  const record = useQuery({
    queryKey: ['related-record', resource.path, row.id],
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) => call(api + resource.path + '/get', 'get', { id: row.id }, undefined, signal),
  })
  const fields = resource.fields.filter((field) => field.key !== resource.ownerField)
  const size = 6
  return (
    <Panel title={resource.title + '详情'} close={close} size="detail">
      {record.data ? (
        <>
          <dl className="related-record">
            {fields.slice((page - 1) * size, page * size).map((field) => (
              <div key={field.key}>
                <dt>{field.label}</dt>
                <dd>
                  <Value field={field} value={record.data[field.key]} />
                </dd>
              </div>
            ))}
          </dl>
          {fields.length > size && (
            <div className="related-pager">
              <Button disabled={page === 1} onClick={() => turn(page - 1)}>
                上一页
              </Button>
              <span aria-live="polite">
                {page} / {Math.ceil(fields.length / size)}
              </span>
              <Button disabled={page * size >= fields.length} onClick={() => turn(page + 1)}>
                下一页
              </Button>
            </div>
          )}
        </>
      ) : (
        <State loading={record.isPending} error={record.error} retry={() => void record.refetch()} />
      )}
    </Panel>
  )
}

function Dialog(p: EditorProps) {
  const { resource: r, name, row, close, done } = p,
    { Panel, Button, Alert } = useUI(),
    { run, busy } = useTask()
  const [file, set] = useState<File>()
  const [batchError, failBatch] = useState(false)
  if (name === '详情' && r.ownerField) return <RelatedRecord {...p} />
  if (name === '详情') return <LogDetails resource={r} row={row} close={close} />
  if (name === '关联明细' && r.detail) {
    const key = r.columns?.[0] ?? ''
    const label = r.fields.find((field) => field.key === key)?.label
    const heading = label && row[key] != null && row[key] !== '' ? label + ' · ' + row[key] : title(row)
    return (
      <Panel drawer="wide" title={r.detail.title} close={close}>
        {row.id ? (
          <Crud
            key={row.id}
            heading={heading}
            resource={{
              ...r.detail,
              ownerId: String(row.id),
              path: r.path + '/details/' + encodeURIComponent(row.id),
            }}
          />
        ) : (
          <p role="alert">缺少主记录 ID，请刷新后重试</p>
        )}
      </Panel>
    )
  }
  if (name === '明细')
    return (
      <Panel drawer="standard" title="字典明细" close={close}>
        {row.id && String(row.id).trim() ? (
          <Crud
            key={row.id}
            resource={detail}
            heading={row.typeName + '（' + row.typeCode + '）'}
            preset={{ typeId: row.id, typeCode: row.typeCode }}
          />
        ) : Alert ? (
          <Alert type="error" text="缺少字典 ID，请刷新列表后重试" />
        ) : (
          <p role="alert">缺少字典 ID，请刷新列表后重试</p>
        )}
      </Panel>
    )
  if (name === '组织成员')
    return (
      <Panel drawer="wide" title={row.orgName + ' · 组织成员'} close={close}>
        <Crud resource={users} preset={{ orgIdGroup: orgGroup(row) }} />
      </Panel>
    )
  if (name === '租户用户')
    return (
      <Panel drawer="wide" title={row.tenantName + ' · 管理员'} close={close}>
        <Crud
          resource={{ ...users, list: 'findPageByTenant' }}
          preset={{ tenantId: row.id, izTenantAdmin: '1' }}
        />
      </Panel>
    )
  if (name === '智能导入' && r.smartImport && !r.ownerField)
    return (
      <Suspense fallback={null}>
        <ImportWizard resource={r} close={close} done={done} />
      </Suspense>
    )
  if (name === '导入')
    return (
      <Panel
        size="small"
        title="Excel 导入"
        close={close}
        busy={busy}
        action="导入"
        save={() =>
          run(async () => {
            if (!file) throw Error('请选择 Excel 文件')
            await upload(api + r.path + '/importExcel', file)
            done()
          })
        }
      >
        <Button onClick={() => run(() => excel(r.path, {}, true))}>下载导入模板</Button>
        <div>
          <label className="excel-picker">
            <Upload size={24} />
            <strong>{file?.name || '选择 Excel 文件'}</strong>
            <span>
              {file ? (file.size / 1024).toFixed(1) + ' KB · 点击重新选择' : '支持 .xls 和 .xlsx'}
            </span>
            <input
              type="file"
              aria-label="选择 Excel 文件"
              accept=".xls,.xlsx"
              disabled={busy}
              onChange={(e) => {
                const item = e.target.files?.[0]
                if (item && (!/\.xlsx?$/i.test(item.name) || !item.size)) {
                  e.target.value = ''
                  set(undefined)
                  notify('请选择非空的 Excel 文件', true)
                  return
                }
                set(item)
              }}
            />
          </label>
        </div>
      </Panel>
    )
  if (['角色', '分配组织', '菜单授权', '修改密码'].includes(name)) return <Assignment {...p} />
  if (['删除', '批量删除', '重置密码', '启用', '停用'].includes(name)) {
    const record =
      r.detail || r.ownerField
        ? r.fields
            .filter((f) => r.columns?.includes(f.key) && row[f.key] != null)
            .slice(0, 2)
            .map((f) => f.label + ' ' + row[f.key])
            .join('、')
        : ''
    const isUser = r.path === users.path
    return (
      <Panel
        size="confirm"
        title={name}
        close={close}
        action={'确认' + name}
        busy={busy}
        save={() =>
          run(async () => {
            if (name.includes('删除')) {
              failBatch(false)
              try {
                await call(
                  api + r.path + (row.ids ? '/delAll' : '/del'),
                  isUser ? 'secure' : 'params',
                  row.ids ? { ids: row.ids.join(',') } : { id: row.id },
                )
              } catch (error) {
                if (row.ids) failBatch(true)
                throw error
              }
            } else if (name === '重置密码')
              await call(account + 'resetPasswordById', 'secure', { userId: row.id })
            else {
              const enable = name === '启用' ? '1' : '0'
              if (isUser)
                await call(account + 'enableAccount', 'secure', { userId: row.id, enabled: enable })
              else await call(sys + 'tenant/enableTenant', 'params', { tenantId: row.id, enable })
            }
            done()
          })
        }
      >
        {row.ids ? (
          <>
            <strong>确认删除选中的 {row.ids.length} 条记录？</strong>
            <p className="batch-names">
              {row.names.join('、')}
              {row.ids.length > row.names.length ? ' 等' : ''}
            </p>
            {busy ? (
              <span role="status">正在提交批量删除请求…</span>
            ) : batchError ? (
              <span role="alert" className="pref-error">
                未确认整批处理结果，已保留选择。请先刷新列表核对，再决定是否重试
              </span>
            ) : (
              <span>删除后无法恢复</span>
            )}
          </>
        ) : (
          <>
            是否{name} {record || title(row)}？{r.detail && <p>有关联明细的记录无法删除，请先核对明细。</p>}
          </>
        )}
      </Panel>
    )
  }
  if (r.path.startsWith('generator/'))
    return (
      <Suspense fallback={<State loading />}>
        <Generator {...p} />
      </Suspense>
    )
  return <Edit {...p} />
}
const defaultPageSize = 10
export function Crud({
  resource: r,
  preset = {},
  heading,
}: {
  resource: Resource
  preset?: Row
  heading?: string
}) {
  const { edition, Grid, Button, Pager, ListPage, Toggle, Actions: Menu, Tag, Alert } = useUI(),
    user = useSession((s) => s.user),
    task = useTask()
  const viewKey = r.path + ':' + JSON.stringify(preset) + ':'
  const identity = workbenchKey(edition, user)
  const scope = identity && JSON.stringify([identity, r.path, r.list, preset])
  const prefKey = scope && 'opsli-table-pref:' + scope
  const filterKey = scope && 'opsli-filters:' + scope
  const [pref, setPref] = useState(() =>
    readTablePref(prefKey, 'opsli-table-pref:' + edition + ':' + r.path),
  )
  const [plans, setPlans] = useState(() => readFilters(filterKey))
  const [converting, convert] = useState<'ai' | 'manual'>()
  const [startField, focusFilter] = useState('')
  const [editingPlan, choosePlan] = useState<(typeof plans)[number]>()
  function combine(key = '', plan?: (typeof plans)[number]) {
    choosePlan(plan)
    focusFilter(key)
    convert('manual')
  }
  const [undo, setUndo] = useState<{ scope: string; values: Row; page: number }>()
  function savePlans(next: typeof plans) {
    setPlans(next)
    if (!persist(filterKey, next)) notify('浏览器存储不可用，筛选方案仅本次有效', true)
  }
  const [managing, manage] = useState(false)
  const [statistics, showStatistics] = useState<false | 'assistant' | 'statistics'>(false)
  const sessionEpoch = useSession((s) => s.epoch)
  const statisticsScope = JSON.stringify([scope, sessionEpoch, user?.switchTenantUserId, user?.perms])
  const [progress, showProgress] = useState('')
  function configure(next: typeof pref) {
    setPref(next)
    if (!persist(prefKey, next)) notify('浏览器存储不可用，表格设置仅本次有效', true)
  }
  const { density } = pref
  const [draft, change] = useViewState<Row>(viewKey + 'draft', {}),
    [filter, search] = useViewState<Row>(viewKey + 'filter', {}),
    [page, turn] = useViewState(viewKey + 'page', 1),
    [size, limit] = useViewState(viewKey + 'size', defaultPageSize),
    [selected, select] = useState<string[]>([]),
    [picked, pick] = useState<Row[]>(),
    [action, show] = useState<Action>()
  const wide = useWide(),
    active = useActive()
  const [order, sort] = useViewState<Record<string, string>>(viewKey + 'order', {}),
    [more, expand] = useViewState(viewKey + 'more', false)
  const k = r.path,
    isUser = k === users.path,
    isTable = k === 'generator/table',
    isTemplate = k === 'generator/template',
    isDict = k === detail.path
  const can = (op: string) =>
    (!r.ownerField || allowed(user, r.permission + '_select')) &&
    !(
      (k === 'system/options' || isTemplate) &&
      op === 'delete' &&
      !allowed(user, r.permission + '_update')
    ) &&
    allowed(user, isDict ? 'system_dict_setDict' : r.permission + '_' + op)
  const act = (name: string, row: Row = {}) => show({ name, row })
  const params = listParams(
    r,
    {
      ...filter,
      ...order,
      ...(preset.orgIdGroup ? { orgIdGroup: preset.orgIdGroup } : {}),
      ...(preset.typeId ? { typeId_EQ: preset.typeId } : {}),
      ...(preset.tenantId ? { tenantId_EQ: preset.tenantId } : {}),
    },
    page,
    size,
  )
  const data = useQuery({
    queryKey: ['list', k, params, r.list || 'findPage'],
    enabled: active,
    // 明细抽屉重新打开时重新校验可见范围，避免沿用上次的明细快照。
    ...(r.ownerField ? { staleTime: 0, gcTime: 0 } : { placeholderData: keepPreviousData }),
    queryFn: () => call<Page<Row> | Row[]>(api + k + '/' + (r.list || 'findPage'), 'get', params),
  })
  // Disabled queries still expose cached data from other tabs.
  const showOrganizations = isUser && !r.list && !preset.orgIdGroup && allowed(user, 'system_org_select')
  const orgs = useQuery({
    queryKey: ['orgs'],
    enabled: active && showOrganizations,
    queryFn: () => call(sys + 'org/findTreeByDef'),
  })
  const roots = useMemo(
    () => list(data.data).map((row, i): Row => ({ ...row, id: String(row.id ?? i) })),
    [data.data],
  )
  const [expanded, openBranches] = useViewState<Record<string, string[]>>(viewKey + 'branches', {})
  const ids = Object.keys(expanded)
  const branches = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['list', k, { parentId: id }, r.list],
      enabled: active,
      queryFn: () => call<Row[]>(api + k + '/' + r.list, 'get', { parentId: id }),
    })),
  })
  const branchById = new Map(ids.map((id, i) => [id, branches[i]]))
  const ancestors = new Map<string, string[]>()
  function unfold(nodes: Row[], trail: string[] = []): Row[] {
    const out: Row[] = []
    for (const node of nodes) {
      const id = String(node.id)
      if (ancestors.has(id)) continue
      ancestors.set(id, trail)
      out.push(node)
      const sub = branchById.get(id)
      if (sub?.data)
        out.push(
          ...unfold(
            list(sub.data).map((child) => ({ ...child, id: String(child.id) })),
            [...trail, id],
          ),
        )
    }
    return out
  }
  const rows = r.tree ? unfold(roots) : roots
  const total = Array.isArray(data.data) ? rows.length : Number(data.data?.total || 0)
  useEffect(() => {
    if (!active || r.tree || !data.isSuccess || data.isFetching || data.isPlaceholderData) return
    const end = Math.max(1, Math.ceil(total / size))
    if (page > end) {
      turn(end)
      select([])
    } else
      select((prev) =>
        prev.length && prev.some((id) => !roots.some((row) => row.id === id))
          ? prev.filter((id) => roots.some((row) => row.id === id))
          : prev,
      )
  }, [
    active,
    r.tree,
    data.isSuccess,
    data.isPlaceholderData,
    data.isFetching,
    page,
    total,
    size,
    roots,
    turn,
  ])
  const [searchError, warn] = useState('')
  const [local, find] = useViewState(viewKey + 'local', '')
  const treeRows =
    r.tree && local.trim()
      ? rows.filter((n) =>
          [n.menuName, n.orgName, n.orgCode, n.areaCode, n.areaName, n.permissions, n.url].some((v) =>
            String(v ?? '')
              .toLowerCase()
              .includes(local.trim().toLowerCase()),
          ),
        )
      : rows
  const filtered =
    Object.values(filter).some((v) => v != null && v !== '' && v !== 'org_all') || !!local.trim()
  function resetFilters() {
    sort({})
    change({})
    apply({})
    warn('')
    find('')
    expand(false)
  }
  function toggleBranch(id: string) {
    const query = branchById.get(id)
    if (query?.isError) {
      void query.refetch()
      return
    }
    openBranches((old) =>
      old[id]
        ? Object.fromEntries(Object.entries(old).filter(([key, path]) => key !== id && !path.includes(id)))
        : { ...old, [id]: ancestors.get(id) || [] },
    )
  }
  const reload = () => {
    if (data.isFetching) return
    void data.refetch()
    for (const child of branches) if (!child.isFetching) void child.refetch()
  }
  const pending = useDelay(data.isFetching)
  const paged = !r.tree
  const toggleEnabled = (isUser || k === 'system/tenant') && can('enable')
  const hasTree = showOrganizations && orgs.data && wide
  function apply(values: Row, targetPage = 1) {
    setUndo(undefined)
    turn(targetPage)
    select([])
    search(values)
  }
  const exportData = () =>
    task.run(async () => {
      try {
        await excel(k, filter, false, showProgress)
        notify('已将 Excel 文件交给浏览器下载')
        void refreshInbox()
      } finally {
        showProgress('')
      }
    })
  // 进入跨页模式后清空普通勾选，批量删除始终只读当前页的 selected。
  const batchInspect = isTable && can('select')
  const batchSync = batchInspect && can('sync')
  const batchCreate = batchInspect && can('create')
  const picking = batchInspect && picked !== undefined
  const tray = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = tray.current
    if (!picking || !el) return
    const rect = el.getBoundingClientRect()
    if (rect.top < 96 || rect.bottom > window.innerHeight) el.scrollIntoView({ block: 'start' })
  }, [picking])
  useEffect(() => {
    pick(undefined)
  }, [scope, batchInspect])
  function selectTables(keys: string[]) {
    if (data.isPlaceholderData) return
    const result = selectBatchPage(picked ?? [], rows, keys)
    if (result.error) return notify(result.error)
    select([])
    pick(result.tables)
  }
  const inspectTables = () => reviewTables('批量检测')
  const syncTables = () => reviewTables('批量同步')
  const reviewTables = (action: string) => {
    const tables = picked ?? rows.filter((row) => selected.includes(row.id))
    if (tables.length < 2 || tables.length > 10) return notify('请选择 2 至 10 张表')
    act(action, { tables })
  }
  const batchGenerate = () => {
    const tables = rows.filter((row) => selected.includes(row.id))
    if (tables.length !== selected.length || tables.length < 2 || tables.length > 10)
      return notify('请在当前页选择 2 至 10 张表')
    if (tables.some((table) => table.tableType !== tables[0].tableType))
      return notify('请选择相同表类型，按类型分批生成')
    act('批量生成', { tables })
  }
  const deleteSelected = () =>
    act('批量删除', {
      ids: selected,
      names: rows
        .filter((row) => selected.includes(row.id))
        .slice(0, 3)
        .map(title),
    })
  const add = (row?: Row) =>
    act('新增', { ...preset, ...(r.tree ? { parentId: row?.id || r.tree, parentCode: row?.orgCode } : {}) })
  const navigate = useNavigate()
  const manageModels = isTable && canManageAi(user)
  const createButton = (
    <Button primary onClick={() => add()}>
      <Plus size={16} />
      新增
    </Button>
  )
  function commands(row: Row) {
    const items: MenuAction[] = []
    function link(label: string, op?: string, run = () => act(label, row)) {
      if (!op || can(op)) items.push({ label, run, danger: ['删除', '重置密码'].includes(label) })
    }
    if (r.readonly) link('详情')
    else {
      if (r.detail) link('关联明细', 'select')
      if (r.ownerField) link('详情', 'select')
      link('编辑', 'update')
      if (r.tree && row.type !== '2') link('新增下级', 'insert', () => add(row))
      if (isUser) {
        if (!r.list) {
          link('角色', 'setRole')
          link('分配组织', 'setOrg')
        }
        link('修改密码', 'updatePassword')
        link('重置密码', 'resetPassword')
      }
      if (k === 'system/org' && allowed(user, 'system_user_select')) link('组织成员')
      if (k === 'system/role') link('菜单授权', 'setMenuPerms')
      if (k === 'system/dict') link('明细', 'setDict')
      if (k === 'system/tenant' && allowed(user, 'system_set_tenant_admin')) link('租户用户')
      if (isTable) {
        if (can('create') || can('sync') || (can('createMenu') && allowed(user, 'system_menu_select')))
          link('模块接入', 'select')
        link('生成代码', 'create')
        link('生成历史', 'create')
        if (allowed(user, 'system_menu_select')) link('生成菜单', 'createMenu')
        link('结构检测', 'select')
        link('检测历史', 'select')
        link('同步', 'sync')
      }
      if (isTemplate) link('复制', 'copy')
      link('删除', 'delete')
    }
    return items
  }
  const [grid, gridWidth] = useGridFrame(data.isFetching)
  const gridEl = useRef<HTMLDivElement | null>(null)

  const fields = columns(r)
  const sample = commands({})
  const compact = !wide && sample.length > 1
  const width = compact
    ? 58
    : Math.max(
        84,
        (sample.length > 2 ? [sample[0].label, '更多'] : sample.map((x) => x.label)).reduce(
          (acc, v) => acc + v.length * 15 + 18,
          28,
        ),
      )
  const pinned = r.tree ? fields[0]?.key : undefined
  const { ordered, hidden } = arrange(fields, pref, pinned)
  const shown = ordered.filter((f) => !hidden.includes(f.key))
  if (!wide && !pref.order && !r.tree) shown.sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100))
  const cols = shown.map((f: Field) => ({
    fixed: false,
    key: f.key,
    width:
      r.tree && f === shown[0]
        ? wide
          ? 242
          : 180
        : !wide && f.key === 'enable'
          ? 72
          : !wide && ['username', 'realName', 'roleName', 'type', 'no'].includes(f.key)
            ? 108
            : columnWidth(f),
    title:
      paged &&
      !r.ownerField &&
      r.fields.some((c) => c.key === f.key) &&
      !['textarea', 'password'].includes(f.kind || '') ? (
        <Sort
          label={f.label}
          dir={order[f.key + '_ORDER']}
          change={() => {
            const key = f.key + '_ORDER'
            sort(order[key] === 'DESC' ? {} : { [key]: order[key] ? 'DESC' : 'ASC' })
            turn(1)
            select([])
          }}
        />
      ) : (
        f.label
      ),
    render: (row: Row) =>
      f.key === 'enable' && toggleEnabled ? (
        <Toggle
          checked={String(row.enable) === '1'}
          label={(String(row.enable) === '1' ? '停用' : '启用') + title(row)}
          change={() => act(String(row.enable) === '1' ? '停用' : '启用', row)}
        />
      ) : r.tree && f.key === shown[0]?.key ? (
        row.type === '2' ? (
          <div
            className="branch branch-leaf"
            style={{ paddingLeft: Math.min(5, ancestors.get(row.id)?.length || 0) * 20 }}
          >
            <span className="tree-leaf-dot" aria-hidden="true" />
            <span className="tree-leaf-text" title={String(row[f.key])}>
              {highlightParts(String(row[f.key]), local).map((seg, i) =>
                seg.hit ? (
                  <mark className="tree-hit" key={i}>
                    {seg.text}
                  </mark>
                ) : (
                  seg.text
                ),
              )}
            </span>
          </div>
        ) : (
          <div
            className="branch"
            style={{ paddingLeft: Math.min(5, ancestors.get(row.id)?.length || 0) * 20 }}
          >
            <button
              aria-expanded={!!expanded[row.id]}
              aria-label={'展开或收起' + row[f.key]}
              onClick={() => toggleBranch(row.id)}
            >
              {branchById.get(row.id)?.isFetching ? (
                '…'
              ) : branchById.get(row.id)?.isError ? (
                '重试'
              ) : expanded[row.id] && !list(branchById.get(row.id)?.data).length ? (
                '−'
              ) : (
                <ChevronRight size={16} />
              )}
            </button>
            <button
              type="button"
              className="tree-node-label"
              title={String(row[f.key])}
              onClick={() => toggleBranch(row.id)}
            >
              <span>
                {highlightParts(String(row[f.key]), local).map((seg, i) =>
                  seg.hit ? (
                    <mark className="tree-hit" key={i}>
                      {seg.text}
                    </mark>
                  ) : (
                    seg.text
                  ),
                )}
              </span>
            </button>
          </div>
        )
      ) : isUser && f.key === 'realName' && row[f.key] ? (
        <span className="user-cell">
          <span
            className={'user-chip t' + (String(row[f.key]).charCodeAt(0) % 4)}
            data-initial={String(row[f.key]).slice(0, 1).toUpperCase()}
            aria-hidden="true"
          />
          <Value field={f} value={row[f.key]} />
        </span>
      ) : isUser && f.key === 'roleNames' && row[f.key] ? (
        Tag ? (
          <Tag tone="brand">
            <Value field={f} value={row[f.key]} />
          </Tag>
        ) : (
          <span className="role-pill">
            <Value field={f} value={row[f.key]} />
          </span>
        )
      ) : (
        <Value field={f} value={row[f.key]} />
      ),
  }))
  const batchDelete = !picking && !r.tree && !r.single && !r.readonly && can('delete')
  const bulk = batchDelete || batchInspect
  if (wide) {
    let available = gridWidth - (bulk ? 44 : 0) - (sample.length ? width : 0) - 160
    for (const col of cols) {
      const field = shown.find((f) => f.key === col.key)!
      const size = pref.widths?.[col.key] ?? col.width
      col.width = size
      if (pref.frozen?.includes(col.key)) {
        available -= size
        col.fixed = available >= 0
      }
      col.title = (
        <div className="adjustable-heading">
          <span>{col.title}</span>
          <ResizeHandle
            label={field.label}
            width={size}
            commit={(next) => {
              const widths = { ...pref.widths }
              if (next == null) delete widths[col.key]
              else widths[col.key] = next
              configure({ ...pref, widths })
            }}
          />
        </div>
      )
    }
  }
  // Align the last fully visible field with the fixed actions on phones.
  if (!wide && gridWidth && gridWidth < 520 && cols.length) {
    const space = gridWidth - (bulk ? 44 : 0) - (sample.length ? width : 0) - 2
    const minimum = shown.map((f, i) => {
      if (i === 0 && r.tree) return 124
      if (isDict && f.key === 'dictValue') return 68
      if (f.key === 'enable') return 72
      if (/time$|date$/i.test(f.key)) return 182
      return Math.max(96, f.label.length * 15 + 48)
    })
    const [first, second] = cols
    if (second && minimum[0] + minimum[1] <= space) {
      const usable = space
      const firstShare = isDict && first.key === 'dictName' ? 0.65 : 0.48
      first.width = Math.max(
        minimum[0],
        Math.min(first.width, usable - minimum[1], Math.round(usable * firstShare)),
      )
      second.width = usable - first.width
    } else {
      first.width = Math.max(minimum[0], space)
    }
  }
  if (sample.length)
    cols.push({
      key: 'actions',
      fixed: false,
      title: '操作',
      width,
      render: (row: Row) => <Actions items={commands(row)} compact={compact} />,
    })
  const { keys, dimensions, ai } = tableCapabilities(r, can('select'))
  const smart = dimensions.length > 0
  const fs = filters(r.fields, keys)
  if (k === 'system/tenant') fs.unshift({ key: 'id_EQ', label: '租户编号', required: false })
  if (isUser || k === 'system/tenant')
    fs.splice(2, 0, {
      key: 'enable_EQ',
      label: '状态',
      choices: [
        { label: '启用', value: '1' },
        { label: '停用', value: '0' },
      ],
      required: false,
    })
  const planFields = useFilterChoices(
    r.tree ? [{ key: 'keyword', label: '节点' }] : fs,
    managing && smart,
  )
  if (showOrganizations && orgs.data) {
    const nodes = flatten(list(orgs.data))
    const organization: Field = {
      key: 'orgIdGroup',
      label: '所属组织',
      choices: [
        { label: '全部组织', value: 'org_all' },
        { label: '未分配组织', value: 'org_null' },
        ...nodes.map((n) => ({ label: '　'.repeat(n.depth) + n.orgName, value: orgGroup(n) })),
      ],
      required: false,
    }
    planFields.unshift(organization)
    if (!wide) fs.unshift(organization)
  }
  function applyPlan(values: Row, targetPage = 1) {
    warn('')
    if (r.tree) {
      find(String(values.keyword))
      return
    }
    change(values)
    expand(fs.slice(wide ? 3 : 2).some((f) => Object.hasOwn(values, f.key)))
    apply(values, targetPage)
  }
  const smartImport =
    r.excel && r.smartImport && !r.list && !r.ownerField && !preset.orgIdGroup && can('import')
  useEffect(() => {
    if (!ai && statistics === 'assistant') showStatistics(false)
    if (!active || !smart) {
      showStatistics(false)
      convert(undefined)
      choosePlan(undefined)
      setUndo(undefined)
    }
  }, [active, smart, ai, statistics])
  const filterButton = (
    <button className="query-more pref-trigger" type="button" onClick={() => manage(true)}>
      <Bookmark size={14} />
      常用筛选{plans.length ? ' (' + plans.length + ')' : ''}
    </button>
  )
  const dismiss = useRef<null | (() => void)>(null)
  const done = () => {
    if (dismiss.current) dismiss.current()
    else show(undefined)
    if (action?.name === '批量生成' || action?.name === '生成方案') pick(undefined)
    if (action?.name === '批量删除') {
      notify('批量删除请求已处理，共提交 ' + action.row.ids.length + ' 条，请核对刷新后的列表')
      void refreshInbox()
    } else notify('操作成功')
    select([])
    if (action?.name === '生成代码' || action?.name === '生成菜单') return
    cache.invalidateQueries({ queryKey: ['list', k] })
    if (k === 'system/dict' || isDict) cache.invalidateQueries({ queryKey: ['dict'] })
    if (r.tree) cache.invalidateQueries({ queryKey: ['tree', k] })
    if (k === 'system/org') cache.invalidateQueries({ queryKey: ['orgs'] })
    if (k === 'system/tenant') cache.invalidateQueries({ queryKey: ['tenants'] })
  }
  return (
    <>
      <div className={'resource' + (hasTree ? ' with-org' : '')} data-density={density}>
        {hasTree && (
          <OrgTree
            nodes={list(orgs.data)}
            value={filter.orgIdGroup || 'org_all'}
            pick={(orgIdGroup) => {
              const v = { ...draft, orgIdGroup }
              change(v)
              apply(v)
            }}
          />
        )}
        <ListPage
          title={heading ?? r.title}
          advanced={false}
          create={
            !r.readonly && !preset.orgIdGroup &&
            (isTable && can('select') && (can('insert') || manageModels) ? (
              <div className="create-actions">
                {manageModels && <Button onClick={() => navigate(aiPath)}>AI 管理</Button>}
                {can('insert') && <Button onClick={() => act('AI 业务设计')}>AI 业务设计</Button>}
                {can('insert') && createButton}
              </div>
            ) : can('insert') && createButton)
          }
          query={
            !!fs.length && (
              <form
                className="query"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (reversedRange(fs, draft)) {
                    warn('开始时间不能晚于结束时间')
                    expand(true)
                    return
                  }
                  warn('')
                  apply(draft)
                  if (page === 1 && !data.isFetching && JSON.stringify(filter) === JSON.stringify(draft))
                    void data.refetch()
                }}
              >
                {searchError &&
                  (Alert ? (
                    <div className="range-error">
                      <Alert type="error" text={searchError} />
                    </div>
                  ) : (
                    <p className="danger-text range-error" role="alert">
                      {searchError}
                    </p>
                  ))}
                <Fields
                  editGroup={(key) => combine(key)}
                  fields={fs.slice(0, wide ? 3 : 2)}
                  row={draft}
                  set={change}
                />
                {fs.length > (wide ? 3 : 2) && (
                  <div className="extra-query" data-open={more}>
                    <div aria-hidden={!more}>
                      <Fields
                        editGroup={(key) => combine(key)}
                        fields={fs.slice(wide ? 3 : 2)}
                        row={draft}
                        set={change}
                      />
                    </div>
                  </div>
                )}
                <div className="flex">
                  <Button primary submit>
                    <Search size={14} />
                    查询
                  </Button>
                  <Button onClick={resetFilters}>重置</Button>
                  {ai && (
                    <button
                      className="query-more pref-trigger"
                      type="button"
                      onClick={() => showStatistics('assistant')}
                    >
                      <Sparkles size={14} />
                      AI 助手
                    </button>
                  )}
                  {smart && (
                    <button className="query-more pref-trigger" type="button" onClick={() => combine()}>
                      组合筛选
                    </button>
                  )}
                  {smart && (
                    <button
                      className="query-more pref-trigger"
                      type="button"
                      onClick={() => showStatistics('statistics')}
                    >
                      <ChartColumn size={14} />
                      智能统计
                    </button>
                  )}
                  {filterButton}
                  {fs.length > (wide ? 3 : 2) && (
                    <button
                      type="button"
                      aria-expanded={more}
                      className="query-more"
                      onClick={() => expand(!more)}
                    >
                      {more ? '收起条件' : '高级查询'}
                    </button>
                  )}
                </div>
              </form>
            )
          }
          count={r.tree ? treeRows.length : total}
          toolbar={
            <div className="flex">
              {r.tree && (
                <>
                  <label className="tree-search local-filter">
                    <Search size={15} />
                    <input
                      type="search"
                      placeholder="搜索已加载节点"
                      value={local}
                      onChange={(e) => find(e.target.value)}
                    />
                  </label>
                  {filterButton}
                  {Object.keys(expanded).length > 0 && (
                    <button
                      type="button"
                      className="selection-reset"
                      onClick={() => openBranches({})}
                    >
                      收起全部
                    </button>
                  )}
                </>
              )}
              {!!selected.length && (
                <button className="selection-reset" onClick={() => select([])}>
                  取消选择 ({selected.length})
                </button>
              )}
              {!wide && (
                <Menu
                  label="列表操作"
                  items={[
                    { label: '刷新表格', run: reload },
                    ...(isTable && can('import')
                      ? [{ label: '导入数据库表', run: () => act('导入表') }]
                      : []),
                    ...(smartImport ? [{ label: '智能导入', run: () => act('智能导入') }] : []),
                    ...(r.excel && !r.list && !preset.orgIdGroup && can('import')
                      ? [{ label: '导入', run: () => act('导入') }]
                      : []),
                    ...(r.excel &&
                    !r.list &&
                    !preset.orgIdGroup &&
                    (can('export') || (k === 'system/op-logs' && can('select')))
                      ? [{ label: '导出', disabled: task.busy, run: exportData }]
                      : []),
                    ...(batchCreate && !picking ? [{ label: '生成方案', run: () => act('生成方案') }] : []),
                    ...(batchInspect && !picking
                      ? [
                          {
                            label: '跨页选表',
                            disabled: data.isPlaceholderData,
                            run: () => selectTables(selected),
                          },
                          { label: '批量检测', disabled: selected.length < 2, run: inspectTables },
                          ...(batchSync
                            ? [{ label: '批量同步', disabled: selected.length < 2, run: syncTables }]
                            : []),
                          ...(batchCreate
                            ? [{ label: '批量生成', disabled: selected.length < 2, run: batchGenerate }]
                            : []),
                        ]
                      : []),
                    ...(batchDelete
                      ? [
                          {
                            label: '批量删除',
                            disabled: !selected.length,
                            danger: true,
                            run: deleteSelected,
                          },
                        ]
                      : []),
                  ]}
                >
                  <button className="query-more">
                    列表操作 <ChevronRight size={14} />
                  </button>
                </Menu>
              )}
              <TableTools
                fields={fields}
                pinned={pinned}
                layout={{ hidden, order: pref.order, frozen: pref.frozen, widths: pref.widths }}
                save={(layout) => configure({ ...layout, density })}
                density={density}
                setDensity={(density) => configure({ ...pref, density })}
                reload={reload}
                loading={data.isFetching}
              />
              {wide && (
                <>
                  {batchInspect && !picking && (
                    <>
                      <Button link disabled={data.isPlaceholderData} onClick={() => selectTables(selected)}>
                        跨页选表
                      </Button>
                      {batchCreate && (
                        <Button link onClick={() => act('生成方案')}>
                          生成方案
                        </Button>
                      )}
                      <Button disabled={selected.length < 2} onClick={inspectTables}>
                        批量检测
                      </Button>
                      {batchSync && (
                        <Button disabled={selected.length < 2} onClick={syncTables}>
                          批量同步
                        </Button>
                      )}
                      {batchCreate && (
                        <Button disabled={selected.length < 2} onClick={batchGenerate}>
                          批量生成
                        </Button>
                      )}
                    </>
                  )}
                  {isTable && can('import') && <Button onClick={() => act('导入表')}>导入数据库表</Button>}
                  {smartImport && (
                    <Button onClick={() => act('智能导入')}>
                      <Sparkles size={14} />
                      智能导入
                    </Button>
                  )}
                  {r.excel && !r.list && !preset.orgIdGroup && can('import') && (
                    <Button onClick={() => act('导入')}>
                      <Upload size={14} />
                      导入
                    </Button>
                  )}
                  {r.excel &&
                    !r.list &&
                    !preset.orgIdGroup &&
                    (can('export') || (k === 'system/op-logs' && can('select'))) && (
                      <Button busy={task.busy} onClick={exportData}>
                        <ArrowDownToLine size={14} />
                        导出
                      </Button>
                    )}
                  {batchDelete && (
                    <Button danger disabled={!selected.length} onClick={deleteSelected}>
                      <Trash2 size={14} />
                      批量删除{selected.length ? ' (' + selected.length + ')' : ''}
                    </Button>
                  )}
                </>
              )}
            </div>
          }
        >
          {picking && (
            <section ref={tray} className="batch-selection" aria-label="跨页选表">
              <div className="flex">
                <strong aria-live="polite">已选 {picked.length} / 10 张表</strong>
                <span>翻页和查询保留选择，不用于批量删除</span>
                <Button disabled={picked.length < 2} onClick={inspectTables}>
                  批量检测
                </Button>
                {batchSync && (
                  <Button disabled={picked.length < 2} onClick={syncTables}>
                    批量同步
                  </Button>
                )}
                {batchCreate && (
                  <Button
                    primary
                    disabled={picked.length < 2}
                    onClick={() => act('批量生成', { tables: picked })}
                  >
                    批量生成
                  </Button>
                )}
                <Button disabled={!picked.length} onClick={() => pick([])}>
                  清空
                </Button>
                <Button link onClick={() => pick(undefined)}>
                  退出选表
                </Button>
              </div>
              {!!picked.length && (
                <div className="batch-tables">
                  {picked.map((t, index) => (
                    <button
                      key={t.id}
                      type="button"
                      title={'移除 ' + t.tableName}
                      aria-label={'移除 ' + t.tableName}
                      onClick={() => pick(picked.filter((item) => item.id !== t.id))}
                    >
                      <span>
                        {index + 1}. {t.tableName}
                      </span>
                      <X size={14} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
          {progress && (
            <div className="export-progress" role="status">
              <span className="spin" />
              {progress}
            </div>
          )}
          {data.isError ? (
            <State error={data.error} retry={() => data.refetch()} />
          ) : (
            <div
              className="grid-frame"
              aria-busy={data.isFetching}
              ref={(el) => {
                grid(el)
                gridEl.current = el
              }}
            >
              {data.isPending ? (
                <div
                  className={pending ? 'skeleton' : 'pending-table'}
                  role="status"
                  aria-label="正在加载"
                />
              ) : (
                <Grid
                  rows={treeRows}
                  loading={pending}
                  cols={cols}
                  selected={
                    picking
                      ? picked.filter((t) => rows.some((r) => r.id === t.id)).map((t) => t.id)
                      : selected
                  }
                  select={picking ? selectTables : bulk ? select : undefined}
                />
              )}
            </div>
          )}
          {data.isSuccess && !data.isFetching && !treeRows.length && filtered && (
            <div className="reset-empty">
              <Button link onClick={resetFilters}>
                清空筛选并查看全部
              </Button>
            </div>
          )}
          {!r.tree && (!isDict || total > defaultPageSize || size !== defaultPageSize || page !== 1) && (
            <footer>
              <Pager
                page={page}
                size={size}
                total={total}
                change={(p, s) => {
                  select([])
                  turn(p)
                  limit(s)
                  const anchor = tray.current ?? gridEl.current
                  if (p !== page && anchor && anchor.getBoundingClientRect().top < 96) {
                    anchor.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                }}
              />
            </footer>
          )}
        </ListPage>
      </div>
      {active && statistics && smart && (statistics !== 'assistant' || ai) && (
        <ListStatistics
          key={JSON.stringify([statisticsScope, statistics, filter])}
          scope={statisticsScope}
          path={k}
          params={params}
          dimensions={dimensions}
          assistant={statistics === 'assistant'}
          title={r.title}
          editFilters={() => {
            showStatistics(false)
            convert('ai')
          }}
          applyFilters={(extra) => {
            setUndo({ scope, values: filter, page })
            applyPlan({ ...filter, ...extra })
            showStatistics(false)
          }}
          conditions={fs.filter((f) => filter[f.key] != null && filter[f.key] !== '')}
          shown={shown}
          close={() => showStatistics(false)}
        />
      )}
      {active && converting && (converting === 'manual' ? smart : ai) && (
        <AiFilter
          key={scope}
          keys={keys}
          resource={r}
          manual={converting === 'manual' ? (editingPlan?.values ?? draft) : undefined}
          editingName={converting === 'manual' ? editingPlan?.name : undefined}
          startField={converting === 'manual' ? startField : ''}
          applied={filter}
          undo={
            undo && undo.scope === scope
              ? () => {
                  applyPlan(undo.values, undo.page)
                  convert(undefined)
                }
              : undefined
          }
          items={plans}
          close={() => {
            choosePlan(undefined)
            convert(undefined)
          }}
          apply={(values, name) => {
            if (name) {
              const updating = converting === 'manual' && editingPlan?.name === name
              savePlans(
                updating
                  ? plans.map((item) => (item.name === name ? { name, values } : item))
                  : [{ name, values }, ...plans],
              )
            }
            applyPlan(values)
            setUndo({ scope, values: filter, page })
          }}
        />
      )}
      {managing && (
        <FilterEditor
          fields={planFields}
          draft={r.tree ? { keyword: local } : draft}
          items={plans}
          close={() => manage(false)}
          update={savePlans}
          adjust={
            smart
              ? (plan) => {
                  manage(false)
                  combine('', plan)
                }
              : undefined
          }
          apply={applyPlan}
        />
      )}
      {action && (
        <Dismiss.Provider value={dismiss}>
          <Dialog resource={r} {...action} done={done} close={() => show(undefined)} />
        </Dismiss.Provider>
      )}
    </>
  )
}

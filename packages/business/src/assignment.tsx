import { menuSelection } from './resources'
import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { account, call, sys } from '@opsli/api'
import { flatten, list, parseFields, validate, validateAll, type Field, type Row } from '@opsli/shared'
import { useUI, Fields, focusInvalid, useTask, State } from './ui'
import type { EditorProps } from './crud'
export function Assignment({ name, row, done, close }: EditorProps) {
  const [term, search] = useState(''),
    [collapsed, collapse] = useState<string[]>(),
    [page, turn] = useState(1)
  const { Panel, Button } = useUI(),
    { run, busy } = useTask()
  const role = name === '角色',
    org = name === '分配组织',
    password = name === '修改密码',
    uid = { userId: row.id },
    rid = { roleId: row.id }
  const [next, set] = useState<string[]>(),
    [primary, choose] = useState<string>(),
    [form, edit] = useState<Row>({}),
    [errors, mark] = useState<Record<string, string>>({}),
    pwBox = useRef<HTMLDivElement>(null)
  const q = useQuery({
    queryKey: ['assign', name, row.id],
    enabled: !password,
    gcTime: 0,
    staleTime: 0,
    queryFn: async () => {
      const [nodes, current] = await Promise.all(
        role
          ? [
              call(sys + 'role/findPage', 'get', { pageNo: 1, pageSize: 500 }),
              call(account + 'roles/getRoles', 'get', uid),
            ]
          : org
            ? [call(sys + 'org/findTreeByDef'), call(account + 'getOrgByUserId', 'get', uid)]
            : [
                call(sys + 'menu/getMenuAndPermsTree', 'get', { label: row.label || '1' }),
                call(sys + 'role/perms/getPerms', 'get', rid),
              ],
      )
      const all = flatten(list(nodes))
      const ids: string[] = role
        ? current.roleIds || []
        : org
          ? list(current).map((i) => i.orgId)
          : current || []
      return {
        all,
        ids: ids.map(String),
        primary: role ? current.defRoleId : org ? list(current).find((i) => i.izDef === '1')?.orgId : null,
      }
    },
  })
  const def = primary ?? q.data?.primary,
    all = q.data?.all || []
  const raw = next ?? q.data?.ids ?? []
  const { ids: selected, partial } =
    role || org ? { ids: raw, partial: new Set<string>() } : menuSelection(all, raw)
  const original = q.data?.ids ?? []
  const initial = role || org ? original : menuSelection(all, original).ids
  const initialSet = new Set(initial)
  const changed =
    selected.length !== initialSet.size ||
    selected.some((id) => !initialSet.has(id)) ||
    def !== q.data?.primary
  const fields: Field[] = parseFields(
    'newPassword!:新密码:password verifyPassword!:确认密码:password',
  ).map((f) =>
    f.key === 'newPassword'
      ? { ...f, rule: 'password', hint: '至少6位，需包含大小写字母、数字和特殊字符' }
      : f,
  )
  const save = () => {
    if (password) {
      const e = validate(fields, form)
      if (e) {
        mark(validateAll(fields, form))
        focusInvalid(pwBox.current)
        return
      }
    }
    void run(async () => {
      if (password) {
        await call(account + 'updatePasswordById', 'secure', { ...uid, ...form })
      } else {
        if (!q.isSuccess) throw Error('请等待数据加载完成')
        if ((role || org) && !selected.includes(def)) throw Error('请在已选项中设置默认项')
        if (role)
          await call(account + 'roles/setRoles', 'post', { ...uid, roleIds: selected, defRoleId: def })
        else if (org) {
          const models = all
            .filter((i) => selected.includes(i.id))
            .map(({ id, orgCode, orgName, orgIds, parentId }) => ({
              id,
              orgCode,
              orgName,
              orgIds,
              parentId,
            }))
          await call(account + 'org/setOrg', 'post', {
            ...uid,
            defModel: models.find((i) => i.id === def),
            orgModelList: models,
          })
        } else await call(sys + 'role/perms/setPerms', 'post', { ...rid, permsIds: selected })
      }
      done()
    })
  }
  function toggle(n: Row, checked: boolean) {
    const ids = new Set(selected)
    for (const v of [n, ...(!role && !org ? flatten(list(n.children)) : [])]) {
      if (checked) ids.add(v.id)
      else ids.delete(v.id)
    }
    set([...ids])
    if ((role || org) && !ids.has(def) && ids.size === 1) choose([...ids][0])
  }
  const [onlySelected, showSelected] = useState(false)
  const visible = all.filter(
    (n) =>
      (!onlySelected || selected.includes(n.id)) &&
      String(n.roleName || n.orgName || n.menuName || n.name || '')
        .toLowerCase()
        .includes(term.trim().toLowerCase()),
  )
  const filtered = !!term.trim() || onlySelected
  const targets = visible.filter((n) => role || org || !n.children?.length).map((n) => n.id)
  function batch(add: boolean) {
    const ids = new Set(raw)
    for (const id of targets) {
      if (add) ids.add(id)
      else ids.delete(id)
    }
    set([...ids])
  }
  const parents = new Set<string>(all.filter((n) => n.children?.length).map((n) => n.id))
  const closed = collapsed ?? (all.length > 20 ? [...parents] : [])
  const hidden = new Set<string>()
  if (!filtered) {
    let skipDepth: number | undefined
    for (const n of all) {
      if (skipDepth !== undefined && n.depth > skipDepth) {
        hidden.add(n.id)
        continue
      }
      skipDepth = closed.includes(n.id) ? n.depth : undefined
    }
  }
  const pageSize = 8
  const pages = Math.max(1, Math.ceil(visible.length / pageSize))
  const current = Math.min(page, pages)
  const shown = role
    ? visible.slice((current - 1) * pageSize, current * pageSize)
    : visible.filter((n) => !hidden.has(n.id))
  return (
    <Panel
      drawer={password || role ? undefined : 'standard'}
      size={role ? 'normal' : 'small'}
      dirty={password ? Object.values(form).some(Boolean) : changed}
      title={(role ? '分配角色' : name) + ' · ' + (row.realName || row.roleName)}
      close={close}
      save={password || q.isSuccess ? save : undefined}
      busy={busy}
    >
      {password ? (
        <div ref={pwBox}>
          <Fields
            fields={fields}
            errors={errors}
            row={form}
            set={(v) => {
              mark(
                Object.fromEntries(
                  Object.entries(errors).filter(
                    ([key]) => form[key] === v[key] && !(key === 'verifyPassword' && form.newPassword !== v.newPassword),
                  ),
                ),
              )
              edit(v)
            }}
          />
        </div>
      ) : q.isSuccess ? (
        <div className="assignment">
          <div className="assign-tools flex">
            <input
              type="search"
              className="native"
              aria-label="搜索授权项"
              placeholder="搜索名称"
              value={term}
              onChange={(e) => {
                search(e.target.value)
                turn(1)
              }}
            />
            <span>
              已选 {selected.length} / {all.length}
            </span>
            <label>
              <input
                type="checkbox"
                checked={onlySelected}
                onChange={(e) => {
                  showSelected(e.target.checked)
                  turn(1)
                }}
              />{' '}
              仅看已选
            </label>
            <Button disabled={!targets.length} onClick={() => batch(true)}>
              {filtered ? '选中匹配项' : '全选'}
            </Button>
            <Button disabled={!targets.some((id) => selected.includes(id))} onClick={() => batch(false)}>
              {filtered ? '移除匹配项' : '清空'}
            </Button>
            {parents.size > 0 && !filtered && (
              <Button onClick={() => collapse(closed.length ? [] : [...parents])}>
                {closed.length ? '展开全部' : '收起全部'}
              </Button>
            )}
          </div>
          {(role || org) && (
            <p className="assignment-hint">勾选后，请指定一个默认{role ? '角色' : '组织'}</p>
          )}
          {!visible.length && <State />}
          {shown.map((n) => (
            <div className="option" key={n.id}>
              <div className="flex" style={{ paddingLeft: Math.min(n.depth * 20, 100) }}>
                {parents.has(n.id) && !filtered ? (
                  <button
                    aria-label={
                      (closed.includes(n.id) ? '展开' : '收起') + (n.orgName || n.menuName || n.name)
                    }
                    aria-expanded={!closed.includes(n.id)}
                    onClick={() =>
                      collapse(closed.includes(n.id) ? closed.filter((v) => v !== n.id) : [...closed, n.id])
                    }
                  >
                    {closed.includes(n.id) ? '▸' : '▾'}
                  </button>
                ) : (
                  <span style={{ width: 10 }} />
                )}
                <label>
                  <input
                    type="checkbox"
                    ref={(el) => {
                      if (el) el.indeterminate = partial.has(n.id)
                    }}
                    checked={!partial.has(n.id) && selected.includes(n.id)}
                    onChange={(e) => toggle(n, e.target.checked)}
                  />{' '}
                  {n.roleName || n.orgName || n.menuName || n.name}
                </label>
              </div>
              {(role || org) && (
                <label>
                  <input
                    type="radio"
                    name="default"
                    checked={def === n.id && selected.includes(n.id)}
                    disabled={!selected.includes(n.id)}
                    onChange={() => choose(n.id)}
                  />{' '}
                  默认
                </label>
              )}
            </div>
          ))}
          {role && pages > 1 && (
            <div className="drawer-actions role-pages">
              <Button disabled={current === 1} onClick={() => turn(current - 1)}>
                上一页
              </Button>
              <span>
                {current} / {pages}
              </span>
              <Button disabled={current === pages} onClick={() => turn(current + 1)}>
                下一页
              </Button>
            </div>
          )}
        </div>
      ) : (
        <State loading={q.isLoading} error={q.error} retry={() => q.refetch()} />
      )}
    </Panel>
  )
}

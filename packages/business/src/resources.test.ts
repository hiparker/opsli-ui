import { describe, it, expect } from 'vitest'
import { clean, choices, list, parseFields, filters, validate, validateAll } from '@opsli/shared'
import {
  watchIdentity,
  cache,
  allowed,
  platformSession,
  componentKey,
  devOnly,
  leaves,
  routes,
  safeRedirect,
  session,
  useSession,
  storageKey,
  errorMessage,
} from '@opsli/core'
import {
  orgGroup,
  menuSelection,
  users,
  resources,
  tableCapabilities,
  editFields,
  columns,
  normalizeMenuDraft,
  payload,
  listParams,
  lookup,
} from './resources'
import {
  applyFieldChange,
  resolveWizardControl,
  syncTableTypeColumns,
  defaultColumns,
  withTenantColumn,
} from './wizard-rules'
import { testUser, testMenus } from '../../testing/src'
describe('身份和菜单', () => {
  it('开发工具同时校验平台身份和具体权限', () => {
    const developer = { ...testUser, perms: ['dev_generator_model', 'generator_template_select'] }
    const menus = [{ path: '/generator', component: 'views/modules/generator/template/index' }]
    expect(allowed(developer, 'dev_generator_model')).toBe(true)
    expect(allowed(developer, 'dev_generator_insert')).toBe(false)
    expect(routes(menus, false, '', platformSession(developer))).toHaveLength(1)
    for (const actor of [
      { ...developer, tenantId: '9' },
      { ...developer, switchTenantId: '9' },
      { ...developer, switchTenantUserId: '99' },
    ]) {
      expect(allowed(actor, 'generator_template_select')).toBe(false)
      expect(allowed(actor, 'dev_generator_model')).toBe(false)
      expect(routes(menus, true, '', platformSession(actor))).toEqual([])
    }
  })
  it('启用租户字段不重复添加，旧表追加可空列', () => {
    const scoped = withTenantColumn(defaultColumns, true)
    const tenant = scoped.at(-1)!
    expect(tenant).toMatchObject({
      fieldName: 'tenant_id',
      fieldType: 'bigint',
      javaType: 'String',
      fieldLength: 19,
      izNotNull: '1',
      izShowList: '0',
      izShowForm: '0',
      izPk: '0',
    })
    expect(withTenantColumn(scoped, true)).toBe(scoped)
    expect(withTenantColumn(scoped, false)).toEqual(defaultColumns)
    expect(withTenantColumn(defaultColumns, true, true).at(-1)?.izNotNull).toBe('0')
  })
  it('只有显式权限生效', () => {
    expect(allowed(testUser, 'system_role_update')).toBe(true)
    expect(allowed(undefined, 'system_role_update')).toBe(false)
    expect(allowed(testUser, 'system_role_delete')).toBe(false)
  })
  it('切换身份清除旧缓存、菜单和个人信息', () => {
    useSession.setState({ user: testUser, menus: testMenus })
    cache.setQueryData(['private'], { secret: 1 })
    session('next')
    expect(cache.getQueryData(['private'])).toBeUndefined()
    expect(useSession.getState()).toMatchObject({ user: undefined, menus: [], token: 'next' })
    expect(localStorage.getItem(storageKey)).toBe('next')
    session('')
    expect(localStorage.getItem(storageKey)).toBeNull()
  })
  it('路径映射和开发环境过滤', () => {
    expect(componentKey('@/views/modules//test/index.vue')).toBe('modules/test/index')
    expect(componentKey('views/modules/a/index.tsx')).toBe('modules/a/index')
    expect(devOnly('views/mall/pay/index')).toBe(true)
    const tree = [
      {
        path: '/org',
        component: 'Layout',
        children: [
          { path: 'role', component: 'views/modules/system/roleManagement/index', meta: { title: '角色' } },
          { path: 'demo', component: 'views/vab/qrCode/index' },
        ],
      },
      { path: 'https://opsli.com' },
      { path: 'javascript:void(0)' },
      { path: '/empty', component: 'Layout' },
    ]
    expect(leaves(routes(tree, true))).toHaveLength(3)
    const prod = leaves(routes(tree, false))
    expect(prod.map((r) => r.path)).toEqual(['/org/role', 'https://opsli.com'])
    expect(resources[lookup(prod[0].key)].title).toBe('角色管理')
    expect(resources[lookup('modules/generator/table/index')].title).toBe('代码生成器')
  })
  it.each([true, false])('正式构建按授权保留 test 和 gentest，不自动添加菜单（平台身份 %s）', (platform) => {
    const children = [
      { path: 'test', component: 'views/modules/test/index' },
      { path: 'user', component: 'views/modules/gentest/user/index' },
      { path: 'carinfo', component: 'views/modules/gentest/carinfo/index' },
    ]
    const menu = { path: '/gentest', component: 'Layout', children }
    const tree = [
      menu,
      { path: '/deve/mall', component: 'views/mall/index' },
      { path: '/register', component: 'register' },
      { path: '/examples', component: 'views/vab/index' },
    ]
    const pages = leaves(routes(tree, false, '', platform))
    expect(pages.map((p) => p.path)).toEqual(['/gentest/test', '/gentest/user', '/gentest/carinfo'])
    expect(pages.map((p) => resources[lookup(p.key)].permission)).toEqual([
      'gentest_test',
      'gentest_user',
      'gentest_carinfo',
    ])
    expect(routes([{ ...menu, children: [] }], false, '', platform)).toEqual([])
    expect(leaves(routes([{ ...menu, children: [children[2]] }], false, '', platform))).toHaveLength(1)
  })
  it.each(['//outside', 'https://other', '/login', '/401', null])('拒绝不安全或循环重定向 %s', (v) =>
    expect(safeRedirect(v)).toBe('/'),
  )
  it('保留原站深链接', () => expect(safeRedirect('/org/user')).toBe('/org/user'))
})
describe('动态表单', () => {
  it('列表与树形选项', () => {
    expect(list({ rows: [{ id: '1' }] })).toEqual([{ id: '1' }])
    expect(list(null)).toEqual([])
    expect(choices([{ name: '根', id: 1, children: [{ id: 2, label: '子' }] }], 'label')[1]).toEqual({
      label: '　子',
      value: '2',
    })
    expect(clean({ empty: '', x: null, y: 0, z: false })).toEqual({ y: 0, z: false })
  })
  it('查询条件、只读和字典', () => {
    const f = parseFields('a!:名称::LIKE b:区间:date:RANGE c:状态:@status d:生效:bool')
    expect(filters(f).map((x) => x.key)).toEqual(['a_LIKE', 'b_BEGIN', 'b_END'])
    expect(filters([{ ...f[0], readonly: true }])[0]).toMatchObject({ readonly: false, required: false })
    expect(
      filters([
        {
          ...f[0],
          hint: '仅编辑提示',
          rule: 'general',
          min: 1,
          max: 10,
          maxNum: 99,
          prefix: 'sys_',
          group: '基础',
          span: 2,
          readonlyOnEdit: true,
        },
      ])[0],
    ).toEqual({ key: 'a_LIKE', label: '名称', filter: 'LIKE', readonly: false, required: false })
    expect(f[2].dict).toBe('status')
    expect(f[3].choices).toHaveLength(2)
    expect(columns(users)[0].key).toBe('enable')
    expect(columns(resources.role)).toBe(resources.role.fields)
  })
  it.each([
    ['email', 'abc'],
    ['mobile', '111'],
    ['number', 'a'],
    ['text', ' '],
  ])('验证 %s', (kind, v) =>
    expect(validate([{ key: 'n', kind, required: true, label: '输入' }], { n: v })).toBeTruthy(),
  )
  it('校验长度与重复密码', () => {
    expect(validate([{ key: 'v', label: '名称', max: 2 }], { v: '中' })).toContain('长度')
    expect(validate([], { newPassword: 'x', verifyPassword: 'y' })).toContain('不一致')
    expect(validate(parseFields('v:可选'), {})).toBe('')
    expect(errorMessage(Error('错误'))).toBe('错误')
  })
  it('编辑保留版本，过滤未声明数据', () => {
    const body = payload(users, { id: '100', version: 0, username: 'a', password: 'old', perms: ['x'] })
    expect(body).toEqual({ id: '100', version: 0, username: 'a' })
    expect(editFields(users, {}).at(-1)?.key).toBe('verifyPassword')
    expect(editFields(resources.menu, { type: '2' }).some((f) => f.key === 'url')).toBe(false)
    expect(editFields(resources.menu, { type: '1' }).some((f) => f.key === 'permissions')).toBe(false)
  })
  it('正确传递根节点和组织范围', () => {
    expect(listParams(users, {}, 1, 10)).toEqual({ pageNo: 1, pageSize: 10, orgIdGroup: 'org_all' })
    expect(listParams(resources.area, {}, 1, 10)).toEqual({ parentId: '86' })
    expect(listParams(resources.org, {}, 1, 10, '24')).toEqual({ parentId: '24' })
  })
})
it('从 v1 叶节点恢复多级授权，保留半选状态', () => {
  const nodes = [
    { id: '1', children: [{ id: '2' }] },
    { id: '2', children: [{ id: '3' }, { id: '4' }] },
  ]
  expect(menuSelection(nodes, ['3'])).toEqual({ ids: ['3', '2', '1'], partial: new Set(['1', '2']) })
  expect(menuSelection(nodes, ['3', '4']).partial.size).toBe(0)
  expect(menuSelection(nodes, ['1', '2']).ids).toEqual([])
})
it('同一令牌切换租户会使其他标签页失效', () => {
  session('shared')
  const close = watchIdentity()
  useSession.setState({ user: testUser, menus: testMenus })
  window.dispatchEvent(new StorageEvent('storage', { key: storageKey + '-changed' }))
  expect(useSession.getState()).toMatchObject({ token: 'shared', menus: [], user: undefined })
  close()
  session('')
})
it('外链无需组件，组织路径包含上级 ID', () => {
  expect(editFields(resources.menu, { type: '3' }).some((f) => f.key === 'component')).toBe(false)
  expect(orgGroup({ parentIds: '0,1', id: '3' })).toBe('0,1,3')
  expect(orgGroup({ id: '5' })).toBe('5')
})
it('生产菜单移除示例分组内的外链', () => {
  const tree = [
    { path: '/deve/vab', component: 'EmptyLayout', children: [{ path: 'https://example.com' }] },
  ]
  expect(routes(tree, false)).toEqual([])
  expect(leaves(routes(tree, true))).toHaveLength(1)
})
it('汽车示例按后端 UTF-8 字节限制验证名称与车型', () => {
  const fields = resources['gentest/carinfo'].fields.filter((f) =>
    ['carName', 'carType', 'carBrand'].includes(f.key),
  )
  expect(validate(fields, { carName: '车'.repeat(6) + 'ab', carType: 'SUV' })).toBe('')
  expect(validate(fields, { carName: '车'.repeat(7), carType: 'SUV' })).toContain('汽车名称')
  expect(validate(fields, { carName: '车', carType: 'a'.repeat(21) })).toContain('车型')
  expect(validate(fields, { carName: '车', carType: 'SUV', carBrand: 'A'.repeat(51) })).toContain('品牌')
})
it('精细规则校验：格式正则、数值边界与字段错误映射', () => {
  expect(validate([{ key: 'c', label: '编码', rule: 'general' }], { c: 'bad-code' })).toContain('字母、数字或下划线')
  expect(validate([{ key: 'c', label: '编码', rule: 'general' }], { c: 'ok_123' })).toBe('')
  expect(validate([{ key: 'n', label: '姓名', rule: 'name' }], { n: '张三*' })).toContain('汉字、字母、数字和下划线')
  expect(validate([{ key: 'n', label: '姓名', rule: 'name' }], { n: '系统管理员_1' })).toBe('')
  expect(validate([{ key: 's', label: '排序', rule: 'integer', min: 1, maxNum: 500 }], { s: '0' })).toContain('不能小于 1')
  expect(validate([{ key: 's', label: '排序', rule: 'integer', min: 1, maxNum: 500 }], { s: '501' })).toContain('不能大于 500')
  expect(validate([{ key: 's', label: '排序', rule: 'integer', min: 1, maxNum: 500 }], { s: '1.5' })).toContain('整数')
  expect(validate([{ key: 's', label: '排序', min: 1, maxNum: 500 }], { s: 'abc' })).toContain('应为数字')
  expect(validate([{ key: 'm', label: '金额', rule: 'money' }], { m: '12.50' })).toBe('')
  expect(validate([{ key: 'u', label: '外链', rule: 'url' }], { u: 'ftp://x' })).toContain('HTTP')
  expect(validate([{ key: 'l', label: '模块', rule: 'letter' }], { l: 'abc1' })).toContain('英文字母')
  expect(validate([{ key: 'pk', label: '包路径', rule: 'package' }], { pk: '123.bad' })).toContain('包路径')
  expect(validate([{ key: 'p', label: '密码', rule: 'password' }], { p: 'simple12' })).toContain('不少于6位')
  expect(validate([{ key: 'p', label: '密码', rule: 'password' }], { p: 'Qa!12345z' })).toBe('')
  const errs = validateAll(
    [
      { key: 'password', label: '密码', required: true, rule: 'password' },
      { key: 'verifyPassword', label: '确认密码', required: true },
    ],
    { password: 'Qa!12345z', verifyPassword: 'mismatch' },
  )
  expect(errs.verifyPassword).toContain('不一致')
  expect(validateAll([{ key: 'newPassword', label: '新密码', required: true }], { newPassword: 'Qa!1' })).toEqual({})
})
it('编辑态只读锁定、组织前缀与菜单动态必填清理', () => {
  expect(editFields(users, {}).find((f) => f.key === 'username')?.readonly).toBeUndefined()
  expect(editFields(users, { id: '1' }).find((f) => f.key === 'username')?.readonly).toBe(true)
  expect(editFields(resources.role, { id: '1' }).find((f) => f.key === 'roleCode')?.readonly).toBe(true)
  expect(editFields(resources.options, { id: '1' }).find((f) => f.key === 'optionCode')?.readonly).toBe(true)
  expect(editFields(resources.org, {}).find((f) => f.key === 'orgCode')?.prefix).toBeUndefined()
  expect(editFields(resources.org, { id: '1' }).find((f) => f.key === 'orgCode')?.readonly).toBe(true)
  expect(editFields(resources.org, { parentCode: 'root' }).find((f) => f.key === 'orgCode')?.prefix).toBe('root_')
  const menu1 = editFields(resources.menu, { type: '1' })
  expect(menu1.find((f) => f.key === 'component')?.required).toBe(true)
  const menu2 = editFields(resources.menu, { type: '2' })
  expect(menu2.find((f) => f.key === 'permissions')?.required).toBe(true)
  const menu3 = editFields(resources.menu, { type: '3' })
  expect(menu3.find((f) => f.key === 'url')?.rule).toBe('url')
  expect(normalizeMenuDraft({ type: '1', permissions: 'p' }, '1')).toMatchObject({ permissions: 'p' })
  expect(normalizeMenuDraft({ type: '1', permissions: 'p' }, '2')).toMatchObject({ permissions: '' })
  expect(
    normalizeMenuDraft({ type: '2', url: '/a', component: 'Layout', redirect: '/b', icon: 'home', hidden: '1', alwaysShow: '1' }, '1'),
  ).toMatchObject({ url: '', component: '', redirect: '', icon: '', hidden: '0', alwaysShow: '0' })
  expect(normalizeMenuDraft({ type: '3', permissions: 'p', component: 'X', redirect: '/r', alwaysShow: '1' }, '1')).toMatchObject({
    permissions: '',
    component: '',
    redirect: '',
    alwaysShow: '0',
  })
  expect(normalizeMenuDraft({ type: '9' }, '1')).toMatchObject({ type: '9' })
})
it('代码生成器表类型与前后端字段联动规则', () => {
  const withTree = syncTableTypeColumns(defaultColumns, '1')
  expect(withTree.some((c) => c.fieldName === 'parent_id')).toBe(true)
  expect(syncTableTypeColumns([], '1')[0].fieldName).toBe('parent_id')
  expect(syncTableTypeColumns(withTree, '0').some((c) => c.fieldName === 'parent_id')).toBe(false)
  const safeTypes = { varchar: ['String'], bigint: ['Long', 'String'] }
  expect(applyFieldChange({ izPk: '0', izNotNull: '0' }, 'izPk', '1').izNotNull).toBe('1')
  expect(applyFieldChange({ izPk: '1', izNotNull: '1' }, 'izPk', '0').izNotNull).toBe('0')
  expect(applyFieldChange({ fieldType: 'varchar', javaType: 'Date' }, 'fieldType', 'bigint', safeTypes).javaType).toBe('Long')
  expect(applyFieldChange({ fieldType: 'varchar', javaType: 'Date' }, 'fieldType', 'unknown', safeTypes).javaType).toBe('')
  const clearedShow = applyFieldChange({ izShowForm: '1', izShowList: '1', showType: '2', queryType: 'EQ', dictTypeCode: 'sex' }, 'showType', '')
  expect(clearedShow).toMatchObject({ izShowForm: '0', izShowList: '0', queryType: '', dictTypeCode: '' })
  const dateField = applyFieldChange({ showType: '2', izShowList: '1', dictTypeCode: 'sex' }, 'showType', '3')
  expect(dateField).toMatchObject({ dictTypeCode: '', queryType: 'RANGE' })
  const dictField = applyFieldChange({ showType: '0', izShowList: '1', javaType: 'Integer' }, 'showType', '2')
  expect(dictField).toMatchObject({ javaType: 'String', queryType: 'EQ' })
  expect(applyFieldChange({ showType: '2', izShowList: '0' }, 'izShowList', '1').queryType).toBe('EQ')
  expect(applyFieldChange({ showType: '4', izShowList: '0' }, 'izShowList', '1').queryType).toBe('RANGE')
  expect(applyFieldChange({ showType: '0', izShowList: '1', queryType: 'LIKE' }, 'izShowList', '0').queryType).toBe('')
  const initial = { types: ['varchar', 'bigint'], safeTypes }
  expect(resolveWizardControl({ key: 'fieldName', label: '字段名' }, { fieldName: 'id' }).readonly).toBe(true)
  expect(resolveWizardControl({ key: 'fieldName', label: '字段名' }, { fieldName: 'parent_id' }, initial, true).readonly).toBe(true)
  expect(resolveWizardControl({ key: 'izNotNull', label: '非空' }, { izPk: '1' }).readonly).toBe(true)
  expect(resolveWizardControl({ key: 'izShowForm', label: '显示表单' }, { showType: '' }).readonly).toBe(true)
  expect(resolveWizardControl({ key: 'queryType', label: '查询' }, { showType: '0', izShowList: '1' }).readonly).toBeUndefined()
  expect(resolveWizardControl({ key: 'dictTypeCode', label: '字典' }, dictField, initial).required).toBe(true)
  expect(resolveWizardControl({ key: 'dictTypeCode', label: '字典' }, { showType: '0' }, initial).readonly).toBe(true)
  expect(resolveWizardControl({ key: 'javaType', label: 'Java类型' }, { ...dictField, fieldType: 'bigint' }, initial).choices).toHaveLength(2)
  expect(resolveWizardControl({ key: 'javaType', label: 'Java类型' }, { ...dictField, fieldType: 'none' }, initial).readonly).toBe(true)
  expect(resolveWizardControl({ key: 'fieldType', label: '类型' }, { fieldType: 'varchar' }, initial).choices).toHaveLength(2)
  expect(resolveWizardControl({ key: 'javaType', label: 'Java类型' }, { fieldType: 'varchar', showType: '0' }, initial).choices).toHaveLength(1)
  expect(resolveWizardControl({ key: 'validateType', label: '校验' }, { fieldName: 'custom' }, initial).kind).toBe('multi')
  expect(resolveWizardControl({ key: 'fieldComments', label: '描述' }, { fieldName: 'custom' }, initial).key).toBe('fieldComments')
})

it('智能表格按查看权限、分页类型和字段声明开放，系统列表不接入模型', () => {
  for (const key of ['test', 'gentest/user', 'gentest/carinfo', 'role', 'dict', 'options']) {
    const r = resources[key]
    const table = tableCapabilities(r, true)
    expect(table.keys).toEqual(r.smartTable)
    expect(table.ai).toBe(key === 'test' || key.startsWith('gentest/'))
    expect(tableCapabilities(r, false)).toEqual({ dimensions: [], keys: [], ai: false })
    expect(table.keys).not.toContain('optionValue')
  }
  for (const key of ['user', 'menu', 'org', 'tenant', 'loginLogs', 'logs'])
    expect(tableCapabilities(resources[key], true).keys).toEqual([])
})

it('旧列表可继续使用 AI，新声明优先，子表和自定义查询不继承能力', () => {
  const legacy = { ...resources.test, smartTable: undefined, aiFilter: ['name'] }
  expect(tableCapabilities(legacy, true)).toMatchObject({ keys: ['name'], ai: true })
  expect(tableCapabilities({ ...legacy, smartTable: ['type'] }, true)).toMatchObject({
    keys: ['type'],
    ai: false,
  })
  for (const overrides of [{ ownerField: 'parentId' }, { tree: '0' }, { list: 'findCustom' }])
    expect(tableCapabilities({ ...legacy, ...overrides }, true).keys).toEqual([])
})

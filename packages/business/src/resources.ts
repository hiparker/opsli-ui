import { parseFields, type Resource, type Row, type Field } from '@opsli/shared'
const fieldRules: Record<string, Record<string, Partial<Field>>> = {
  user: {
    username: { readonlyOnEdit: true, rule: 'general', hint: '字母、数字或下划线，创建后不可修改' },
    realName: { rule: 'name', max: 50 },
    no: { rule: 'general' },
    sign: { kind: 'textarea', span: 2, max: 255 },
  },
  role: {
    roleCode: { readonlyOnEdit: true, rule: 'general', hint: '字母、数字或下划线，创建后不可修改' },
    roleName: { rule: 'name' },
  },
  org: {
    orgCode: { readonlyOnEdit: true, rule: 'general' },
    orgName: { rule: 'name' },
    sortNo: { required: true, rule: 'integer', min: 1, maxNum: 500 },
  },
  area: {
    areaCode: { rule: 'integer', min: 1, hint: '请输入数字地域编码' },
    areaName: { rule: 'name' },
  },
  menu: {
    menuName: { rule: 'name' },
    permissions: { rule: 'general', hint: '格式如 system_user_insert' },
    sortNo: { required: true, rule: 'integer', min: 1, maxNum: 500 },
  },
  tenant: {
    tenantName: { rule: 'name' },
  },
  dict: {
    typeCode: { rule: 'general' },
    typeName: { rule: 'name' },
  },
  'dict/detail': {
    dictName: { rule: 'name' },
    sortNo: { rule: 'integer', min: 1, maxNum: 500 },
  },
  options: {
    optionCode: { readonlyOnEdit: true, rule: 'general', hint: '字母、数字或下划线，创建后不可修改' },
    optionName: { rule: 'name' },
  },
  'generator/table': {
    tableName: { rule: 'general' },
    comments: { max: 100 },
    remark: { max: 120 },
  },
  'generator/template': {
    tempName: { rule: 'name' },
  },
  test: {
    name: { rule: 'name' },
  },
  'gentest/user': {
    name: { rule: 'name' },
    money: { rule: 'money', min: 0 },
    age: { rule: 'integer', min: 0, maxNum: 150 },
  },
  'gentest/carinfo': {
    carName: { rule: 'name', max: 20 },
    carType: { rule: 'name', max: 20 },
    carBrand: { rule: 'name', max: 50 },
  },
}
function resource(title: string, name: string, def: string, extras: Partial<Resource> = {}): Resource {
  const ruleMap = fieldRules[extras.path || name] || {}
  return {
    title,
    path: 'system/' + name,
    permission: 'system_' + name,
    fields: parseFields(def).map((raw) => {
      const f = { ...raw, ...(ruleMap[raw.key] || {}) }
      if (name === 'dict/detail') {
        const widths: Record<string, number> = { dictName: 192, dictValue: 120, izLock: 90, sortNo: 90 }
        return { ...f, width: widths[f.key] }
      }
      if (name === 'login-logs') {
        const widths: Record<string, number> = {
          username: 120,
          realName: 108,
          type: 112,
          remoteAddr: 148,
          loginFrom: 112,
          userAgent: 190,
          createTime: 184,
        }
        return {
          ...f,
          width: widths[f.key],
          priority: ({ username: 1, type: 2, createTime: 3 } as Record<string, number>)[f.key],
          ...(f.key === 'type'
            ? {
                choices: [
                  { value: '1', label: '登录' },
                  { value: '2', label: '退出' },
                ],
              }
            : {}),
        }
      }
      if (name === 'user')
        return {
          ...f,
          group: f.key === 'username' ? '基本信息' : f.key === 'no' ? '联系方式与偏好' : undefined,
        }
      return f
    }),
    ...extras,
  }
}
const meta = ' remark:备注:textarea'
export const users = resource(
  '用户管理',
  'user',
  'username!:用户名::EQ realName!:姓名::LIKE no!:工号::EQ mobile!:手机:mobile email!:邮箱:email sign:签名 enableSwitchTenant:允许切换租户:bool' +
    meta,
  {
    excel: true,
    defaults: { enableSwitchTenant: '0', locked: '0' },
    columns: ['enable', 'username', 'realName', 'roleNames', 'no', 'mobile', 'email', 'loginIp', 'remark'],
  },
)
export const detail = resource(
  '字典明细',
  'dict/detail',
  'dictName!:名称::LIKE dictValue!:值 izLock!:内置:bool sortNo!:排序:number',
  { permission: 'system_dict', defaults: { izLock: '0', sortNo: 1 } },
)
const genCommon = { excel: true, defaults: { izUsable: '1' } }
export const resources: Record<string, Resource> = {
  user: users,
  role: resource(
    '角色管理',
    'role',
    'roleCode!:角色编号::EQ roleName!:角色名称::LIKE dataScope!:数据范围:@role_data_scope label!:角色类型:@menu_role_label:EQ' +
      meta,
    { smartTable: ['roleCode', 'roleName', 'label'], defaults: { label: '1', dataScope: '0' } },
  ),
  org: resource('组织管理', 'org', 'orgCode!:组织编号 orgName!:组织名称 sortNo:排序:number' + meta, {
    list: 'findTreeLazy',
    tree: '0',
    defaults: { sortNo: 1 },
  }),
  area: resource('地域管理', 'area', 'areaCode!:地域编码 areaName!:地域名称', {
    list: 'findTree',
    tree: '86',
  }),
  menu: resource(
    '菜单管理',
    'menu',
    'menuName!:菜单名称 type!:类型:@menu_type sortNo!:排序:number label!:菜单标签:@menu_role_label permissions:权限标识 url:路径 component:组件路径 redirect:重定向 icon:图标 hidden:隐藏:bool alwaysShow:总是显示:bool',
    {
      list: 'findMenuTreePageByLazy',
      tree: '0',
      defaults: { type: '1', sortNo: 1, hidden: '0', alwaysShow: '0', label: '0' },
    },
  ),
  tenant: resource('租户管理', 'tenant', 'tenantName!:租户名称::LIKE' + meta, {
    columns: ['enable', 'tenantName', 'id', 'remark'],
  }),
  dict: resource(
    '数据字典',
    'dict',
    'typeCode!:字典编号::EQ typeName!:字典名称::LIKE izLock!:内置:bool' + meta,
    { smartTable: ['typeCode', 'typeName'], defaults: { izLock: '0' } },
  ),
  options: resource(
    '参数配置',
    'options',
    'optionCode!:参数编码::EQ optionName!:参数名称::LIKE optionValue!:参数值' + meta,
    { excel: true, smartTable: ['optionCode', 'optionName'] },
  ),
  loginLogs: resource(
    '登录日志',
    'login-logs',
    'username:用户名::EQ realName:姓名::LIKE type:操作类型::EQ remoteAddr:来源地址 loginFrom:登录来源:@login_from:EQ userAgent:客户端 createTime:操作时间:datetime:RANGE',
    { readonly: true },
  ),
  operationLogs: resource(
    '操作日志',
    'op-logs',
    'logType:类型:@log_type:EQ level:级别:@log_level:EQ moduleId:模块:@log_model_type:EQ username:账号::EQ realName:姓名 operationType:操作:@log_operation_type:EQ runTime:耗时(ms) createTime:时间:datetime:RANGE description:描述',
    { readonly: true, excel: true, permission: 'system_op_logs' },
  ),
  logs: resource(
    '系统日志',
    'logs',
    'title:标题 type:类型:@log_type:EQ requestUri:地址 method:方法 remoteAddr:来源 userAgent:客户端 params:请求参数 exception:异常 createTime:时间:datetime:RANGE',
    { readonly: true },
  ),
  table: resource(
    '代码生成器',
    'table',
    'tableName!:表名::LIKE tableType!:表类型:@table_type comments!:表描述 jdbcType!:数据库:@jdbc_type' +
      meta,
    {
      path: 'generator/table',
      permission: 'dev_generator',
      defaults: { jdbcType: 'mysql', tableType: '0' },
    },
  ),
  template: resource(
    '代码模板',
    'template',
    'tempName!:模板名称::LIKE tableType!:表类型:@table_type:EQ' + meta,
    {
      path: 'generator/template',
      permission: 'generator_template',
      excel: true,
      single: true,
      defaults: { tableType: '0' },
    },
  ),
  test: resource('业务测试', 'test', 'name!:名称::LIKE type!:类型:@test_type:EQ' + meta, {
    ...genCommon,
    smartTable: ['name', 'type'],
    aiFilter: true,
    path: 'test',
    permission: 'gentest_test',
  }),
  'gentest/user': resource(
    '示例用户',
    'user',
    'name!:姓名::LIKE money:金额:number:RANGE age:年龄:number:EQ birth:生日:date:RANGE izUsable!:可用:bool:EQ',
    {
      ...genCommon,
      smartTable: ['name', 'money', 'age', 'birth'],
      aiFilter: true,
      path: 'gentest/user',
      permission: 'gentest_user',
    },
  ),
  'gentest/carinfo': resource(
    '汽车信息',
    'carinfo',
    'carName!:汽车名称::EQ carType!:车型::LIKE carBrand:品牌::LIKE produceData!:生产日期:date:RANGE izUsable!:可用:bool:EQ',
    {
      ...genCommon,
      smartImport: true,
      aiFilter: true,
      smartTable: ['carName', 'carType', 'carBrand', 'produceData'],
      path: 'gentest/carinfo',
      permission: 'gentest_carinfo',
    },
  ),
}
const more = parseFields(
  'enable:启用:bool username:用户 roleNames:所属角色 loginIp:登录地址 id:编号 createTime:创建时间 updateTime:修改时间',
)
export const columns = (r: Resource) =>
  r.columns?.map((key) => [...r.fields, ...more].find((f) => f.key === key) || { key, label: key }) ||
  r.fields
export function editFields(r: Resource, row: Row): Field[] {
  const isEdit = !!row.id
  if (r.path === users.path) {
    const base = r.fields
      .filter((f) => !f.readonly)
      .map((f) => (f.readonlyOnEdit && isEdit ? { ...f, readonly: true } : f))
    if (!isEdit) {
      const passwords: Field[] = parseFields('password!:初始密码:password verifyPassword!:确认密码:password').map(
        (f) =>
          f.key === 'password'
            ? { ...f, group: '登录凭证', rule: 'password', hint: '至少6位，需包含大小写字母、数字和特殊字符' }
            : f,
      )
      return [...base, ...passwords]
    }
    return base
  }
  if (r.tree && r.path === 'system/menu')
    return r.fields
      .filter((f) =>
        row.type === '2'
          ? !['url', 'component', 'redirect', 'icon', 'hidden', 'alwaysShow'].includes(f.key)
          : row.type === '3'
            ? !['permissions', 'redirect', 'component', 'alwaysShow'].includes(f.key)
            : f.key !== 'permissions',
      )
      .map((f) => {
        if (f.key === 'label') return { ...f, kind: 'multi' }
        if (row.type === '1' && (f.key === 'url' || f.key === 'component')) return { ...f, required: true }
        if (row.type === '2' && f.key === 'permissions') return { ...f, required: true }
        if (row.type === '3' && f.key === 'url')
          return { ...f, required: true, rule: 'url', hint: '须以 http:// 或 https:// 开头' }
        return f
      })
  if (r.tree && r.path === 'system/org')
    return r.fields
      .filter((f) => !f.readonly)
      .map((f) => {
        if (f.key !== 'orgCode') return f
        if (isEdit) return { ...f, readonly: true, hint: '组织编码创建后不可修改' }
        if (row.parentCode)
          return { ...f, prefix: row.parentCode + '_', hint: '提交时自动拼接上级编码前缀' }
        return f
      })
  return r.fields
    .filter((f) => !f.readonly)
    .map((f) => (f.readonlyOnEdit && isEdit ? { ...f, readonly: true } : f))
}
export function normalizeMenuDraft(next: Row, prevType: unknown): Row {
  if (next.type === prevType) return next
  if (next.type === '1') return { ...next, permissions: '' }
  if (next.type === '2')
    return {
      ...next,
      url: '',
      component: '',
      redirect: '',
      icon: '',
      hidden: '0',
      alwaysShow: '0',
    }
  if (next.type === '3')
    return {
      ...next,
      permissions: '',
      component: '',
      redirect: '',
      alwaysShow: '0',
    }
  return next
}
export function lookup(key: string) {
  return key.replace(/^modules\/(system\/|generator\/)?/, '').replace(/Management\/index$|\/index$/, '')
}
export function tableCapabilities(r: Resource, canSelect: boolean) {
  const legacy = Array.isArray(r.aiFilter) ? r.aiFilter : undefined
  const keys = r.smartTable ?? legacy
  const dimensions =
    canSelect && !r.ownerField && !r.tree && !r.list && keys?.length
      ? r.fields.filter((field) => field.filter && keys.includes(field.key))
      : []
  return {
    dimensions,
    keys: dimensions.map((field) => field.key),
    ai: dimensions.length > 0 && (r.smartTable ? r.aiFilter === true : !!legacy),
  }
}

export function listParams(r: Resource, filter: Row, pageNo: number, pageSize: number, parentId?: string) {
  return r.tree
    ? { parentId: parentId || r.tree }
    : {
        pageNo,
        pageSize,
        ...(r.path === users.path && !r.list ? { orgIdGroup: 'org_all' } : {}),
        ...filter,
      }
}
export function payload(r: Resource, draft: Row) {
  const fields = [
    'id',
    'version',
    'parentId',
    'tenantId',
    'izTenantAdmin',
    'typeId',
    'typeCode',
    'locked',
    'columnList',
    'detailList',
    ...editFields(r, draft).map((f) => f.key),
  ]
  return Object.fromEntries(fields.filter((k) => draft[k] != null).map((k) => [k, draft[k]]))
}
// v1 只返回叶节点，提交时需要一并携带已选或半选的父节点
export function menuSelection(nodes: Row[], selected: string[]) {
  const ids = new Set(selected)
  const partial = new Set<string>()
  for (const n of nodes.slice().reverse()) {
    const children = Array.isArray(n.children) ? n.children : []
    if (!children.length) continue
    const some = children.some((c: Row) => ids.has(c.id))
    if (!some) {
      ids.delete(n.id)
      continue
    }
    ids.add(n.id)
    if (children.some((c: Row) => !ids.has(c.id) || partial.has(c.id))) partial.add(n.id)
  }
  return { ids: [...ids], partial }
}

export function orgGroup(row: Row) {
  return row.parentIds ? row.parentIds + ',' + row.id : String(row.id)
}

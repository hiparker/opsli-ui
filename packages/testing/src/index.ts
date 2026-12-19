export const paths = [
  '/org/user',
  '/org/role',
  '/org/org',
  '/org/tenant',
  '/system/menu',
  '/system/dict',
  '/system/options',
  '/system/area',
  '/system/set',
  '/gentest/test',
  '/gentest/user',
  '/gentest/carinfo',
  '/log/login-logs',
  '/log/logs',
  '/devops/sysmonitor',
  '/deve/generator/creater',
  '/deve/generator/template',
  '/personal/center',
]
export const testUser = {
  tenantId: '0',
  id: '9007199254740993',
  realName: '测试用户',
  username: 'tester',
  perms: ['system_role_select', 'system_role_update'],
  roles: [],
}
export const testMenus = [
  { path: '/index', component: 'views/index/index', title: '首页' },
  { path: '/roles', title: '角色管理', component: 'views/modules/system/roleManagement/index' },
]

import { expect, test } from 'vitest'
import { testUser } from '../../testing/src'
import { catalog } from './workbench'
import { aiComponent, aiPath, canManageAi, managementMenus } from './ai-menu'

const developer = { ...testUser, perms: ['dev_generator_select', 'dev_generator_model'] }
const system = {
  path: '/system',
  component: 'Layout',
  title: '系统配置',
  children: [
    { path: 'set', component: 'views/modules/system/setManagement/index', meta: { title: '系统设置' } },
    { path: 'options', component: 'views/modules/system/optionsManagement/index', title: '参数配置' },
  ],
}
test('平台开发人员可以搜索 AI 管理，保留系统设置原地址，不重复注入', () => {
  const tree = managementMenus([system], developer)
  const entries = catalog(tree)
  expect(entries.get(aiPath)?.group).toBe('系统配置 / 系统设置')
  expect(entries.get('/system/set')?.label).toBe('常规设置')
  expect(entries.get('/system/options')?.label).toBe('参数配置')
  expect(system.children[0].meta?.title).toBe('系统设置')
  expect(catalog(managementMenus([], developer)).size).toBe(1)
  expect(catalog(managementMenus([], developer)).has('/system/set')).toBe(false)
  expect(catalog(managementMenus([{ path: aiPath, component: aiComponent }, system], developer)).size).toBe(
    3,
  )
})
test('伪造菜单无法为租户、切换身份及缺任一开发权限的用户开放 AI 管理', () => {
  for (const actor of [
    undefined,
    { ...developer, tenantId: '9' },
    { ...developer, switchTenantId: '9' },
    { ...developer, switchTenantUserId: '71' },
    { ...developer, perms: ['dev_generator_model'] },
    { ...developer, perms: ['dev_generator_select'] },
    testUser,
  ]) {
    expect(canManageAi(actor)).toBe(false)
    const entries = catalog(
      managementMenus(
        [system, { path: '/custom', component: 'views/' + aiComponent }, { path: aiPath, component: 'x' }],
        actor,
      ),
    )
    expect(entries.has(aiPath)).toBe(false)
    expect(entries.has('/custom')).toBe(false)
    expect(entries.get('/system/set')?.label).toBe('系统设置')
  }
})

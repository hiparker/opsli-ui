import { allowed, componentKey } from '@opsli/core'
import type { Menu, User } from '@opsli/shared'

export const aiPath = '/system/settings/ai'
export const aiComponent = 'modules/system/ai/index'
export const canManageAi = (user?: User) =>
  allowed(user, 'dev_generator_select') && allowed(user, 'dev_generator_model')

// 复用平台开发权限。分组只改变导航层级，不授予原系统设置页或其接口的访问权。
export function managementMenus(menus: Menu[], user?: User): Menu[] {
  const clean = (items: Menu[]): Menu[] =>
    items.flatMap((m) => {
      if (componentKey(m.component) === aiComponent || m.path === aiPath) return []
      return [m.children ? { ...m, children: clean(m.children) } : m]
    })
  const tree = clean(menus)
  if (!canManageAi(user)) return tree
  const root = tree.find((m) => m.path === '/system' && m.children)
  const children = root?.children ?? []
  const settings = children.find((m) => componentKey(m.component) === 'modules/system/setManagement/index')
  const group: Menu = {
    path: '/system/settings',
    component: 'EmptyLayout',
    title: '系统设置',
    children: [],
  }
  if (settings) {
    group.children!.push({
      ...settings,
      path: settings.path.startsWith('/') ? settings.path : '/system/' + settings.path,
      title: '常规设置',
      meta: { ...settings.meta, title: '常规设置' },
    })
  }
  group.children!.push({ path: aiPath, component: aiComponent, title: 'AI 管理' })
  if (!root)
    return [...tree, { path: '/system', title: '系统配置', component: 'Layout', children: [group] }]
  if (settings) children.splice(children.indexOf(settings), 1, group)
  else children.push(group)
  return tree
}

export const canSetGlobalAi = (user?: User) =>
  user?.izSuperAdmin === true &&
  canManageAi(user) &&
  allowed(user, 'system_options_select') &&
  allowed(user, 'system_options_update')

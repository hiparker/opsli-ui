import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { testMenus, testUser } from '../../testing/src'
import { catalog, useWorkbench, visiblePaths, workbenchKey } from './workbench'

afterEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
  vi.restoreAllMocks()
})

const menus = [
  ...testMenus,
  {
    path: '/root',
    title: '设置',
    component: 'Layout',
    children: [
      { path: 'options', component: 'views/modules/system/optionsManagement/index', title: '参数' },
      {
        path: 'hidden',
        component: 'Layout',
        hidden: true,
        children: [{ path: 'child', component: 'views/child' }],
      },
      { path: 'secret', component: 'views/private', hidden: true },
      { path: 'demo', component: 'views/vab/nested/index' },
      { path: 'https://example.org', component: 'link' },
    ],
  },
]
it('只根据当前可见业务菜单重建入口，忽略隐藏分支、开发示例、外链和伪造路径', () => {
  const entries = catalog(menus)
  expect([...entries.keys()]).toEqual(['/roles', '/root/options'])
  expect(entries.get('/root/options')?.group).toBe('设置')
  expect(visiblePaths(['/root/options', '/root/options', '/hidden', '/roles', null], entries, 2)).toEqual([
    '/root/options',
    '/roles',
  ])
  expect(visiblePaths(['javascript:x', '/roles', '/root/options'], entries, 1)).toEqual(['/roles'])
  expect(visiblePaths({}, entries, 5)).toEqual([])
})
it('按界面、用户、租户隔离，权限变化后剔除旧路径，显式清空与默认入口分开', () => {
  const scope = workbenchKey('arco', testUser)
  expect(
    new Set([
      scope,
      workbenchKey('antd', testUser),
      workbenchKey('arco', { ...testUser, id: '2' }),
      workbenchKey('arco', { ...testUser, tenantId: '2' }),
    ]).size,
  ).toBe(4)
  localStorage.setItem(scope, 'invalid')
  const view = renderHook(
    ({ tenant, path, all }) =>
      useWorkbench('arco', { ...testUser, switchTenantId: tenant }, all ? menus : testMenus, path),
    { initialProps: { tenant: '', path: '/roles', all: true } },
  )
  expect(view.result.current.pins).toEqual(['/roles', '/root/options'])
  act(() => view.result.current.save(['/root/options', '/forged']))
  view.rerender({ tenant: '', path: '/root/options', all: true })
  expect(view.result.current.recent).toEqual(['/root/options', '/roles'])
  view.rerender({ tenant: '1', path: '/index', all: true })
  expect(view.result.current.recent).toEqual([])
  expect(view.result.current.pins).toEqual(view.result.current.defaults)
  act(() => view.result.current.save([]))
  view.rerender({ tenant: '', path: '/index', all: true })
  expect(view.result.current.pins).toEqual(['/root/options'])
  view.rerender({ tenant: '', path: '/index', all: false })
  expect(view.result.current.pins).toEqual([])
  expect(view.result.current.recent).toEqual(['/roles'])
  act(() => view.result.current.clear())
  expect(sessionStorage.getItem(scope)).toBeNull()
  view.rerender({ tenant: '1', path: '/index', all: true })
  expect(view.result.current.pins).toEqual([])
})
it('同账号多标签页同步偏好，存储配额不足也可以在当前页使用', () => {
  const { result } = renderHook(() => useWorkbench('arco', testUser, menus, '/index'))
  const key = workbenchKey('arco', testUser)
  localStorage.setItem(key, '["/roles"]')
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key, storageArea: localStorage }))
  })
  expect(result.current.pins).toEqual(['/roles'])
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error('quota')
  })
  act(() => result.current.save(['/root/options']))
  expect(result.current.pins).toEqual(['/root/options'])
})

it('会话存储不可用仍保留本页签的访问记录，重复访问置顶，清空不会改变入口', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw Error('disabled')
  })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error('disabled')
  })
  const { result, rerender } = renderHook((path: string) => useWorkbench('arco', testUser, menus, path), {
    initialProps: '/roles',
  })
  rerender('/root/options')
  rerender('/roles')
  rerender('/index')
  expect(result.current.recent).toEqual(['/roles', '/root/options'])
  act(() => result.current.clear())
  rerender('/index')
  expect(result.current.recent).toEqual([])
  expect(result.current.pins).toEqual(result.current.defaults)
})

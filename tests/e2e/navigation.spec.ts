import { test, expect, type Page } from '@playwright/test'
import { testMenus, testUser } from '../../packages/testing/src'

async function setup(page: Page, edition: string) {
  await page.addInitScript((k) => localStorage.setItem(k, 'mock'), 'opsli-' + edition + '-session')
  await page.route('**/opsli-boot/**', async (r) => {
    const url = new URL(r.request().url()),
      action = url.pathname.split('/').pop()!
    const data: Record<string, unknown> = {
      getInfo: {
        ...testUser,
        perms: [
          ...testUser.perms,
          'system_options_update',
          'system_dict_setDict',
          'system_role_setMenuPerms',
          'system_area_update',
          'system_area_insert',
        ],
      },
      findMenuTree: [
        ...testMenus,
        {
          title: '系统配置',
          component: 'Layout',
          path: '/system',
          children: [
            { path: 'config', title: '系统设置', component: 'views/modules/system/setManagement/index' },
            { path: 'log', title: '登录日志', component: 'views/modules/system/loginLogsManagement/index' },
            { path: 'region', title: '地域管理', component: 'views/modules/system/areaManagement/index' },
            {
              path: 'dictionary',
              title: '字典管理',
              component: 'views/modules/system/dictManagement/index',
            },
          ],
        },
      ],
      findPage: url.searchParams.get('roleName_LIKE')
        ? { total: 0, rows: [] }
        : {
            total: 1,
            rows: [{ id: '2', roleCode: 'report', roleName: '报表用户', label: '1', dataScope: '1' }],
          },
      findTree: [
        { id: '1', areaName: '华南', areaCode: '44' },
        { id: '2', areaName: '华北', areaCode: '11' },
      ],
      findAllOptions: { def_role: { optionValue: '007' } },
      getMenuAndPermsTree: [
        {
          id: '100',
          menuName: '报表',
          children: [
            { id: '101', menuName: '查看' },
            { id: '102', menuName: '导出' },
          ],
        },
        { id: '200', menuName: '管理' },
      ],
      getPerms: ['200'],
      getDictListByCode: [],
      getOrg: [],
    }
    await r.fulfill({ json: { code: 0, data: data[action] } })
  })
  await page.goto('/#/roles')
  await expect(page.locator('.shell')).toBeVisible()
}
test('快捷搜索、移动菜单键盘焦点、标签定位和外观', async ({ page }, info) => {
  await setup(page, info.project.name)
  await page.keyboard.press('Control+k')
  const search = page.getByRole('searchbox', { name: '搜索菜单' })
  await expect(search).toBeFocused()
  await search.fill('地域')
  await search.press('Enter')
  await expect(page).toHaveURL(/system\/region/)
  const main = page.locator('[data-route="/system/region"]')
  await main.getByPlaceholder('搜索已加载节点').fill('华北')
  await expect(main.locator('tbody')).toContainText('华北')
  await expect(main.locator('tbody')).not.toContainText('华南')
  await page.getByTitle('外观设置').click()
  const dialog = page.locator('.arco-modal:visible,.ant-modal:visible')
  await dialog.getByRole('switch', { name: '横向导航' }).click()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.shell')).toHaveClass(/horizontal/)
  const branch = page
    .locator('.sidebar .ant-menu-submenu-title, .sidebar .arco-menu-pop-header, .sidebar .arco-menu-inline-header, .sidebar summary')
    .first()
  await branch.click()
  await expect(page.locator('.sidebar').getByText('系统设置', { exact: true })).toBeVisible()
  await main.locator('h1').click()
  await expect(page.locator('.sidebar').getByText('系统设置', { exact: true })).toBeHidden()
  for (const link of ['config', 'log', 'dictionary', 'region']) await page.goto('/#/system/' + link)
  await page.setViewportSize({ width: 375, height: 667 })
  await expect
    .poll(() =>
      page.locator('.tabs .active').evaluate((el) => {
        const box = el.getBoundingClientRect(),
          p = el.parentElement!.getBoundingClientRect()
        return box.left >= p.left - 1 && box.right <= p.right + 1
      }),
    )
    .toBe(true)
  await expect
    .poll(async () => {
      return main
        .locator('tbody tr')
        .filter({ hasText: '华北' })
        .first()
        .evaluate((row) => {
          const area = row.querySelectorAll('td')
          const actions = row.querySelector('.row-actions')?.closest('td')?.getBoundingClientRect()
          if (!actions) return false
          return area[1].getBoundingClientRect().right <= actions.left + 1
        })
    })
    .toBe(true)
  const toggle = page.getByTitle('切换导航')
  await toggle.click()
  await expect(page.getByLabel('收起导航')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(toggle).toBeFocused()
  await expect(page.locator('.sidebar')).toBeHidden()
})
test('空结果恢复、权限匹配项、设置及个人资料撤销', async ({ page }, info) => {
  await setup(page, info.project.name)
  const main = page.locator('[data-route="/roles"]')
  await main.getByPlaceholder('角色名称').fill('空结果')
  await main.getByPlaceholder('角色名称').press('Enter')
  await main.getByText('清空筛选并查看全部').click()
  await expect(main.getByPlaceholder('角色名称')).toHaveValue('')
  await main.getByText('菜单授权', { exact: true }).click()
  const editor = page.locator('.opsli-drawer:visible')
  await expect(main.locator('tbody')).toBeVisible()
  await expect(page).toHaveURL(/#\/roles$/)
  await editor.getByPlaceholder('搜索名称').fill('查看')
  await editor.getByText('选中匹配项').click()
  await editor.getByPlaceholder('搜索名称').fill('')
  await expect(editor.getByLabel('管理', { exact: true })).toBeChecked()
  await expect(editor.getByLabel('查看', { exact: true })).toBeChecked()
  await expect(editor.getByLabel('导出', { exact: true })).not.toBeChecked()
  await editor.getByPlaceholder('搜索名称').fill('查看')
  await editor.getByText('移除匹配项').click()
  await editor.getByPlaceholder('搜索名称').fill('')
  await expect(editor.getByLabel('管理', { exact: true })).toBeChecked()
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  await expect(main.getByText('菜单授权', { exact: true })).toBeVisible()
  await page.goto('/#/system/config')
  const field = page.getByPlaceholder('默认角色编号'),
    save = page.getByText('保存设置', { exact: true })
  await expect(field).toHaveValue('007')
  await expect(save).toBeDisabled()
  await field.fill('009')
  await expect(save).toBeEnabled()
  await field.fill('007')
  await expect(save).toBeDisabled()
  await field.fill('002')
  await page.locator('.settings-edit').getByText('撤销修改').click()
  await expect(field).toHaveValue('007')
  await page.goto('/#/personal/center')
  const real = page.getByPlaceholder('姓名', { exact: true })
  await real.fill('资料草稿')
  await page.locator('.profile-page').getByText('撤销修改').click()
  await expect(real).toHaveValue(testUser.realName)
})
test('模拟注册能验证本地验证码并返回登录', async ({ page }) => {
  await page.goto('/#/register')
  const form = page.locator('.registration')
  await form.getByPlaceholder('用户名', { exact: true }).fill('example')
  await form.getByPlaceholder('手机号', { exact: true }).fill('13800000000')
  await form.getByPlaceholder('密码', { exact: true }).fill('example123')
  await form.getByText('发送验证码').click()
  const code = (await form.locator('output').innerText()).match(/\d{6}/)![0]
  await form.getByPlaceholder('手机验证码').fill(code)
  await form.getByRole('button', { name: /^注\s*册$/ }).click()
  await expect(form.getByText('注册成功')).toBeVisible()
  await form.getByText('返回登录').click()
  await expect(page.getByText('欢迎登录')).toBeVisible()
})

test('字典明细只查询点击的类型，按页读取，不重复渲染类型列表', async ({ page }, info) => {
  await setup(page, info.project.name)
  const types = [
    { id: '90071992547409931', typeName: '日志等级', typeCode: 'log_level' },
    { id: '90071992547409932', typeName: '角色数据范围', typeCode: 'role_data_scope' },
    { id: '', typeName: '缺失标识', typeCode: 'invalid' },
  ]
  const requests: string[][] = []
  let lists = 0
  await page.route('**/system/dict/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/dict/findPage')) {
      lists++
      return route.fulfill({ json: { code: 0, data: { total: 50000, rows: types } } })
    }
    if (!url.pathname.endsWith('/detail/findPage')) return route.fallback()
    const params = url.searchParams
    const id = params.get('typeId_EQ') || ''
    requests.push([id, params.get('pageNo') || '', params.get('pageSize') || ''])
    const many = id === types[1].id
    return route.fulfill({
      json: {
        code: 0,
        data: {
          total: many ? 50000 : 1,
          rows: [
            {
              id: '42',
              dictName: params.get('pageNo') === '2' ? '本部门数据' : many ? '全部数据' : '信息',
              dictValue: '1',
            },
          ],
        },
      },
    })
  })
  await page.goto('/#/system/dictionary')
  const main = page.locator('[data-route="/system/dictionary"]')
  const sheet = page.locator('.opsli-drawer:visible')
  for (const index of [1, 0]) {
    const type = types[index]
    const row = main.locator('tbody tr').filter({ hasText: type.typeName })
    await row.getByText('明细', { exact: true }).click()
    await expect(sheet.locator('h1')).toHaveText(type.typeName + '（' + type.typeCode + '）')
    await expect(sheet.locator('tbody')).toContainText(index ? '全部数据' : '信息')
    await expect(sheet).not.toContainText(types[1 - index].typeName)
    await expect(sheet.locator('nav')).toHaveCount(0)
    await expect(sheet.locator('footer')).toHaveCount(index)
    if (index === 1) {
      await sheet.locator('footer').getByText('2', { exact: true }).first().click()
      await expect(sheet.locator('tbody')).toContainText('本部门数据')
    }
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
    await expect(row).toBeVisible()
  }
  await main.locator('tbody tr').filter({ hasText: '缺失标识' }).getByText('明细', { exact: true }).click()
  await expect(sheet.getByRole('alert')).toContainText('缺少字典 ID')
  await expect(sheet.locator('table')).toHaveCount(0)
  expect(lists).toBe(1)
  expect(requests).toEqual([
    [types[1].id, '1', '10'],
    [types[1].id, '2', '10'],
    [types[0].id, '1', '10'],
  ])
})

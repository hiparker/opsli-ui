import { test, expect, type Page } from '@playwright/test'
import { version } from '../../package.json'
import { testMenus, testUser } from '../../packages/testing/src'

async function setup(page: Page, edition: string) {
  await page.addInitScript((k) => localStorage.setItem(k, 'mock'), 'opsli-' + edition + '-session')
  await page.route('**/opsli-boot/**', async (r) => {
    const url = new URL(r.request().url()),
      action = url.pathname.split('/').pop()!
    const data: Record<string, unknown> = {
      unread: 0,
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
      getProfileNames: { roleNames: [], orgNames: [] },
    }
    await r.fulfill({ json: { code: 0, data: data[action] } })
  })
  await page.goto('/#/roles')
  await expect(page.locator('.shell')).toBeVisible()
}
test('侧栏显示平台版本与组件库链接，收起后版本移至页脚', async ({ page }, info) => {
  const arco = info.project.name === 'arco'
  await setup(page, info.project.name)
  const release = page.locator('.sidebar-release')
  const link = release.getByRole('link', { name: arco ? 'Arco Design' : 'Ant Design' })
  await expect(link).toHaveAttribute('href', arco ? 'https://arco.design' : 'https://ant.design/index-cn')
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveCSS('color', await page.locator('.sidebar').evaluate((el) => getComputedStyle(el).color))
  await expect(release.locator('.release-version')).toHaveText('v' + version)
  await expect(release).toBeInViewport()
  await expect(release).not.toContainText('/')
  const versionBox = await release.locator('.release-version').boundingBox()
  const linkBox = await link.boundingBox()
  expect(versionBox!.x + versionBox!.width).toBeLessThan(linkBox!.x)
  expect(Math.abs(versionBox!.y + versionBox!.height / 2 - linkBox!.y - linkBox!.height / 2)).toBeLessThan(2)
  await page.getByTitle('切换导航').click()
  await expect(release).toBeHidden()
  await expect(page.getByRole('contentinfo')).toContainText('v' + version)
})
test('快捷搜索、移动菜单键盘焦点、标签定位和外观', async ({ page }, info) => {
  await setup(page, info.project.name)
  const sidebarSearch = page.getByRole('searchbox', { name: '搜索菜单' })
  await sidebarSearch.fill('地域')
  await expect(page.locator('.sidebar nav')).toContainText('地域管理')
  await sidebarSearch.press('Escape')
  await page.keyboard.press('Control+k')
  const search = page.getByRole('combobox', { name: '全局搜索' })
  await expect(search).toBeFocused()
  await search.fill('系统配置 region')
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
  await expect(page.getByRole('contentinfo')).toContainText('v' + version)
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
  await expect(page.locator('.sidebar-release')).toBeInViewport()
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

test('工作台按权限显示，支持自选排序、最近访问、固定与清空', async ({ page }, info) => {
  const logRequests: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/op-logs/')) logRequests.push(r.url())
  })
  await setup(page, info.project.name)
  await page.goto('/#/index')
  const home = page.locator('.workbench')
  await expect(home.locator('.visit a')).toHaveText('角色管理')
  await expect(home.locator('.bench-log')).toHaveCount(0)
  await expect(home.locator('.shortcuts a')).toHaveCount(4)
  await home.getByText('管理入口').click()
  const modal = page.locator('.arco-modal:visible,.ant-modal:visible').first()
  await modal.getByText('添加页面').click()
  const input = modal.getByLabel('搜索可用页面')
  await input.fill('不存在的页面')
  await expect(modal.getByText('没有匹配的页面')).toBeVisible()
  await input.fill('字典')
  await modal.getByLabel('添加字典管理').click()
  await modal.getByText(/已选 5/).click()
  await modal.getByLabel('上移字典管理').click()
  await modal.getByRole('button', { name: /^保\s*存$/ }).click()
  await expect(home.locator('.shortcuts a').nth(3)).toContainText('字典管理')
  await page.reload()
  await expect(home.locator('.shortcuts a').nth(3)).toContainText('字典管理')
  await home.locator('.shortcuts a').nth(3).click()
  await expect(page).toHaveURL(/system\/dictionary/)
  await page.goto('/#/index')
  await expect(home.locator('.visit a').first()).toContainText('字典管理')
  await home.getByLabel('取消固定字典管理').click()
  await expect(home.locator('.shortcuts a')).toHaveCount(4)
  await home.getByLabel('固定到快捷入口字典管理').click()
  await expect(home.locator('.shortcuts a').last()).toContainText('字典管理')
  await home.getByText('清空记录').click()
  await page
    .getByRole('button', { name: /^确\s*认$/ })
    .last()
    .click()
  await expect(home.locator('.visit')).toHaveCount(0)
  await expect(home.locator('.shortcuts a')).toHaveCount(5)
  await page.setViewportSize({ width: 375, height: 667 })
  await expect
    .poll(() =>
      home.locator('.bench-counts dt').evaluateAll((nodes) => nodes.every((e) => e.clientHeight < 24)),
    )
    .toBe(true)
  await home.getByText('管理入口').click()
  await modal.getByText('恢复默认').click()
  await modal.getByRole('button', { name: /^保\s*存$/ }).click()
  await expect(home.locator('.shortcuts a')).toHaveCount(4)
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  expect(logRequests).toEqual([])
})

test('工作台只读活动摘要，可重试并按菜单进入日志', async ({ page }, info) => {
  await page.addInitScript(
    (k) => localStorage.setItem(k, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  let calls = 0
  await page.route('**/opsli-boot/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/op-logs/recent') && ++calls === 1)
      return route.fulfill({ json: { code: 500, msg: '日志暂不可用' } })
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: { ...testUser, perms: ['system_op_logs_select'] },
      findMenuTree: [
        ...testMenus,
        {
          path: '/history',
          title: '行为日志',
          component: 'views/modules/system/operationLogsManagement/index',
        },
      ],
      recent: [
        {
          id: '1',
          description: '导出数据',
          operationType: 'select',
          operator: '小李',
          createTime: '2026-12-17 12:34:56',
        },
      ],
      findPage: { rows: [], total: 0 },
      getDictListByCode: [],
    }
    await route.fulfill({ json: { code: 0, data: data[path.split('/').pop()!] } })
  })
  await page.goto('/#/index')
  const activity = page.locator('.bench-log')
  await expect(activity).toContainText('日志暂不可用')
  await activity.getByLabel('刷新最近活动').click()
  await expect(activity).toContainText('小李')
  await expect(activity).toContainText('查询')
  expect(calls).toBe(2)
  await activity.getByText('全部日志').click()
  await expect(page).toHaveURL(/\/history/)
})

test('全局搜索支持键盘翻页、空状态、常用操作和移动端', async ({ page }, info) => {
  await setup(page, info.project.name)
  await page.setViewportSize({ width: 375, height: 667 })
  await page.getByTitle('全局搜索').click()
  const box = page.getByRole('combobox', { name: '全局搜索' })
  await expect(box).toBeFocused()
  await expect(page.locator('.global-hits [aria-selected=true]')).toContainText('角色管理')
  await expect(page.locator('.global-help .pref-pages span')).toBeVisible()
  await box.press('ArrowUp')
  await expect(page.locator('.global-hits [aria-selected=true]')).toContainText('切换主题')
  await box.press('ArrowDown')
  await expect(box).toHaveAttribute('aria-activedescendant', 'global-hit-0')
  await box.fill('不存在的模块')
  await expect(page.getByText('没有匹配的页面或操作')).toBeVisible()
  await box.fill('常用 外观')
  await box.press('Enter')
  await expect(page.getByRole('switch', { name: '横向导航' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.panel-content:visible')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})
test('列设置保存显隐和顺序，刷新后可恢复，树表首列固定', async ({ page }, info) => {
  await setup(page, info.project.name)
  const main = page.locator('[data-route="/roles"]')
  const header = main.locator('thead:visible').first()
  const panel = page.locator('.arco-modal:visible,.ant-modal:visible')
  const save = async () => panel.getByRole('button', { name: /^保\s*存$/ }).click()
  await main.getByTitle('列设置').click()
  await panel.getByLabel('上移角色名称').click()
  await panel.getByRole('checkbox', { name: '备注' }).uncheck()
  await save()
  await page.reload()
  await expect(header).toContainText(/角色名称.*角色编号/)
  await expect(header).not.toContainText('备注')
  await main.getByTitle('列设置').click()
  await panel.getByText('恢复默认').click()
  await save()
  await expect(header).toContainText(/角色编号.*角色名称.*备注/)
  await page.goto('/#/system/region')
  await page.locator('[data-route="/system/region"]').getByTitle('列设置').click()
  await expect(panel.getByRole('checkbox').first()).toBeDisabled()
  await expect(panel.getByText('固定首列')).toBeVisible()
  await expect(panel.getByLabel('上移地域名称')).toBeDisabled()
})
test('常用筛选保存草稿、重命名、刷新应用、覆盖与删除', async ({ page }, info) => {
  await setup(page, info.project.name)
  const main = page.locator('[data-route="/roles"]')
  const open = () => main.getByText(/^常用筛选/).click()
  const name = page.getByLabel('方案名称')
  const field = main.getByPlaceholder('角色名称')
  const confirm = () =>
    page
      .getByRole('button', { name: /^确\s*认$/ })
      .last()
      .click()
  await open()
  await name.fill('报表')
  await name.press('Enter')
  await expect(page.locator('.pref-error')).toHaveText('请先填写筛选条件')
  await name.fill('')
  await page.keyboard.press('Escape')
  await field.fill('报表')
  await open()
  await name.fill('报表')
  await name.press('Enter')
  await name.fill('报表')
  await name.press('Enter')
  await expect(page.locator('.pref-error')).toHaveText('方案名称已存在')
  await name.fill('')
  await page.getByLabel('重命名报表').click()
  await name.fill('报表用户')
  await name.press('Enter')
  await expect(page.getByLabel('应用报表用户')).toBeVisible()
  await page.reload()
  await expect(field).toHaveValue('')
  await open()
  const request = page.waitForRequest(
    (req) => new URL(req.url()).searchParams.get('roleName_LIKE') === '报表',
  )
  await page.getByLabel('应用报表用户').click()
  expect(new URL((await request).url()).searchParams.get('pageNo')).toBe('1')
  await expect(field).toHaveValue('报表')
  await expect(main.getByText('清空筛选并查看全部')).toBeVisible()
  await field.fill('运维')
  await open()
  await page.getByLabel('更新报表用户').click()
  await confirm()
  await expect(page.getByLabel('应用报表用户')).toContainText('运维')
  await page.getByLabel('删除报表用户').click()
  await confirm()
  await expect(page.getByText('暂无筛选方案')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(field).toHaveValue('运维')
})
test('树表常用筛选在移动端仅过滤当前已加载节点', async ({ page }, info) => {
  await setup(page, info.project.name)
  await page.goto('/#/system/region')
  await page.setViewportSize({ width: 375, height: 667 })
  const main = page.locator('[data-route="/system/region"]')
  const field = main.getByPlaceholder('搜索已加载节点')
  await field.fill('华北')
  await main.getByText(/^常用筛选/).click()
  await page.getByLabel('方案名称').fill('北方')
  await page.getByText('保存方案').click()
  await page.keyboard.press('Escape')
  await field.fill('')
  await expect(main.locator('tbody')).toContainText('华南')
  await main.getByText(/^常用筛选/).click()
  await page.getByLabel('应用北方').click()
  await expect(field).toHaveValue('华北')
  await expect(main.locator('tbody')).not.toContainText('华南')
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})

test('列设置和常用筛选按账号、租户隔离，切回原账号可恢复', async ({ page }, info) => {
  await setup(page, info.project.name)
  const main = page.locator('[data-route="/roles"]')
  await main.getByTitle('列设置').click()
  await page.getByRole('checkbox', { name: '备注' }).uncheck()
  await page.getByRole('button', { name: /^保\s*存$/ }).click()
  await main.getByPlaceholder('角色名称').fill('部门')
  await main.getByText(/^常用筛选/).click()
  await page.getByLabel('方案名称').fill('部门角色')
  await page.getByText('保存方案').click()
  await expect(page.getByLabel('应用部门角色')).toBeVisible()
  const head = main.locator('thead:visible').first()
  for (const identity of [{ id: 'other' }, { switchTenantId: 'other' }]) {
    await page.route('**/getInfo*', (route) =>
      route.fulfill({ json: { code: 0, data: { ...testUser, ...identity } } }),
    )
    await page.reload()
    await expect(head).toContainText('备注')
    await main.getByText(/^常用筛选/).click()
    await expect(page.getByText('暂无筛选方案')).toBeVisible()
    await page.unroute('**/getInfo*')
  }
  await page.reload()
  await expect(head).toContainText('角色名称')
  await expect(head).not.toContainText('备注')
  await main.getByText(/^常用筛选/).click()
  await expect(page.getByLabel('应用部门角色')).toBeVisible()
})

test('宽屏组织筛选保存后可在窄屏恢复，权限移除后拒绝应用', async ({ page }, info) => {
  await setup(page, info.project.name)
  let allow = true
  await page.route('**/getInfo*', (route) =>
    route.fulfill({
      json: { code: 0, data: { ...testUser, perms: ['system_user_select', ...(allow ? ['system_org_select'] : [])] } },
    }),
  )
  await page.route('**/findMenuTree*', (route) =>
    route.fulfill({
      json: { code: 0, data: [...testMenus, { path: '/users', title: '用户管理', component: 'views/modules/system/userManagement/index' }] },
    }),
  )
  await page.route('**/findTreeByDef*', (route) =>
    route.fulfill({ json: { code: 0, data: [{ id: '168', orgName: '研发部' }] } }),
  )
  await page.route('**/system/user/findPage*', (route) => {
    const group = new URL(route.request().url()).searchParams.get('orgIdGroup')
    const rows = [{ id: '123', realName: group === '168' ? '研发员工' : '全部员工' }]
    return route.fulfill({ json: { code: 0, data: { total: 1, rows } } })
  })
  await page.reload()
  await page.goto('/#/users')
  const main = page.locator('[data-route="/users"]')
  await main.locator('.org-filter').getByText('研发部').click()
  await main.getByText(/^常用筛选/).click()
  await page.getByLabel('方案名称').fill('研发成员')
  await page.getByText('保存方案').click()
  await expect(page.getByLabel('应用研发成员')).toContainText('研发部')
  await page.keyboard.press('Escape')
  await main.getByRole('button', { name: /^重\s*置$/ }).click()
  await page.setViewportSize({ width: 390, height: 740 })
  await page.reload()
  await expect(main.locator('tbody')).toContainText('全部员工')
  await main.getByText(/^常用筛选/).click()
  await page.getByLabel('应用研发成员').click()
  await expect(main.locator('tbody')).toContainText('研发员工')
  await expect(main.locator('.query')).toContainText('研发部')
  allow = false
  await page.reload()
  await main.getByText(/^常用筛选/).click()
  await expect(page.getByLabel('应用研发成员')).toBeDisabled()
})

test('租户菜单只展示获授权业务页，撤权后直达地址也不加载数据', async ({ page }, info) => {
  await page.addInitScript((k) => localStorage.setItem(k, 'mock'), 'opsli-' + info.project.name + '-session')
  let assigned = true
  let queries = 0
  await page.route('**/opsli-boot/**', async (r) => {
    const path = new URL(r.request().url()).pathname
    if (path.endsWith('/gentest/carinfo/findPage')) queries++
    const data: Record<string, unknown> = {
      getInfo: { ...testUser, tenantId: '8', perms: ['gentest_carinfo_select'] },
      findMenuTree: [
        testMenus[0],
        {
          title: '测试模块',
          component: 'Layout',
          path: '/gentest',
          children: assigned
            ? [{ path: 'carinfo', component: 'views/modules/gentest/carinfo/index', title: '汽车信息' }]
            : [],
        },
      ],
      unread: 0,
      findPage: { total: 1, rows: [{ id: '9', carBrand: '示例车牌' }] },
    }
    await r.fulfill({ json: { code: 0, data: data[path.split('/').pop()!] } })
  })
  await page.goto('/#/gentest/carinfo')
  const nav = page.locator('.sidebar')
  await expect(nav.getByText('测试模块', { exact: true })).toBeVisible()
  await expect(nav.getByText('汽车信息', { exact: true })).toBeVisible()
  await expect(nav.getByText('业务测试', { exact: true })).toHaveCount(0)
  await expect(page.locator('main.content')).toContainText('示例车牌')
  await expect(page.getByRole('button', { name: '智能统计' })).toBeVisible()
  await expect(page.getByText('智能导入', { exact: true })).toHaveCount(0)
  const before = queries
  expect(before).toBeGreaterThan(0)
  assigned = false
  await page.reload()
  await expect(page.getByText('404 · 未找到页面')).toBeVisible()
  await expect(nav.getByText('测试模块', { exact: true })).toHaveCount(0)
  expect(queries).toBe(before)
})

test('个人中心展示真实角色与直接所属组织，未分配、失败重试和窄屏多值', async ({ page }, info) => {
  await page.addInitScript((k) => localStorage.setItem(k, 'mock'), 'opsli-' + info.project.name + '-session')
  let attempts = 0
  await page.route('**/opsli-boot/**', async (r) => {
    const action = new URL(r.request().url()).pathname.split('/').pop()!
    if (action === 'getProfileNames' && ++attempts === 2)
      return r.fulfill({ json: { code: 500, msg: '暂时不可用' } })
    const data: Record<string, unknown> = {
      getInfo: { ...testUser, tenantId: '8', roles: ['1111'] },
      findMenuTree: [testMenus[0]],
      unread: 0,
      getProfileNames:
        attempts === 1
          ? { roleNames: ['默认租户角色'], orgNames: [] }
          : { roleNames: ['业务专员', '审核员'], orgNames: ['运营中心', '审核组'] },
    }
    await r.fulfill({ json: { code: 0, data: data[action] } })
  })
  await page.goto('/#/personal/center')
  const meta = page.locator('.profile-meta-list')
  const role = meta.locator('.profile-role-tags')
  const org = meta.locator('dd').last()
  await expect(role).toHaveText('默认租户角色')
  await expect(org).toHaveText('未分配')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(org).not.toContainText('未分配')
  await org.getByRole('button', { name: '重新加载' }).click()
  await expect(role).toContainText('业务专员')
  await expect(role).toContainText('审核员')
  await expect(org).toHaveText('运营中心 / 审核组')
  await expect(meta).not.toContainText('1111')
  expect(await meta.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy()
})

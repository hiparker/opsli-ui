import { test, expect, type Locator, type Page } from '@playwright/test'
import { generateKeyPairSync } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { paths, testUser, testMenus } from '../../packages/testing/src'
const fixture = process.env.OPSLI_E2E_FIXTURE
async function enter(page: Page, credentials = fixture!, dashboard = true) {
  const { principal, password } = JSON.parse(readFileSync(credentials, 'utf8'))
  await page.getByPlaceholder('用户名 / 手机号 / 邮箱').fill(principal)
  await page.locator('input[type=password]').fill(password)
  await page.locator('form button[type=submit]').click()
  await expect(page.locator('.shell')).toBeVisible({ timeout: 15000 })
  if (dashboard) await expect(page.locator('.chart canvas').first()).toBeVisible()
}
async function view(page: Page, path: string) {
  await page.goto('/#' + path)
  const active = page.locator('main.content > div[data-route="' + path + '"]:visible')
  await expect(active, path).toBeVisible()
  return active
}
test('三种登录入口和移动布局', async ({ page }, info) => {
  await page.goto('/')
  const favicon = await page.locator('link[rel="icon"]').evaluate((el: HTMLLinkElement) => el.href)
  const iconResponse = await page.request.get(favicon)
  expect(await iconResponse.body()).toEqual(readFileSync('packages/business/src/public/favicon.ico'))
  for (const width of [1440, 820, 390]) {
    await page.setViewportSize({ width, height: 880 })
    await expect(page.getByText('欢迎登录')).toBeVisible()
    const logo = page.locator('.login .brand img:visible')
    await expect(logo).toBeVisible()
    await expect(logo).toHaveAttribute('src', /\/opsli\.svg(\?|$)/)
    await expect(logo).toHaveJSProperty('naturalWidth', 275)
    await expect(logo).toHaveJSProperty('naturalHeight', 275)
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width)
    if (process.env.OPSLI_SHOTS)
      await page.screenshot({ path: process.env.OPSLI_SHOTS + '/' + info.project.name + width + '.png' })
  }
  for (const name of ['邮箱', '手机']) {
    await page.getByRole('button', { name: name + '验证码' }).click()
    await expect(page.getByText('发送验证码')).toBeVisible()
  }
  await page.getByText('注册演示').click()
  await expect(page.getByText('模拟注册')).toBeVisible()
  await page.getByPlaceholder('用户名').fill('demo')
  await page.getByPlaceholder('手机号').fill('13900000000')
  await page.getByText('发送验证码').click()
  const code = (await page.locator('output').innerText()).slice(-6)
  await page.getByPlaceholder('手机验证码').fill(code)
  await page.locator('input[type=password]').fill('Test1234')
  await page.getByRole('button', { name: /^注\s*册$/ }).click()
  await expect(page.getByText('注册成功')).toBeVisible()
})
test('开发模式快速登录可关闭、重开，触发验证码时保留手动验证', async ({ page }) => {
  const key = generateKeyPairSync('rsa', { modulusLength: 2048 })
    .publicKey.export({ type: 'spki', format: 'der' })
    .toString('base64')
  let attempts = 0
  await page.route('**/opsli-boot/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/login')) {
      attempts++
      expect(route.request().postDataJSON().encryptData).toBeTruthy()
      return route.fulfill({ json: { code: 400, msg: '请继续验证' } })
    }
    const data = url.pathname.endsWith('/slipCount') ? { curr: 3, base: 3 } : key
    await route.fulfill({ json: { code: 0, data } })
  })
  await page.goto('/')
  const accounts = page.locator('.quick-accounts')
  await expect(accounts).toBeVisible()
  await expect(accounts.getByRole('button')).toHaveCount(6)
  await expect(accounts.getByRole('button', { name: /超级管理员/ })).toBeDisabled()
  for (const [width, height] of [
    [375, 667],
    [680, 320],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(accounts.getByRole('button').last()).toBeInViewport({ ratio: 1 })
  }
  await page.keyboard.press('Escape')
  await expect(accounts).toBeHidden()
  await page.getByRole('button', { name: '快速登录' }).click()
  await accounts.getByRole('button', { name: /系统管理员/ }).click()
  await expect(page.getByPlaceholder('用户名 / 手机号 / 邮箱')).toHaveValue('admin')
  await expect(page.getByPlaceholder('验证码')).toBeVisible()
  await page.getByRole('button', { name: '快速登录' }).click()
  await accounts.getByRole('button', { name: /部门管理员/ }).click()
  await expect(page.getByPlaceholder('用户名 / 手机号 / 邮箱')).toHaveValue('dept')
  await expect(page.getByPlaceholder('验证码')).toBeVisible()
  expect(attempts).toBe(1)
})
test('手动输入不被快速登录打断，账号和密码只显示外层焦点框', async ({ page }) => {
  await page.clock.install()
  await page.goto('/')
  await expect(page.getByRole('button', { name: '快速登录' })).toBeVisible()
  const account = page.getByPlaceholder('用户名 / 手机号 / 邮箱')
  await account.fill('a')
  await page.clock.fastForward(2500)
  await expect(page.locator('.quick-accounts')).toBeHidden()
  for (const input of [account, page.locator('input[type=password]')]) {
    await input.focus()
    await expect(input).toHaveCSS('outline-style', 'none')
    const wrapper = input.locator('..')
    await expect(wrapper).toHaveCSS('height', '44px')
    await expect(wrapper).toHaveCSS('border-top-color', 'rgb(22, 93, 255)')
  }
})
test('菜单、权限、版本冲突和过期', async ({ page }, info) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  let version = 0
  await page.route('**/opsli-boot/**', async (route) => {
    const request = route.request(),
      p = new URL(request.url()).pathname.split('/').pop()
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: testUser,
      findMenuTree: testMenus,
      findPage: {
        total: 1,
        rows: [{ roleName: '设计', roleCode: 'design', version: 4, id: '2', dataScope: '1', label: '1' }],
      },
      getDictListByCode: [],
    }
    if (p === 'update') version = request.postDataJSON().version
    await route.fulfill({ json: { code: p === 'update' ? 10107 : 0, data: data[p!] } })
  })
  await page.goto('/#/roles')
  const mark = page.locator('.sidebar .brand img')
  await expect(mark).toBeVisible()
  await expect(mark).toHaveJSProperty('naturalWidth', 275)
  await page.getByTitle('切换主题').click()
  await expect(page.locator('body')).toHaveClass(/dark/)
  await expect(mark).toBeVisible()
  if (process.env.OPSLI_SHOTS)
    await page.screenshot({ path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-dark.png' })
  await expect(page.getByText('新增', { exact: true })).toHaveCount(0)
  await page.getByText('编辑', { exact: true }).first().click()
  const edit = page.getByPlaceholder('角色名称').last()
  await edit.fill('保留修改')
  await page.setViewportSize({ width: 390, height: 320 })
  const content = page.locator('.panel-content:visible').last()
  await expect.poll(() => content.evaluate((el) => el.clientWidth)).toBeGreaterThan(300)
  await expect(content).toHaveCSS('overflow-y', 'visible')
  await expect(content).toHaveCSS('max-height', 'none')
  await expect(page.locator('.arco-modal-content:visible, .ant-modal-body:visible').last()).toHaveCSS(
    'overflow-y',
    'visible',
  )
  await page
    .getByRole('button', { name: /保\s*存/ })
    .last()
    .click()
  await expect(page.getByRole('alert')).toContainText('已保留')
  await expect(edit).toHaveValue('保留修改')
  expect(version).toBe(4)
  await page.route('**/getInfo', (r) => r.fulfill({ json: { code: 402 } }))
  await page.reload()
  await expect(page.getByText('欢迎登录')).toBeVisible()
})
test('隔离服务登录与菜单巡检', async ({ page }, info) => {
  test.skip(!fixture, '需要隔离服务账号')
  const failures: string[] = []
  page.on('pageerror', (e) => {
    failures.push(e.message.slice(0, 95))
    console.log('pageerror', e.message.slice(0, 95))
  })
  page.on('response', async (r) => {
    if (r.url().includes('/opsli-boot/') && r.headers()['content-type']?.includes('json')) {
      const result = await r.json().catch(() => null)
      if (result && ![0, 200].includes(result.code)) {
        failures.push(new URL(r.url()).pathname + ' ' + result.code)
        console.log(failures.at(-1))
      }
    }
  })
  await page.goto('/')
  await enter(page)
  const shot = async (name: string) => {
    if (process.env.OPSLI_SHOTS)
      await page.screenshot({ path: process.env.OPSLI_SHOTS + '/' + info.project.name + name + '.png' })
  }
  await expect(page.getByText('快捷入口')).toBeVisible()
  await expect(page.locator('.chart canvas').first()).toBeVisible()
  await shot('dash')
  for (const path of paths) {
    const main = await view(page, path)
    await expect(main.locator('h1').first(), path).toBeVisible()
    await expect(main.getByText('加载中…')).toHaveCount(0)
    await expect(main.locator('.arco-spin-loading,.ant-spin-spinning')).toHaveCount(0)
    if (path === '/org/user') {
      await shot('users')
      for (const width of [820, 390, 1440]) {
        await page.setViewportSize({ width, height: 900 })
        await shot('user' + width)
        expect
          .soft(await page.evaluate(() => document.documentElement.scrollWidth))
          .toBeLessThanOrEqual(width)
      }
    }
  }
  expect(failures).toEqual([])
})
const writes =
  !!fixture &&
  process.env.OPSLI_ISOLATED === 'yes' &&
  /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.OPSLI_BACKEND || '')
const panel = (page: Page) =>
  page.locator('.arco-modal:visible,.ant-modal:visible,.opsli-drawer:visible').last()
async function rowAction(page: Page, row: Locator, name: string) {
  const direct = row.getByText(name, { exact: true }).filter({ visible: true }).first()
  const menu = row.getByRole('button', { name: /^更\s*多/ }).first()
  await expect(direct.or(menu).first()).toBeVisible()
  if (await direct.isVisible()) return direct.click()
  await menu.click()
  await page.getByText(name, { exact: true }).filter({ visible: true }).last().click()
}
async function save(page: Page, action = /保\s*存/) {
  await panel(page).getByRole('button', { name: action }).last().click()
  await expect(page.getByRole('alert')).toHaveText(/操作成功/)
  await expect(panel(page)).toHaveCount(0)
}
test('隔离库角色授权和租户身份恢复', async ({ page }) => {
  test.skip(!writes, '限一次性隔离库')
  await page.goto('/')
  await enter(page)
  const main = await view(page, '/org/role')
  const key = 'qa' + Date.now()
  await main.getByText('新增', { exact: true }).first().click()
  await panel(page).getByPlaceholder('角色编号').fill(key)
  await panel(page).getByPlaceholder('角色名称').fill(key)
  await save(page)
  await main.getByPlaceholder('角色名称').fill(key)
  await main.getByRole('button', { name: /^查\s*询$/ }).click()
  const row = main.locator('tbody tr').filter({ hasText: key }).first()
  await rowAction(page, row, '菜单授权')
  const checks = panel(page).locator('.option input[type=checkbox]')
  await checks.first().check()
  await save(page)
  await rowAction(page, row, '菜单授权')
  await expect(checks.first()).toBeChecked()
  await page.keyboard.press('Escape')
  await rowAction(page, row, '删除')
  await save(page, /确认删除/)
  await page.getByTitle('切换租户').click()
  await panel(page).locator('.ant-select,.arco-select').first().click()
  await page.locator('.ant-select-item-option:visible,.arco-select-option:visible').first().click()
  await panel(page).getByText('确认切换').click()
  await expect(page.getByText('恢复系统管理')).toBeVisible()
  await expect(page.locator('.tabs')).not.toContainText('角色管理')
  await page.getByTitle('切换租户').click()
  await panel(page).getByText('确认切换').click()
  await expect(page.getByTitle('切换租户')).toHaveText('切换租户')
})
test('生成的汽车页面增删改查和下载', async ({ page }) => {
  test.skip(!writes || !process.env.OPSLI_GENERATED, '需要隔离库生成的示例')
  await page.goto('/')
  await enter(page)
  const main = await view(page, '/gentest/carinfo')
  await expect(main.locator('h1')).toHaveText('CarUI')
  const key = 'qa' + Date.now()
  await main.getByText('新增', { exact: true }).first().click()
  for (const [label, value] of Object.entries({
    汽车名称: key,
    汽车类型: 'SUV',
    汽车品牌: 'QA',
    是否启用: '1',
  }))
    await panel(page)
      .locator('[aria-label="' + label + '"]')
      .fill(value)
  const date = panel(page).getByRole('textbox', { name: '生产日期' })
  await date.fill('2025-01-02')
  await date.press('Enter')
  await expect(date).toHaveValue('2025-01-02')
  await save(page)
  await main.getByPlaceholder('汽车名称').fill(key)
  await main.getByRole('button', { name: /^查\s*询$/ }).click()
  const row = main.locator('tbody tr').filter({ hasText: key }).first()
  await expect(row).toContainText('2025-01-02')
  await row.getByText('编辑').click()
  await panel(page).getByPlaceholder('汽车品牌').fill('QA2')
  await save(page)
  await expect(row).toContainText('QA2')
  if (process.env.OPSLI_RELATION) {
    await rowAction(page, row, '关联明细')
    const drawer = page.locator('.opsli-drawer:visible')
    const modal = page.locator('.arco-modal:visible,.ant-modal:visible').last()
    for (const task of ['更换机油', '检查轮胎']) {
      await drawer.getByText('新增', { exact: true }).click()
      await modal.getByPlaceholder('保养项目').fill(task)
      await expect(modal.getByText('车辆编号')).toHaveCount(0)
      await modal.getByRole('button', { name: /保\s*存/ }).click()
      await expect(drawer.getByText(task, { exact: true })).toBeVisible()
    }
    const first = drawer.locator('tbody tr').filter({ hasText: '更换机油' }).first()
    await rowAction(page, first, '编辑')
    await modal.getByPlaceholder('保养项目').fill('更换机油滤芯')
    const refresh = page.waitForResponse(
      (r) => r.url().includes('/details/') && r.url().includes('/findPage'),
    )
    await modal.getByRole('button', { name: /保\s*存/ }).click()
    await expect(drawer.getByText('更换机油滤芯', { exact: true })).toBeVisible()
    const response = await refresh
    const records = (await response.json()).data.rows
    expect(records).toHaveLength(2)
    const headers = { 'T-Authorization': (await response.request().headerValue('t-authorization'))! }
    const base = new URL(response.url())
    const parents = new URL('../../findPage?pageNo=1&pageSize=100', base)
    const other = (await (await page.request.get(parents.href, { headers })).json()).data.rows.find(
      (r: { id: string }) => String(r.id) !== String(records[0].carId),
    )
    expect(other).toBeTruthy()
    const remove = new URL('../' + other.id + '/del', base)
    remove.searchParams.set('id', records[0].id)
    expect((await (await page.request.post(remove.href, { headers })).json()).code).toBe(50150)
    const update = new URL('../' + other.id + '/update', base)
    expect(
      (
        await (
          await page.request.post(update.href, { headers, data: { ...records[0], workName: '跨主表' } })
        ).json()
      ).code,
    ).toBe(50150)
    await expect(modal).toHaveCount(0)
    if (process.env.OPSLI_SHOTS)
      await page.screenshot({
        path: process.env.OPSLI_SHOTS + '/' + test.info().project.name + '-details.png',
      })
    await page.keyboard.press('Escape')
    await expect(drawer).toHaveCount(0)
    await rowAction(page, row, '删除')
    await modal.getByRole('button', { name: /确认删除/ }).click()
    await expect(page.getByText('请先删除关联明细', { exact: false }).first()).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(modal).toHaveCount(0)
    await rowAction(page, row, '关联明细')
    for (const task of ['更换机油滤芯', '检查轮胎']) {
      const item = drawer.locator('tbody tr').filter({ hasText: task }).first()
      await rowAction(page, item, '删除')
      await modal.getByRole('button', { name: /确认删除/ }).click()
      await expect(item).toHaveCount(0)
      await expect(modal).toHaveCount(0)
    }
    await page.keyboard.press('Escape')
    await expect(drawer).toHaveCount(0)
  }
  const downloaded = page.waitForEvent('download', { timeout: 12000 })
  await main.getByRole('button', { name: /导\s*出/ }).click()
  expect((await downloaded).suggestedFilename()).toMatch(/\.xlsx?$/i)
  await rowAction(page, row, '删除')
  await save(page, /确认删除/)
  await expect(row).toHaveCount(0)
})
test('日常维护弹窗和开发示例', async ({ page }) => {
  test.skip(!fixture, '需要隔离服务账号')
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message.slice(0, 90)))
  page.on('response', async (r) => {
    if (r.url().includes('/opsli-boot/') && r.headers()['content-type']?.includes('json')) {
      const result = await r.json().catch(() => null)
      if (result && ![0, 200].includes(result.code))
        errors.push(new URL(r.url()).pathname + ' ' + result.code)
    }
  })
  await page.goto('/')
  await enter(page)
  await page.getByTitle('切换主题').click()
  await expect(page.locator('body')).toHaveClass(/dark/)
  for (const [path, action, check] of [
    ['/org/user', '角色', '.option'],
    ['/org/user', '分配组织', '.option'],
    ['/org/user', '修改密码', 'input[type=password]'],
    ['/org/org', '组织成员', '.query'],
    ['/org/tenant', '租户用户', '.query'],
    ['/system/dict', '明细', '.query'],
    ['/system/menu', '编辑', '.fields'],
    ['/deve/generator/creater', '编辑', '.wizard .field-rows'],
    ['/deve/generator/creater', '生成菜单', '.arco-select,.ant-select'],
    ['/deve/generator/creater', '生成代码', '.fields'],
    ['/deve/generator/creater', '导入数据库表', '.arco-select,.ant-select'],
    ['/deve/generator/template', '编辑', '.cm-editor'],
    ['/gentest/carinfo', '导入', 'input[type=file]'],
  ]) {
    const main = await view(page, path)
    const origin = main.locator('h1').first()
    const url = page.url()
    await rowAction(page, main, action)
    await expect(panel(page).locator(check).first(), path + action).toBeAttached()
    await expect(origin).toBeVisible()
    await expect(page).toHaveURL(url)
    const drawer =
      ['分配组织', '组织成员', '租户用户', '明细'].includes(action) || path.endsWith('/template')
    await expect(panel(page)).toHaveClass(drawer ? /opsli-drawer/ : /arco-modal|ant-modal/)
    if (drawer)
      await expect(panel(page).locator('.arco-drawer-content,.ant-drawer-body').first()).toHaveCSS(
        'overflow-y',
        'visible',
      )
    await page.keyboard.press('Escape')
    await expect(panel(page)).toHaveCount(0)
  }
  const examples = [
    'icon/awesomeIcon',
    'icon/colorfulIcon',
    'icon/remixIcon',
    'table/comprehensiveTable',
    'table/inlineEditTable',
    'map',
    'websocket',
    'form',
    'element',
    'tree',
    'card',
    'betterscroll',
    'verify',
    'magnifier',
    'echarts',
    'loading',
    'player',
    'markdownEditor',
    'editor',
    'qrCode',
    'imgComparison',
    'backToTop',
    'codeGenerator',
    'markdown',
    'smallComponents',
    'upload',
    'sticky',
    'errorLog',
  ]
  for (const example of examples) {
    const main = await view(page, '/deve/vab/' + example)
    await expect(main.locator('.demo'), example).toBeVisible()
    if (example === 'qrCode') await expect(main.locator('svg[role=img]')).toBeVisible()
  }
  const shop = await view(page, '/deve/mall/goodsList')
  await shop.getByText('查看详情', { exact: true }).first().click()
  for (const text of ['立即购买', '模拟支付']) await panel(page).getByText(text, { exact: true }).click()
  await expect(panel(page).getByText(/支付成功/)).toBeVisible()
  await panel(page).getByText('返回列表').click()
  await expect(panel(page)).toHaveCount(0)
  expect(errors).toEqual([])
  await page.getByTitle('退出登录').click()
  await panel(page)
    .getByRole('button', { name: /^退\s*出$/ })
    .click()
  await expect(page.getByText('欢迎登录')).toBeVisible()
})
async function carGenerator(page: Page, project: string) {
  await page.goto('/')
  await enter(page)
  const main = await view(page, '/deve/generator/creater')
  await main.getByPlaceholder('表名', { exact: true }).fill('test_car')
  await main.getByRole('button', { name: /^查\s*询$/ }).click()
  const row = main
    .locator('tbody tr')
    .filter({ has: page.getByText('test_car', { exact: true }) })
    .first()
  await rowAction(page, row, '生成代码')
  const dialog = panel(page)
  await expect(dialog.getByPlaceholder('模块名', { exact: true })).toBeVisible()
  for (const [label, value] of Object.entries({
    模块名: 'gentest',
    子模块名: 'carinfo',
    代码标题: 'CarUI',
    标题简介: 'Car',
    作者: 'Test',
    包路径: 'org.opsli.modulars',
  }))
    await dialog.getByPlaceholder(label, { exact: true }).fill(value)
  await dialog.locator('.ant-select,.arco-select').first().click()
  const label = project === 'arco' ? 'ReactArcoDesign' : 'ReactAntDesign'
  await page
    .locator('.ant-select-item-option:visible,.arco-select-option:visible')
    .filter({ hasText: label })
    .first()
    .click()
  return { row, dialog, label }
}

test('生成历史跨页对比、失败重试和交换版本', async ({ page }, info) => {
  const path = '/deve/generator/creater'
  const generatorCalls: string[] = []
  const gap = 'keep\n'.repeat(45)
  const source = (base: boolean) =>
    gap + (base ? 'oldValue' : 'newValue') + '\n' + gap + (base ? 'before' : 'after')
  let fail = true
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  await page.route('**/opsli-boot/**', async (route) => {
    const url = new URL(route.request().url())
    const action = url.pathname.split('/').pop()!
    const id = url.searchParams.get('id')
    const base = id === '11'
    if (url.pathname.includes('/generator/logs/')) generatorCalls.push(action)
    if (action === 'revision' && base && fail) {
      fail = false
      return route.fulfill({ json: { code: 50148, msg: '找不到此生成版本' } })
    }
    const data: Record<string, unknown> = {
      getInfo: { ...testUser, perms: [...testUser.perms, 'dev_generator_select', 'dev_generator_create'] },
      findMenuTree: [
        ...testMenus,
        { path, title: '代码生成器', component: 'views/modules/generator/table/index' },
      ],
      findPage: { total: 1, rows: [{ id: 'car', tableName: 'test_car', tableType: '0' }] },
      getDictListByCode: [],
      unread: 0,
      history: Array.from({ length: url.searchParams.get('before') === '2' ? 1 : 11 }, (_, i) => ({
        id: String(url.searchParams.get('before') === '2' ? 1 : 11 - i),
        title: '汽车',
        fileCount: 2,
        createdAt: '2026-12-18',
      })),
      revision: {
        options: { codeTitle: '汽车', foreignKey: base ? 'old_id' : 'car_id' },
        files: [
          { path: 'src/page.ts', content: source(base) },
          { path: base ? 'a/extra.ts' : 'b/extra.ts', content: base ? 'baseOnly' : 'targetOnly' },
        ],
      },
    }
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  await page.goto('/#' + path)
  const row = page.locator('tbody tr').filter({ hasText: 'test_car' }).first()
  await expect(row.locator('input[type=checkbox]')).toHaveCount(1)
  await expect(page.getByText('批量生成', { exact: true })).toBeVisible()
  await expect(page.getByText('批量删除', { exact: true })).toHaveCount(0)
  await rowAction(page, row, '生成历史')
  const dialog = panel(page)
  const first = dialog.locator('.gen-history-row').first()
  await first.getByText('设为基准').click()
  await expect(first.getByText('与基准对比')).toHaveCount(0)
  await dialog.getByText('下一页', { exact: true }).click()
  await expect(first).toContainText('#1 ·')
  await first.getByText('与基准对比').click()
  await expect(dialog.locator('.gp-view')).toHaveCount(0)
  await dialog.getByText('重新加载').click()
  await expect(dialog).toContainText('#11 → #1')
  const diff = dialog.getByLabel('基准与目标代码差异')
  await expect(diff.locator('.gp-remove').first()).toContainText('oldValue')
  await expect(diff.locator('.gp-add').first()).toContainText('newValue')
  await expect(dialog.locator('.gp-tools')).toContainText('变更 1 · 仅目标 1 · 仅基准 1 · 相同 0')
  await expect(diff.locator('.gp-remove').first()).toBeInViewport()
  await dialog.getByLabel('下一处差异').click()
  await expect(diff.locator('.gp-add').last()).toBeInViewport()
  await expect(dialog.getByLabel('下一处差异')).toBeDisabled()
  await dialog.getByLabel('上一处差异').click()
  await expect(diff.locator('.gp-remove').first()).toBeInViewport()
  await dialog.getByText('看源码').click()
  await expect(dialog.getByLabel('生成源码', { exact: true })).toHaveText(source(false))
  await dialog.getByText('参数对比').click()
  await expect(dialog.locator('dd')).toHaveText('old_id → car_id')
  await dialog.getByText('交换版本').click()
  await expect(diff.locator('.gp-add').first()).toContainText('oldValue')
  await page.setViewportSize({ width: 375, height: 667 })
  await dialog.getByLabel('查看文件').selectOption('1')
  await expect(dialog.getByLabel('生成源码', { exact: true })).toHaveText('baseOnly')
  await dialog.getByLabel('查看文件').selectOption('2')
  await expect(dialog.getByLabel('生成源码', { exact: true })).toHaveText('targetOnly')
  await expect(dialog.getByText('查看目标版本')).toBeInViewport()
  await dialog.getByText('查看目标版本').click()
  await expect(dialog).toContainText('版本 #11')
  await expect(dialog.getByText('载入参数')).toBeVisible()
  await dialog.getByText('返回历史').click()
  await expect(first).toContainText('#1 ·')
  await dialog.getByText('取消基准').click()
  await expect(first.getByText('设为基准')).toBeVisible()
  expect(generatorCalls).toContain('revision')
  expect(generatorCalls.every((action) => ['history', 'revision'].includes(action))).toBe(true)
})

test('跨页选表保持顺序，同页生成和批量删除始终独立', async ({ page }, info) => {
  const path = '/deve/generator/creater'
  const longName = 'demo_' + 'a'.repeat(59)
  const pages = Array.from({ length: 12 }, (_, i) => ({
    id: String(i + 1),
    tableName: i === 2 ? longName : 'demo_' + (i + 1),
    tableType: '0',
  }))
  let readOnly = false
  const calls: string[] = []
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  await page.route('**/opsli-boot/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const action = url.pathname.split('/').pop()!
    const start = (Number(url.searchParams.get('pageNo')) - 1) * 10
    if (url.pathname.includes('/generator/')) calls.push(action)
    const data: Record<string, unknown> = {
      getInfo: {
        ...testUser,
        perms: readOnly
          ? [...testUser.perms, 'dev_generator_select']
          : [...testUser.perms, 'dev_generator_select', 'dev_generator_create', 'dev_generator_delete'],
      },
      findMenuTree: [
        ...testMenus,
        { path, title: '代码生成器', component: 'views/modules/generator/table/index' },
      ],
      findPage: url.pathname.includes('/generator/table/')
        ? { total: pages.length, rows: pages.slice(start, start + 10) }
        : { total: 0, rows: [] },
      getDictListByCode: [],
      list: [],
      unread: 0,
    }
    if (action === 'batchDefaults') {
      const tables = request.postDataJSON().tables
      data.batchDefaults = tables.map(({ id }: { id: string }) => ({ tableId: id }))
    }
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  await page.goto('/#' + path)
  const main = page.locator('main.content > div[data-route="' + path + '"]:visible')
  const check = (name: string) =>
    main
      .locator('tbody tr')
      .filter({ has: page.getByText(name, { exact: true }) })
      .first()
  const toggle = (name: string) =>
    check(name).locator('.arco-checkbox:visible,.ant-checkbox-wrapper:visible').first().click()
  const tray = main.getByRole('region', { name: '跨页选表' })
  const remove = (name: string) => tray.getByRole('button', { name: '移除 ' + name, exact: true })
  const del = main.getByRole('button', { name: /批量删除/ })
  await toggle('demo_1')
  await toggle('demo_2')
  await main.getByText('批量生成', { exact: true }).click()
  await expect(panel(page).getByText('公共参数', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(del).toContainText('2')
  await main.getByText('跨页选表', { exact: true }).click()
  await expect(del).toHaveCount(0)
  await expect(remove('demo_1')).toBeVisible()
  const go = (n: string) => main.locator('footer').getByText(n, { exact: true }).first().click()
  await go('2')
  await toggle('demo_11')
  await expect(remove('demo_11')).toHaveText('3. demo_11')
  await remove('demo_2').click()
  await go('1')
  await expect(check('demo_1').locator('input[type=checkbox]').first()).toBeChecked()
  await expect(check('demo_2').locator('input[type=checkbox]').first()).not.toBeChecked()
  if (process.env.OPSLI_SHOTS)
    await page.screenshot({ path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-selection.png' })
  await tray.getByText('批量生成', { exact: true }).click()
  await expect(panel(page).getByText('公共参数', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(remove('demo_11')).toBeVisible()
  await tray.getByText('退出选表').click()
  await expect(del).toBeDisabled()
  await expect(check('demo_1').locator('input[type=checkbox]').first()).not.toBeChecked()
  await page.setViewportSize({ width: 375, height: 667 })
  await main.getByText('列表操作').click()
  await page.getByText('跨页选表', { exact: true }).filter({ visible: true }).click()
  await toggle('demo_1')
  await toggle(longName)
  await expect(remove(longName)).toBeVisible()
  await expect(tray.getByText('批量生成', { exact: true })).toBeEnabled()
  await expect.poll(() => tray.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(90)
  expect(await tray.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  if (process.env.OPSLI_SHOTS)
    await tray.screenshot({
      animations: 'disabled',
      path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-mobile.png',
    })
  await tray.getByRole('button', { name: /^清\s*空$/ }).click()
  await expect(tray.getByText('批量生成', { exact: true })).toBeDisabled()
  await expect(tray.getByText('退出选表')).toBeInViewport()
  expect(await tray.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  expect(calls.filter((method) => method === 'batchDefaults')).toHaveLength(2)
  readOnly = true
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.reload()
  await toggle('demo_1')
  await toggle('demo_2')
  await expect(main.getByText('批量检测', { exact: true })).toBeEnabled()
  await expect(main.getByText('批量生成', { exact: true })).toHaveCount(0)
  await expect(main.getByText('批量同步', { exact: true })).toHaveCount(0)
  await expect(main.getByText('生成方案', { exact: true })).toHaveCount(0)
  await expect(del).toHaveCount(0)
  expect(calls.some((method) => /delete|getByTableId/i.test(method))).toBe(false)
})

test('生成方案只读检测、异常筛选、完整报告和返回位置', async ({ page }, info) => {
  const path = '/deve/generator/creater'
  const tables = ['demo_ok', 'demo_diff', 'demo_missing', 'demo_old'].map((tableName, i) => ({
    id: String(i + 1),
    tableName,
  }))
  const plans = Array.from({ length: 6 }, (_, i) => ({
    id: String(i + 1),
    name: '车辆方案' + (i + 1),
    version: 1,
    config: { moduleName: 'car', tableType: '0', tables },
  }))
  const actions: string[] = []
  let round = 0
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  await page.route('**/opsli-boot/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url())
    const action = url.pathname.split('/').pop()!
    if (url.pathname.includes('/generator/')) actions.push(action)
    const data: Record<string, unknown> = {
      getInfo: { ...testUser, perms: [...testUser.perms, 'dev_generator_select', 'dev_generator_create'] },
      findMenuTree: [
        ...testMenus,
        { path, title: '代码生成器', component: 'views/modules/generator/table/index' },
      ],
      findPage: url.pathname.includes('/generator/table/')
        ? { total: 1, rows: [{ ...tables[0], tableType: '0' }] }
        : { total: 0, rows: [] },
      inspect: {
        tableName: tables[0].tableName,
        exists: true,
        configuredCount: 1,
        actualCount: 1,
        differences: [],
      },
      getDictListByCode: [],
      unread: 0,
      list: url.pathname.endsWith('/plans/list') ? plans : [],
    }
    if (action === 'inspectBatch' && request.postDataJSON().ids.length === 1) {
      expect(request.postDataJSON()).toEqual({ ids: ['1'], archive: true })
      data.inspectBatch = [{ id: '1', report: data.inspect, archived: true }]
    } else if (action === 'inspectBatch') {
      expect(request.postDataJSON()).toEqual({ ids: ['1', '2', '3', '4'], archive: true })
      round++
      data.inspectBatch =
        round === 3
          ? []
          : tables.map(({ id, tableName }) => ({
              id,
              report: {
                tableName: round === 1 && id === '4' ? 'demo_renamed' : tableName,
                exists: round !== 1 || id !== '3',
                configuredCount: 9,
                actualCount: 9,
                differences:
                  round === 1 && id === '2'
                    ? Array.from({ length: 9 }, (_, i) => ({ field: 'field_' + i, reason: '长度不同' }))
                    : [],
              },
            }))
    }
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  const main = await view(page, path)
  const dialog = panel(page)
  await rowAction(page, main.locator('tbody tr').filter({ hasText: 'demo_ok' }).first(), '结构检测')
  await expect(dialog.getByText(/已检测字段一致/)).toBeVisible()
  await expect(dialog.getByText('仅看异常')).toHaveCount(0)
  const [single] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: '导出报告' }).click(),
  ])
  expect(readFileSync(await single.path(), 'utf8')).toContain('## demo_ok · 一致')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await main.getByText('生成方案', { exact: true }).click()
  const input = dialog.getByPlaceholder('搜索方案、模块或表名')
  await input.fill('车辆')
  await dialog.getByText('下一页', { exact: true }).click()
  const inspect = dialog.getByRole('button', { name: '结构检测', exact: true })
  await inspect.click()
  const entries = dialog.locator('.gen-inspected button')
  await expect(entries).toHaveCount(4)
  await expect(dialog.getByText('一致 1 · 差异 1 · 缺表 1 · 失败 1')).toBeVisible()
  const filter = dialog.getByRole('checkbox', { name: '仅看异常' })
  await filter.check()
  await expect(entries).toHaveCount(3)
  await expect(entries.first()).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.locator('.gen-difference')).toHaveCount(8)
  const save = dialog.getByRole('button', { name: '导出全部报告', exact: true })
  const [file] = await Promise.all([page.waitForEvent('download'), save.click()])
  expect(file.suggestedFilename()).toMatch(/^opsli-inspection-\d+\.md$/)
  const content = readFileSync(await file.path(), 'utf8')
  expect(content).toContain('生成方案 · 车辆方案6')
  expect(content).toContain('demo_ok · 一致')
  expect(content).toContain('field_8')
  expect(content).not.toContain('demo_renamed')
  await dialog.getByText('下一页', { exact: true }).click()
  await expect(dialog.getByText('field_8')).toBeVisible()
  await entries.last().click()
  await expect(dialog.getByRole('alert')).toContainText('表名已变更')
  await page.setViewportSize({ width: 375, height: 810 })
  const checkWidth = async () => {
    await expect
      .poll(() =>
        dialog.locator('.drawer-content').evaluate((el) => {
          const rect = el.getBoundingClientRect()
          return Math.max(-rect.left, rect.right - window.innerWidth, el.scrollWidth - el.clientWidth)
        }),
      )
      .toBeLessThanOrEqual(1)
  }
  await checkWidth()
  await dialog.getByText('重新检测').click()
  await expect(dialog.getByText('所有表的已检测字段均一致')).toBeVisible()
  await filter.uncheck()
  await expect(entries).toHaveCount(4)
  await dialog.getByText('重新检测').click()
  await expect(dialog.getByText('检测结果不完整，请重新检测')).toBeVisible()
  await expect(save).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(input).toHaveValue('车辆')
  await expect(dialog.getByText('车辆方案6')).toBeVisible()
  await expect(inspect).toBeFocused()
  await checkWidth()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(actions.filter((a) => a !== 'findPage')).toEqual([
    'inspectBatch',
    'list',
    'inspectBatch',
    'inspectBatch',
    'inspectBatch',
  ])
})

test('检测历史对比和批量同步的拦截、脚本、取消及部分完成', async ({ page }, info) => {
  const path = '/deve/generator/creater'
  const rows = ['orders', 'items', 'notes'].map((tableName, i) => ({
    id: String(i + 1),
    tableName,
    tableType: '0',
  }))
  let blocked = true,
    writes = 0,
    expired = false
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  await page.route('**/opsli-boot/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url()),
      action = url.pathname.split('/').pop()!
    const id = url.searchParams.get('id')
    const data: Record<string, unknown> = {
      getInfo: { ...testUser, perms: [...testUser.perms, 'dev_generator_select', 'dev_generator_sync'] },
      findMenuTree: [
        ...testMenus,
        { path, title: '代码生成器', component: 'views/modules/generator/table/index' },
      ],
      findPage: { total: 3, rows },
      getDictListByCode: [],
      unread: 0,
      list: [],
      inspectionHistory: Array.from({ length: url.searchParams.has('before') ? 1 : 11 }, (_, i) => {
        const n = url.searchParams.has('before') ? 1 : 11 - i
        return {
          id: String(n),
          tableName: 'orders',
          createdAt: '检测 ' + n,
          exists: true,
          differenceCount: n === 1 ? 1 : 0,
        }
      }),
      inspectionSnapshot: {
        report: { tableName: 'orders', exists: true, configuredCount: 1, actualCount: 1, differences: [] },
        fields: [
          {
            field: 'note',
            configured: 'int',
            actual: id === '1' ? 'bigint' : 'int',
            reason: id === '1' ? '类型变化' : '',
          },
        ],
      },
      syncBatchPreview: rows.map(({ id, tableName }, i) =>
        blocked && i === 1
          ? { id, error: '不允许删除字段' }
          : {
              id,
              plan: {
                tableName,
                operation: ['add', 'create', 'unchanged'][i],
                fingerprint: 'fp' + id,
                columns: i === 2 ? [] : ['note int NULL'],
              },
            },
      ),
      syncScript:
        'ALTER TABLE `orders` ADD COLUMN `note` int NULL;\nCREATE TABLE `items` (`note` int NULL);\n',
      syncBatch: rows.map(({ id }, i) => ({
        id,
        status: ['success', 'failed', 'skipped'][i],
        message: ['同步成功', '状态冲突', '未执行'][i],
      })),
    }
    if (action === 'syncBatch' || action === 'syncScript') {
      expect(req.postDataJSON().tables).toEqual(
        rows.map(({ id, tableName }) => ({ id, tableName, fingerprint: 'fp' + id })),
      )
      if (action === 'syncBatch') writes++
      if (expired) return route.fulfill({ json: { code: 50103, msg: '预览过期' } })
    }
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  const main = await view(page, path)
  const dialog = panel(page)
  await rowAction(page, main.locator('tbody tr').filter({ hasText: 'orders' }).first(), '检测历史')
  await dialog.getByText('下一页', { exact: true }).click()
  await expect(dialog.getByText(/当前 · 检测 1 ·/)).toBeVisible()
  await dialog.getByText('设为对比基准').click()
  await dialog.getByText('上一页', { exact: true }).click()
  await expect(dialog.getByText('差异已消除')).toBeVisible()
  await expect(dialog.getByText('bigint → int')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await main.getByText('跨页选表', { exact: true }).click()
  for (const row of rows)
    await main
      .locator('tbody tr')
      .filter({ hasText: row.tableName })
      .first()
      .locator('.arco-checkbox:visible,.ant-checkbox-wrapper:visible')
      .first()
      .click()
  const tray = main.getByRole('region', { name: '跨页选表' })
  await tray.getByText('批量同步').click()
  const sync = dialog.getByRole('button', { name: '确认批量同步' })
  const download = dialog.getByRole('button', { name: '导出 SQL' })
  await expect(dialog.getByText('不允许删除字段')).toBeVisible()
  await expect(sync).toBeDisabled()
  await expect(download).toBeDisabled()
  blocked = false
  await dialog.getByRole('button', { name: '重新预览' }).click()
  await expect(sync).toBeEnabled()
  await page.setViewportSize({ width: 375, height: 812 })
  await expect
    .poll(() =>
      dialog
        .locator('.drawer-content')
        .evaluate((el) => Math.max(-el.getBoundingClientRect().left, el.scrollWidth - el.clientWidth)),
    )
    .toBeLessThanOrEqual(1)
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()])
  expect(file.suggestedFilename()).toMatch(/\.sql$/)
  expect(readFileSync(await file.path(), 'utf8')).toContain('ALTER TABLE')
  await sync.click()
  await page
    .getByRole('button', { name: /^取\s*消$/ })
    .last()
    .click()
  expect(writes).toBe(0)
  expired = true
  await download.click()
  await expect(dialog.getByText(/预览过期/)).toBeVisible()
  await expect(sync).toBeDisabled()
  expired = false
  await dialog.getByRole('button', { name: '重新预览' }).click()
  await sync.click()
  await page
    .getByRole('button', { name: /^确\s*认$/ })
    .last()
    .click()
  await expect(dialog.getByText('成功 1 · 失败 1 · 未执行 1')).toBeVisible()
  await expect(dialog.getByText('状态冲突')).toBeVisible()
  await expect(sync).toHaveCount(0)
  expect(writes).toBe(1)
})

test('生成器结构检测、个人预设与跨表批量下载', async ({ page }, info) => {
  test.skip(
    process.env.OPSLI_ISOLATED !== 'yes' ||
      process.env.OPSLI_BATCH !== 'yes' ||
      !/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.OPSLI_BACKEND || ''),
    '需要隔离库中的汽车和保养样例',
  )
  await page.goto('/')
  await page
    .locator('.quick-accounts')
    .getByRole('button', { name: /系统管理员/ })
    .click()
  await expect(page.locator('.shell')).toBeVisible({ timeout: 15000 })
  const main = await view(page, '/deve/generator/creater')
  const row = (name: string) =>
    main
      .locator('tbody tr')
      .filter({ has: page.getByText(name, { exact: true }) })
      .first()
  const searchTable = async (name: string) => {
    await main.getByPlaceholder('表名', { exact: true }).fill(name)
    await main.getByRole('button', { name: /^查\s*询$/ }).click()
    await expect(row(name)).toBeVisible()
  }
  const car = row('test_car')
  const dialog = panel(page)
  await searchTable('test_maintenance')
  await row('test_maintenance')
    .locator('.arco-checkbox:visible,.ant-checkbox-wrapper:visible')
    .first()
    .click()
  await main.getByText('跨页选表', { exact: true }).click()
  await searchTable('test_car')
  await rowAction(page, car, '结构检测')
  await expect(dialog).toContainText(/已检测字段一致|项差异/)
  await dialog.getByText('重新检测').click()
  await expect(dialog).toContainText(/已检测字段一致|项差异/)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await car.locator('.arco-checkbox:visible,.ant-checkbox-wrapper:visible').first().click()
  const tray = main.getByRole('region', { name: '跨页选表' })
  await expect(tray).toContainText('1. test_maintenance')
  await expect(tray).toContainText('2. test_car')
  const inspect = page.waitForResponse((r) => r.url().endsWith('/generator/table/inspectBatch'))
  await tray.getByText('批量检测').click()
  const checked = await inspect
  const inspection = (await checked.json()).data
  expect(inspection.map((item: { report: { tableName: string } }) => item.report.tableName)).toEqual([
    'test_maintenance',
    'test_car',
  ])
  await expect(dialog.locator('.gen-inspected button')).toHaveCount(2)
  await dialog.locator('.gen-inspected button').last().click()
  await expect(dialog.locator('.gen-inspected button').last()).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByText('重新检测').click()
  await expect(dialog.locator('.gen-inspected button')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  const initial = page.waitForResponse((r) => r.url().endsWith('/generator/logs/batchDefaults'))
  await tray.getByText('批量生成', { exact: true }).click()
  const defaults = await initial
  const chosen = defaults.request().postDataJSON().tables
  expect(chosen.map((item: { tableName: string }) => item.tableName)).toEqual([
    'test_maintenance',
    'test_car',
  ])
  const preset = '批量' + info.project.name + Date.now()
  for (const [label, value] of Object.entries({
    包路径: 'org.opsli.modulars',
    模块名: 'batchtest',
    作者: 'Tester',
  }))
    await dialog.getByPlaceholder(label, { exact: true }).fill(value)
  await dialog.locator('.ant-select,.arco-select').first().click()
  await page
    .locator('.ant-select-item-option:visible,.arco-select-option:visible')
    .filter({ hasText: info.project.name === 'arco' ? 'ReactArcoDesign' : 'ReactAntDesign' })
    .first()
    .click()
  await dialog.getByText('存为预设').click()
  await dialog.getByPlaceholder('预设名称').fill(preset)
  await dialog.getByText('保存预设').click()
  await dialog.getByLabel('个人生成预设').selectOption({ label: preset })
  await dialog.getByPlaceholder('作者').fill('Another')
  await dialog.getByText('应用预设').click()
  await expect(dialog.getByPlaceholder('作者')).toHaveValue('Tester')
  await dialog.getByText('下一步').click()
  const picker = dialog.getByLabel('切换表')
  for (const i of ['0', '1']) {
    await picker.selectOption(i)
    await dialog.getByPlaceholder('子模块名').fill('same')
  }
  await dialog.getByText('预览全部').click()
  await expect(dialog).toContainText('子模块名重复')
  await dialog.getByPlaceholder('子模块名').fill('other')
  const planName = '车队' + info.project.name + Date.now()
  await dialog.getByText('存为方案').click()
  await dialog.getByPlaceholder('方案名称').fill(planName)
  const saving = page.waitForResponse((r) => r.url().endsWith('/generator/plans/save'))
  await dialog.getByText('保存方案').click()
  const plan = (await (await saving).json()).data
  expect(plan).toMatchObject({ version: 0, name: planName })
  expect(plan.config.tables.map((t: { subModuleName: string }) => t.subModuleName)).toEqual([
    'same',
    'other',
  ])
  expect(plan.config.tables[0]).not.toHaveProperty('version')
  await expect(dialog.getByText('管理方案')).toBeVisible()
  const previewResponse = page.waitForResponse((r) => r.url().endsWith('/generator/logs/previewBatch'))
  await dialog.getByText('预览全部').click()
  const response = await previewResponse
  const headers = { 'T-Authorization': (await response.request().headerValue('t-authorization'))! }
  const api = new URL('.', response.url()).href
  const { tables } = response.request().postDataJSON()
  const outdated = await page.request.post(api + 'batchDefaults', {
    headers,
    data: { tables: [chosen[0], { ...chosen[1], tableName: 'previous_name' }] },
  })
  expect((await outdated.json()).code).toBe(50171)
  const duplicate = await page.request.post(api + 'batchDefaults', {
    headers,
    data: { tables: [chosen[0], chosen[0]] },
  })
  expect((await duplicate.json()).code).toBe(50170)
  const selections = (await response.json()).data.map((p: { stamp: string; fingerprint: string }) => ({
    stamp: p.stamp,
    fingerprint: p.fingerprint,
    selected: '0',
  }))
  const rejected = await page.request.post(api + 'createBatch', {
    headers,
    data: { tables, selections: [selections[0], { ...selections[1], fingerprint: 'stale' }] },
  })
  expect((await rejected.json()).code).toBe(50145)
  const empty = await page.request.post(api + 'createBatch', {
    headers,
    data: { tables, selections: selections.map((s: object) => ({ ...s, selected: '', skip: true })) },
  })
  expect((await empty.json()).code).toBe(50166)
  await expect(dialog.locator('.gp-view')).toBeVisible({ timeout: 12000 })
  const first = dialog.locator('.gp-files input').first()
  await first.uncheck()
  await picker.selectOption('1')
  await expect(first).toBeChecked()
  await picker.selectOption('0')
  await expect(first).not.toBeChecked()
  await dialog.getByText('上一步', { exact: true }).click()
  await expect(dialog.getByPlaceholder('子模块名')).toHaveValue('same')
  await dialog.getByText('预览全部').click()
  await expect(dialog.locator('.gp-view')).toBeVisible()
  await expect(first).not.toBeChecked()
  await first.check()
  await page.setViewportSize({ width: 375, height: 667 })
  await expect(dialog.getByText('下载 ZIP')).toBeInViewport()
  await page.setViewportSize({ width: 1440, height: 900 })
  const downloaded = page.waitForEvent('download', { timeout: 12000 })
  await dialog.getByText('下载 ZIP').click()
  const file = await downloaded
  if (process.env.OPSLI_GENERATED_OUTPUT)
    await file.saveAs(process.env.OPSLI_GENERATED_OUTPUT + '/' + info.project.name + '-batch.zip')
  await expect(dialog).toHaveCount(0)
  await expect(tray).toHaveCount(0)
  await expect(main.getByRole('button', { name: /批量删除/ })).toBeDisabled()
  const state = async (tableId: string) => {
    const get = async (action: string) =>
      (await (await page.request.get(api + action, { headers, params: { tableId } })).json()).data
    return { log: await get('getByTableId'), history: await get('history') }
  }
  const saved = await Promise.all(tables.map((t: { tableId: string }) => state(t.tableId)))
  const stale = tables.map((t: { tableId: string }, i: number) => ({
    ...t,
    id: saved[i].log.id,
    version: saved[i].log.version - (i === 1 ? (saved[i].log.version ? 1 : -1) : 0),
  }))
  const staleResult = await page.request.post(api + 'previewBatch', { headers, data: { tables: stale } })
  const staleSelections = (await staleResult.json()).data.map(
    (p: { stamp: string; fingerprint: string }) => ({
      stamp: p.stamp,
      fingerprint: p.fingerprint,
      selected: '0',
    }),
  )
  const conflict = await page.request.post(api + 'createBatch', {
    headers,
    data: { tables: stale, selections: staleSelections },
  })
  expect((await conflict.json()).code).toBe(10107)
  const skippedConflict = await page.request.post(api + 'createBatch', {
    headers,
    data: {
      tables: stale,
      selections: [staleSelections[0], { ...staleSelections[1], selected: '', skip: true }],
    },
  })
  expect((await skippedConflict.json()).code).toBe(10107)
  expect(await state(tables[0].tableId)).toEqual(saved[0])
  expect(await state(tables[1].tableId)).toEqual(saved[1])
  const planApi = new URL('../plans/', api).href
  const savePlan = async (data: object) =>
    await (await page.request.post(planApi + 'save', { headers, data })).json()
  expect((await savePlan({ name: planName, config: plan.config })).code).toBe(50173)
  const invalid = await page.request.post(checked.url(), {
    headers,
    data: { ids: [tables[0].tableId, tables[0].tableId] },
  })
  expect((await invalid.json()).code).toBe(50174)
  const mixed = await page.request.post(checked.url(), {
    headers,
    data: { ids: ['999999999999999999', tables[1].tableId] },
  })
  const mixedRows = (await mixed.json()).data
  expect(mixedRows[0].error).toBeTruthy()
  expect(mixedRows[1].report.tableName).toBe('test_car')
  await main.getByText('生成方案', { exact: true }).click()
  await dialog.getByPlaceholder('搜索方案、模块或表名').fill(planName)
  await dialog.getByText('载入方案').click()
  await expect(dialog.getByPlaceholder('模块名', { exact: true })).toHaveValue('batchtest')
  await dialog.getByText('下一步').click()
  await expect(dialog.getByPlaceholder('子模块名')).toHaveValue('same')
  await dialog.getByText('管理方案').click()
  await dialog.getByPlaceholder('方案名称').fill(planName + '改')
  await dialog.getByText('更新方案').click()
  await page
    .getByRole('button', { name: /^确\s*认$/ })
    .last()
    .click()
  await expect(dialog.getByText('管理方案')).toBeVisible()
  expect((await savePlan(plan)).code).toBe(10107)
  expect(
    (
      await (
        await page.request.post(planApi + 'delete', { headers, params: { id: plan.id, version: 0 } })
      ).json()
    ).code,
  ).toBe(10107)
  // 更新后可以直接关闭，重新载入校验改名结果及参数。
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await main.getByText('生成方案', { exact: true }).click()
  await dialog.getByPlaceholder('搜索方案、模块或表名').fill(planName + '改')
  await dialog.getByText('载入方案').click()
  await dialog.getByText('下一步').click()
  await dialog.getByText('预览全部').click()
  await dialog.getByText('整批增量').click()
  await expect(dialog.locator('.gen-count')).toContainText('共选 0 个文件')
  await dialog.getByText('下载 ZIP').click()
  await expect(dialog).toContainText('不会生成空包')
  await dialog.getByRole('button', { name: '恢复全选' }).click()
  await expect(dialog.locator('.gen-count')).toContainText('共选 20 个文件')
  await dialog.getByText('上一步', { exact: true }).click()
  await picker.selectOption('0')
  await dialog.getByPlaceholder('代码标题', { exact: true }).fill('保养增量' + Date.now())
  await dialog.getByText('预览全部').click()
  await dialog.getByText('整批增量').click()
  await expect(dialog.locator('.gen-count')).toContainText('跳过 1 张')
  const deltaCount = await dialog.locator('.gp-files input:checked').count()
  expect(deltaCount).toBeGreaterThan(0)
  expect(deltaCount).toBeLessThan(10)
  const deltaFile = page.waitForEvent('download')
  await dialog.getByText('下载 ZIP').click()
  const deltaZip = await deltaFile
  if (process.env.OPSLI_GENERATED_OUTPUT)
    await deltaZip.saveAs(process.env.OPSLI_GENERATED_OUTPUT + '/' + info.project.name + '-delta.zip')
  await expect(dialog).toHaveCount(0)
  const changed = await state(tables[0].tableId)
  expect(changed.history[0].fileCount).toBe(deltaCount)
  expect(await state(tables[1].tableId)).toEqual(saved[1])
  const repeated = await page.request.post(api + 'preview', {
    headers,
    params: {
      ...tables[0],
      id: changed.log.id,
      version: changed.log.version,
      codeTitle: changed.log.codeTitle,
    },
  })
  expect((await repeated.json()).data.changes).toEqual(Array(10).fill('SAME'))
  await main.getByText('生成方案', { exact: true }).click()
  await dialog.getByPlaceholder('搜索方案、模块或表名').fill(planName + '改')
  await dialog.getByText('删除方案').click()
  await page
    .getByRole('button', { name: /^确\s*认$/ })
    .last()
    .click()
  await expect(dialog).toContainText('未找到匹配的方案')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await rowAction(page, car, '生成代码')
  await dialog.getByLabel('个人生成预设').selectOption({ label: preset })
  await dialog.getByText('应用预设').click()
  await expect(dialog.getByPlaceholder('模块名', { exact: true })).toHaveValue('batchtest')
  const presetApi = new URL('../presets/', api).href
  const presets = async () =>
    (await (await page.request.get(presetApi + 'list', { headers, params: { tableType: '0' } })).json())
      .data
  const item = (await presets()).find((v: { name: string }) => v.name === preset)
  expect(item.version).toBe(0)
  const savePreset = async (data: object) =>
    (await (await page.request.post(presetApi + 'save', { headers, data })).json()).code
  expect(await savePreset({ ...item, id: null, version: null })).toBe(50163)
  expect(await savePreset({ ...item, authorName: 'Updated' })).toBe(0)
  expect(await savePreset(item)).toBe(10107)
  const remove = async (version: number) =>
    (
      await (
        await page.request.post(presetApi + 'delete', {
          headers,
          params: { tableType: '0', id: item.id, version },
        })
      ).json()
    ).code
  expect(await remove(0)).toBe(10107)
  expect(await remove(1)).toBe(0)
  expect((await presets()).some((v: { id: string }) => v.id === item.id)).toBe(false)
  await dialog.getByText('下一步').click()
  await dialog.getByText('仅选增量').click()
  await expect(dialog.locator('.gp-files input:checked')).toHaveCount(0)
  await dialog.getByText('全选', { exact: true }).click()
  await expect(dialog.locator('.gp-files input:checked')).toHaveCount(10)
})

test('主子表生成与历史回溯', async ({ page }, info) => {
  test.skip(!writes || !process.env.OPSLI_RELATION, '需要隔离库 test_maintenance')
  const { row, dialog } = await carGenerator(page, info.project.name)
  await dialog.getByText('配置主子表').click()
  await dialog.getByPlaceholder('搜索已导入的子表').fill('test_maintenance')
  const child = dialog.getByLabel('子表', { exact: true })
  await expect(child.locator('option').filter({ hasText: 'test_maintenance' })).toHaveCount(1)
  await child.selectOption(process.env.OPSLI_RELATION!)
  await dialog.getByLabel('子表关联字段').selectOption('car_id')
  if (process.env.OPSLI_SHOTS)
    await page.screenshot({ path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-relation.png' })
  await dialog.getByText('确认关联').click()
  await dialog.getByText('下一步').click()
  await expect(dialog.locator('.gp-files input:checked')).toHaveCount(17)
  await dialog.getByText('TestMaintenanceRestController.java', { exact: true }).click()
  await expect(dialog.getByLabel('生成源码', { exact: true })).toContainText('requireDetail')
  const file = page.waitForEvent('download', { timeout: 12000 })
  await dialog.getByRole('button', { name: '生成代码' }).click()
  const zip = await file
  if (process.env.OPSLI_GENERATED_OUTPUT)
    await zip.saveAs(process.env.OPSLI_GENERATED_OUTPUT + '/' + info.project.name + '-relation.zip')
  await expect(dialog).toHaveCount(0)
  await rowAction(page, row, '生成历史')
  const first = dialog.locator('.gen-history-row').first()
  await expect(first).toContainText('17 个文件')
  await expect(first.getByText('查看版本')).toBeInViewport()
  const latest = await first.locator('strong').innerText()
  if (await dialog.getByText('下一页', { exact: true }).isVisible()) {
    await dialog.getByText('下一页', { exact: true }).click()
    await expect(first.locator('strong')).not.toHaveText(latest)
    await dialog.getByText('上一页', { exact: true }).click()
    await expect(first.locator('strong')).toHaveText(latest)
  }
  if (process.env.OPSLI_SHOTS) {
    await expect(page.locator('.toast:visible')).toHaveCount(0, { timeout: 8000 })
    await page.screenshot({
      animations: 'disabled',
      path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-history.png',
    })
  }
  await page.setViewportSize({ width: 375, height: 667 })
  await expect(first.getByText('查看版本')).toBeInViewport()
  await expect(first.getByText('下载原版')).toBeInViewport()
  await page.setViewportSize({ width: 1440, height: 900 })
  const reading = page.waitForResponse((r) => r.url().includes('/generator/logs/revision?'))
  await first.getByText('查看版本').click()
  const viewed = await reading
  const snapshot = (await viewed.json()).data
  expect(snapshot.options.foreignKey).toBe('car_id')
  const wrong = new URL(viewed.url())
  wrong.searchParams.set('tableId', process.env.OPSLI_RELATION!)
  const scopeHeaders = { 'T-Authorization': (await viewed.request().headerValue('t-authorization'))! }
  expect((await (await page.request.get(wrong.href, { headers: scopeHeaders })).json()).code).toBe(50148)
  await expect(dialog.locator('.gp-files button')).toHaveCount(17)
  const old = page.waitForEvent('download', { timeout: 12000 })
  await dialog.getByText('下载原版').click()
  const original = await old
  if (process.env.OPSLI_GENERATED_OUTPUT)
    await original.saveAs(process.env.OPSLI_GENERATED_OUTPUT + '/' + info.project.name + '-original.zip')
  const saved = readFileSync(await original.path())
  expect(saved.includes(Buffer.from('TestMaintenanceRestController.java'))).toBe(true)
  await dialog.getByText('载入参数').click()
  await expect(dialog.getByPlaceholder('模块名', { exact: true })).toHaveValue('gentest')
  await dialog.getByText('修改关联').click()
  await expect(dialog.getByLabel('子表关联字段')).toHaveValue('car_id')
  await dialog.getByText('确认关联').click()
  await dialog.getByText('下一步').click()
  await expect(dialog.locator('.gp-files input:checked')).toHaveCount(17)
})

test('生成器下载对应版本的代码包', async ({ page }, info) => {
  test.skip(!writes || !process.env.OPSLI_GENERATED, '需要 test_car 和 React 模板')
  const { dialog, label } = await carGenerator(page, info.project.name)
  await dialog.getByRole('button', { name: '下一步' }).click()
  const files = dialog.locator('.gp-files')
  await expect(files.getByRole('checkbox', { checked: true })).toHaveCount(10)
  await files.getByText('resource.ts', { exact: true }).click()
  await expect(dialog.getByLabel('生成源码', { exact: true })).toContainText('gentest/carinfo')
  if (process.env.OPSLI_SHOTS)
    await page.screenshot({ path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-preview.png' })
  await dialog.getByRole('button', { name: '参数核对' }).click()
  await expect(dialog.locator('.generate-review')).toContainText('test_car')
  await expect(dialog.locator('.generate-review')).toContainText(label)
  await dialog.getByRole('button', { name: '上一步' }).click()
  await expect(dialog.getByPlaceholder('模块名', { exact: true })).toHaveValue('gentest')
  await dialog.getByRole('button', { name: '下一步' }).click()
  await expect(files.getByRole('checkbox', { checked: true })).toHaveCount(10)
  const local = info.outputPath('local')
  mkdirSync(local, { recursive: true })
  writeFileSync(local + '/resource.ts', '// 手写逻辑')
  await dialog.getByLabel('选择本地代码目录').setInputFiles(local)
  await expect(dialog.getByLabel('本地与生成代码差异')).toContainText('手写逻辑')
  await expect(files.getByRole('checkbox', { checked: true })).toHaveCount(9)
  await dialog.getByRole('button', { name: '上一步' }).click()
  await dialog.getByRole('button', { name: '下一步' }).click()
  await expect(dialog.getByLabel('本地与生成代码差异')).toContainText('手写逻辑')
  await expect(files.getByRole('checkbox', { checked: true })).toHaveCount(9)
  await page.setViewportSize({ width: 375, height: 667 })
  await expect(dialog.getByLabel('查看文件')).toBeVisible()
  await expect(dialog.getByRole('button', { name: '生成代码' })).toBeInViewport()
  if (process.env.OPSLI_SHOTS)
    await page.screenshot({
      path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-preview-mobile.png',
    })
  await dialog.getByLabel('生成此文件').check()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(files.getByRole('checkbox', { checked: true })).toHaveCount(10)
  const submit = page.waitForRequest((r) => new URL(r.url()).pathname.endsWith('/generator/logs/create'))
  const download = page.waitForEvent('download', { timeout: 12000 })
  await dialog.getByRole('button', { name: '生成代码' }).click()
  const file = await download
  if (process.env.OPSLI_GENERATED_OUTPUT)
    await file.saveAs(process.env.OPSLI_GENERATED_OUTPUT + '/' + info.project.name + '.zip')
  expect(file.suggestedFilename()).toMatch(/\.zip$/i)
  const raw = readFileSync(await file.path())
  expect(raw.subarray(0, 2).toString()).toBe('PK')
  expect(raw.includes(Buffer.from('gentest/carinfo/index.tsx'))).toBe(true)
  expect(raw.includes(Buffer.from('gentest/carinfo/resource.ts'))).toBe(true)

  const request = await submit
  const url = new URL(request.url())
  const headers = { 'T-Authorization': (await request.headerValue('t-authorization'))! }
  const get = (target: URL) => page.request.get(target.href, { headers })
  // 同一份预览重复提交时，过期版本或过期的首次创建都必须被拒绝
  expect((await (await get(url)).json()).code).toBe(10107)
  const lookup = new URL('getByTableId', url)
  lookup.searchParams.set('tableId', url.searchParams.get('tableId')!)
  const latest = (await (await get(lookup)).json()).data
  url.searchParams.set('id', latest.id)
  url.searchParams.set('version', String(latest.version))
  const stale = new URL(url)
  stale.searchParams.set('fingerprint', 'stale')
  expect((await (await get(stale)).json()).code).toBe(50145)
  const indices = url.searchParams.get('selected')!.split(',')
  expect(indices).toHaveLength(10)
  // 本例最后手动勾回 resource.ts，取消该项只下载另外九个文件
  url.searchParams.set('selected', indices.slice(0, -1).join(','))
  const partial = await (await get(url)).body()
  expect(partial.subarray(0, 2).toString()).toBe('PK')
  expect(partial.includes(Buffer.from('gentest/carinfo/index.tsx'))).toBe(true)
  expect(partial.includes(Buffer.from('gentest/carinfo/resource.ts'))).toBe(false)

  // Vue 2 的旧请求不带预览参数，省略版本仍可下载完整代码
  const legacy = new URL(url)
  for (const key of ['stamp', 'fingerprint', 'selected', 'version']) legacy.searchParams.delete(key)
  const complete = await (await get(legacy)).body()
  expect(complete.includes(Buffer.from('gentest/carinfo/resource.ts'))).toBe(true)

  const freshId = process.env['OPSLI_GENERATOR_FRESH_' + info.project.name.toUpperCase()]
  if (freshId) {
    legacy.searchParams.delete('id')
    legacy.searchParams.set('tableId', freshId)
    const preview = new URL(legacy)
    preview.pathname = preview.pathname.replace(/create$/, 'preview')
    const result = (await (await page.request.post(preview.href, { headers })).json()).data
    legacy.searchParams.set('stamp', result.stamp)
    legacy.searchParams.set('fingerprint', result.fingerprint)
    legacy.searchParams.set('selected', '0')
    const responses = await Promise.all([get(legacy), get(legacy)])
    const outcomes = await Promise.all(
      responses.map(async (r) =>
        (await r.body()).subarray(0, 2).toString() === 'PK' ? 0 : (await r.json()).code,
      ),
    )
    expect(outcomes.sort()).toEqual([0, 10107])
  }
})
test('隔离库并发编辑参数拒绝旧版本', async ({ page, context }) => {
  test.skip(!writes, '限一次性隔离库')
  await page.goto('/')
  await enter(page)
  const main = await view(page, '/system/options')
  const key = 'qa' + Date.now()
  await main.getByText('新增', { exact: true }).first().click()
  for (const [label, value] of Object.entries({ 参数编码: key, 参数名称: key, 参数值: 'initial' }))
    await panel(page).getByPlaceholder(label).fill(value)
  await save(page)
  const other = await context.newPage()
  const selectRow = async (p: Page) => {
    const list = p === page ? main : await view(p, '/system/options')
    await list.getByPlaceholder('参数编码').fill(key)
    await list.getByRole('button', { name: /^查\s*询$/ }).click()
    const row = list.locator('tbody tr').filter({ hasText: key }).first()
    await row.getByText('编辑').click()
    await expect(panel(p).getByPlaceholder('参数值')).toHaveValue('initial')
    return row
  }
  const row = await selectRow(page)
  await selectRow(other)
  await panel(page).getByPlaceholder('参数值').fill('first')
  await save(page)
  await panel(other).getByPlaceholder('参数值').fill('second')
  await panel(other)
    .getByRole('button', { name: /保\s*存/ })
    .click()
  await expect(other.getByRole('alert')).toContainText('已保留')
  await panel(other).getByRole('button', { name: '查看最新数据' }).click()
  await expect(panel(other).locator('.conflict')).toContainText('first')
  await expect(panel(other).getByPlaceholder('参数值')).toHaveValue('second')
  await other.close()
  await expect(row).toContainText('first')
  await rowAction(page, row, '删除')
  await save(page, /确认删除/)
  await expect(row).toHaveCount(0)
})
test('复制模板、编辑副本和删除副本', async ({ page }) => {
  test.skip(!writes, '限一次性隔离库')
  await page.goto('/')
  await enter(page)
  const main = await view(page, '/deve/generator/template')
  const key = 'qa' + Date.now()
  await rowAction(page, main, '复制')
  await panel(page).getByPlaceholder('新模板名称').fill(key)
  await save(page, /复\s*制/)
  await main.getByPlaceholder('模板名称').fill(key)
  await main.getByRole('button', { name: /^查\s*询$/ }).click()
  const row = main.locator('tbody tr').filter({ hasText: key }).first()
  await row.getByText('编辑').click()
  await expect(panel(page).locator('.cm-editor')).toBeVisible()
  await expect(row).toBeVisible()
  const sheet = page.locator('.opsli-drawer:visible')
  await sheet.getByText('全屏编辑', { exact: true }).click()
  await expect(sheet.getByText('退出全屏')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(sheet.getByText('全屏编辑')).toBeVisible()
  await sheet.getByPlaceholder('备注').fill('保存副本')
  await page.keyboard.press('Escape')
  const confirm = page.locator('.arco-modal:visible,.ant-modal:visible').last()
  await expect(confirm).toContainText('放弃未保存')
  await confirm.getByRole('button', { name: /^取\s*消$/ }).click()
  await expect(confirm).toHaveCount(0)
  await expect(sheet.getByPlaceholder('备注')).toHaveValue('保存副本')
  await save(page)
  await expect(main.getByPlaceholder('模板名称')).toHaveValue(key)
  await expect(row).toContainText('保存副本')
  await rowAction(page, row, '删除')
  await save(page, /确认删除/)
  await expect(row).toHaveCount(0)
})
test('隔离库新增用户、未分配组织查询和加密删除', async ({ page }) => {
  test.skip(!writes, '限一次性隔离库')
  await page.goto('/')
  await enter(page)
  const main = await view(page, '/org/user')
  const suffix = String(Date.now()).slice(-8),
    key = 'qa' + suffix
  await main.getByText('新增', { exact: true }).first().click()
  const password = 'Qa!' + suffix + 'z'
  for (const [label, value] of Object.entries({
    用户名: key,
    姓名: key,
    工号: key,
    手机: '139' + suffix,
    邮箱: key + '@example.com',
    初始密码: password,
    确认密码: password,
  }))
    await panel(page).getByPlaceholder(label, { exact: true }).fill(value)
  await save(page)
  await main.getByRole('button', { name: '未分配组织' }).click()
  await main.getByPlaceholder('用户名').fill(key)
  await main.getByRole('button', { name: /^查\s*询$/ }).click()
  const row = main.locator('tbody tr').filter({ hasText: key }).first()
  await row.getByText('编辑').click()
  await panel(page).getByPlaceholder('姓名').fill('改名测试')
  await save(page)
  await expect(row).toContainText('改名测试')
  await rowAction(page, row, '删除')
  await save(page, /确认删除/)
  await expect(row).toHaveCount(0)
})
test('隔离库字典类型和明细维护', async ({ page }) => {
  test.skip(!writes, '限一次性隔离库')
  await page.goto('/')
  await enter(page)
  const main = await view(page, '/system/dict')
  const key = 'qa' + Date.now()
  await main.getByText('新增', { exact: true }).first().click()
  await panel(page).getByPlaceholder('字典编号').fill(key)
  await panel(page).getByPlaceholder('字典名称').fill(key)
  await save(page)
  await main.getByPlaceholder('字典编号').fill(key)
  await main.getByRole('button', { name: /^查\s*询$/ }).click()
  const row = main.locator('tbody tr').filter({ hasText: key }).first()
  await rowAction(page, row, '明细')
  const sheet = page.locator('.opsli-drawer:visible')
  await expect(sheet).toHaveCount(1)
  await expect(row).toBeVisible()
  await sheet.getByText('新增', { exact: true }).click()
  await expect(page.locator('.arco-modal:visible,.ant-modal:visible')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('.arco-modal:visible,.ant-modal:visible')).toHaveCount(0)
  await expect(sheet).toBeVisible()
  await sheet.getByText('新增', { exact: true }).click()
  await panel(page).getByPlaceholder('名称', { exact: true }).fill('字典测试项')
  await panel(page).getByPlaceholder('值', { exact: true }).fill('item')
  await panel(page)
    .getByRole('button', { name: /保\s*存/ })
    .click()
  const detail = page
    .locator('.arco-modal:visible,.ant-modal:visible,.opsli-drawer:visible')
    .first()
    .locator('tbody tr')
    .filter({ hasText: '字典测试项' })
    .first()
  await expect(detail).toBeVisible()
  await detail.getByText('删除').click()
  await panel(page).getByText('确认删除').click()
  await expect(page.locator('.arco-modal:visible,.ant-modal:visible,.opsli-drawer:visible')).toHaveCount(1)
  await expect(detail).toHaveCount(0)
  await panel(page)
    .locator('.drawer-actions')
    .getByRole('button', { name: /^关\s*闭$/ })
    .click()
  await expect(panel(page)).toHaveCount(0)
  await rowAction(page, row, '删除')
  await save(page, /确认删除/)
  await expect(row).toHaveCount(0)
})

test('连续切换、列表恢复、按需展开、短弹框和多尺寸布局', async ({ page }, info) => {
  test.skip(!fixture, '需要隔离服务账号')
  await page.goto('/')
  await enter(page)
  const main = await view(page, '/org/role')
  const name = main.getByPlaceholder('角色名称').first()
  await name.fill('体验校验')
  for (const path of paths) {
    const active = await view(page, path)
    await expect(active.locator('h1').first()).toBeVisible()
  }
  await view(page, '/org/role')
  await expect(name).toHaveValue('体验校验')
  const tree = await view(page, '/system/menu')
  const first = tree.locator('.branch button[aria-expanded]').first()
  const count = tree.locator('tbody tr:visible')
  await expect(first).toBeVisible()
  const before = await count.count()
  await first.click()
  await expect(first).toHaveAttribute('aria-expanded', 'true')
  await expect.poll(() => count.count()).toBeGreaterThan(before)
  await first.click()
  await expect(count).toHaveCount(before)
  for (let i = 0; i < 20; i++) await view(page, i % 2 ? '/org/role' : '/system/menu')
  await expect(name).toHaveValue('体验校验')
  expect(await page.locator('[data-route]').count()).toBeLessThanOrEqual(6)
  const user = await view(page, '/org/user')
  await expect(user.locator('tbody tr:visible').first()).toBeVisible()
  const sizes = [
    [1920, 1080],
    [1440, 900],
    [1366, 768],
    [1024, 768],
    [820, 1180],
    [390, 844],
    [375, 667],
    [680, 320],
  ]
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth), { message: String(width) })
      .toBeLessThanOrEqual(width)
    const action = user.locator('.row-actions button:visible').first()
    await expect(action).toBeVisible()
    expect(await action.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    if (process.env.OPSLI_SHOTS)
      await page.screenshot({
        path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-user-' + width + '.png',
        animations: 'disabled',
      })
    await user.getByText('新增', { exact: true }).first().click()
    const dialog = panel(page)
    await expect(dialog).toBeVisible()
    await expect.poll(() => dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true)
    await expect(dialog.locator('.panel-content')).toHaveCSS('overflow-y', 'visible')
    await expect
      .poll(() => dialog.evaluate((el) => el.getBoundingClientRect().width))
      .toBeLessThanOrEqual(Math.min(width, 762))
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByTitle('切换主题').click()
  await page.evaluate(() => {
    document.documentElement.style.zoom = '1.25'
  })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(1440)
})

test('头像旋转、保存、同步和再次裁剪', async ({ page }, info) => {
  test.skip(!writes || process.env.OPSLI_LOCAL_UPLOAD !== 'yes', '仅测试已配置同源本地存储的隔离库')
  await page.goto('/')
  await enter(page)
  const main = await view(page, '/personal/center')
  const open = main.getByRole('button', { name: '更换头像' })
  await open.click()
  const modal = panel(page)
  const pixels = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 720
    canvas.height = 540
    const c = canvas.getContext('2d')!
    c.fillStyle = '#2456da'
    c.fillRect(0, 0, 360, 540)
    c.fillStyle = '#87e7c0'
    c.fillRect(360, 0, 360, 540)
    return canvas.toDataURL().split(',')[1]
  })
  await modal
    .locator('#portrait-file')
    .setInputFiles({ name: 'op.png', mimeType: 'image/png', buffer: Buffer.from(pixels, 'base64') })
  await expect(modal.locator('.reactEasyCrop_Image')).toHaveAttribute('src', /^blob:/)
  await modal.getByTitle('右转', { exact: true }).click()
  await expect
    .poll(() =>
      modal
        .locator('.previews canvas')
        .first()
        .evaluate((el: HTMLCanvasElement) => {
          const c = el.getContext('2d')!
          return [c.getImageData(96, 48, 1, 1).data[0], c.getImageData(96, 144, 1, 1).data[0]]
        }),
    )
    .toEqual([36, 135])
  if (process.env.OPSLI_SHOTS)
    await page.screenshot({
      path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-crop.png',
      animations: 'disabled',
    })
  const send = modal.getByRole('button', { name: /保\s*存/ })
  await page.route(
    '**/tools/oss/upload',
    (route) => route.fulfill({ json: { code: 500, msg: '重试上传' } }),
    { times: 1 },
  )
  await send.click()
  await expect(page.getByRole('alert')).toContainText('重试上传')
  await expect(modal.locator('.reactEasyCrop_Image')).toHaveAttribute('src', /^blob:/)
  const done = page.waitForResponse((resp) => resp.url().endsWith('/updateAvatar'))
  await send.click()
  expect([0, 200]).toContain((await (await done).json()).code)
  await expect(modal).toHaveCount(0)
  const photos = page.locator('.user-face img:visible')
  await expect(photos).toHaveCount(2)
  const src = await photos.first().getAttribute('src')
  expect(src).toMatch(/^\/opsli-boot\/static\//)
  await expect(photos.last()).toHaveAttribute('src', src!)
  for (const photo of await photos.all()) {
    await expect(photo).toHaveJSProperty('naturalWidth', 360)
    await expect(photo).toHaveJSProperty('naturalHeight', 360)
  }
  await open.click()
  await expect(modal.locator('.reactEasyCrop_Image')).toHaveAttribute('src', /static\/files/)
})

test('隔离库汽车示例 Excel 导出、失败重试、回读和清理', async ({ page }) => {
  test.skip(!writes || !!process.env.OPSLI_GENERATED, '仅内置汽车示例与一次性隔离库')
  await page.goto('/')
  await enter(page)
  const main = await view(page, '/gentest/carinfo')
  const key = 'qa' + Date.now()
  await main.getByText('新增', { exact: true }).first().click()
  for (const [label, value] of Object.entries({
    汽车名称: key,
    车型: 'SUV',
    品牌: 'QA',
    生产日期: '2025-01-02',
  }))
    await panel(page)
      .locator('[aria-label="' + label + '"]')
      .fill(value)
  await save(page)
  await main.getByPlaceholder('汽车名称').fill(key)
  await main.getByRole('button', { name: /^查\s*询$/ }).click()
  const row = main.locator('tbody tr').filter({ hasText: key }).first()
  await expect(row).toContainText('QA')
  await expect(main.locator('.grid-frame')).toHaveAttribute('aria-busy', 'false')
  const downloaded = page.waitForEvent('download', { timeout: 15000 })
  await main.getByRole('button', { name: /导\s*出/ }).click()
  const file = await downloaded
  const name = file.suggestedFilename()
  expect(name).toMatch(/\.xlsx?$/i)
  await rowAction(page, row, '删除')
  await save(page, /确认删除/)
  await expect(row).toHaveCount(0)
  await main.getByRole('button', { name: /^导\s*入$/ }).click()
  const picker = panel(page).locator('input[type=file]')
  await picker.setInputFiles({
    name,
    mimeType: 'application/octet-stream',
    buffer: readFileSync(await file.path()),
  })
  await page.route(
    '**/carinfo/importExcel',
    (r) => r.fulfill({ json: { code: 500, msg: '测试导入失败' } }),
    { times: 1 },
  )
  await panel(page)
    .getByRole('button', { name: /^导\s*入$/ })
    .click()
  await expect(page.getByRole('alert')).toContainText('测试导入失败')
  expect(await picker.evaluate((e: HTMLInputElement) => e.files?.[0].name)).toEqual(name)
  await save(page, /^导\s*入$/)
  await expect(row).toContainText('QA')
  await rowAction(page, row, '删除')
  await save(page, /确认删除/)
  await expect(row).toHaveCount(0)
})

test('全站八种尺寸和明暗主题下的页面宽度', async ({ page }, info) => {
  test.skip(!fixture || process.env.OPSLI_LAYOUT !== 'yes', '需要隔离账号并开启完整巡检')
  test.setTimeout(240000)
  await page.goto('/')
  await enter(page)
  const sizes = [
    [1920, 1080],
    [1440, 900],
    [1366, 768],
    [1024, 768],
    [820, 1180],
    [390, 844],
    [375, 667],
    [680, 320],
  ]
  for (const path of paths) {
    const main = await view(page, path)
    await expect(main.locator('h1').first()).toBeVisible()
    await expect(main.locator('.grid-frame[aria-busy=true]')).toHaveCount(0)
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      const dark = width <= 820
      if ((await page.locator('body').evaluate((el) => el.classList.contains('dark'))) !== dark)
        await page.getByTitle('切换主题').click()
      await expect(page.locator('body')).toHaveClass(dark ? /\bdark\b/ : /^(?!.*\bdark\b)/)
      if (path !== '/org/user') {
        await expect(main.locator('.org-filter')).toHaveCount(0)
        await expect(main.locator('.query').getByText('所属组织', { exact: true })).toHaveCount(0)
      }
      const layout = () =>
        main.evaluate((el) => {
          const outside = [...el.querySelectorAll('button')].filter(
            (x) =>
              x.offsetWidth &&
              !x.closest('.grid-frame,.segments,.ant-pagination,.arco-pagination,.object-list') &&
              x.getBoundingClientRect().right > innerWidth + 2,
          )
          return {
            overflow: document.documentElement.scrollWidth - innerWidth,
            buttons: outside.map((b) => b.title || b.innerText.slice(0, 20)),
          }
        })
      await expect.soft
        .poll(layout, { message: path + ' ' + width + '×' + height, timeout: 1600 })
        .toEqual({ overflow: 0, buttons: [] })
      if (process.env.OPSLI_LAYOUT_SHOTS)
        await page.screenshot({
          path:
            process.env.OPSLI_LAYOUT_SHOTS +
            '/' +
            info.project.name +
            path.replaceAll('/', '-') +
            '-' +
            width +
            '.png',
          animations: 'disabled',
        })
    }
  }
})

test('会话恢复失败可重试，业务 401 清除凭证并回到登录', async ({ page }, info) => {
  const key = 'opsli-' + info.project.name + '-session'
  await page.addInitScript((k) => localStorage.setItem(k, 'expired-demo'), key)
  let expired = false
  await page.route('**/opsli-boot/**', async (route) => {
    if (route.request().url().includes('getInfo')) {
      if (expired) return route.fulfill({ json: { code: 401, msg: '认证失败，请重新登陆' } })
      return route.fulfill({ status: 503, body: 'Unavailable' })
    }
    await route.fulfill({ json: { code: 0, data: [] } })
  })
  await page.goto('/#/roles')
  const panel = page.locator('.session-status section')
  await expect(panel.getByText('返回登录')).toBeVisible()
  expired = true
  await panel.getByText('重新加载').click()
  await expect(page.getByText('欢迎登录')).toBeVisible()
  await expect(page).toHaveURL(/login\?redirect=%2Froles/)
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeFalsy()
})

test('登录日志限制长客户端宽度，详情保留完整原文和记录编号', async ({ page }, info) => {
  const id = '2132765774939734017',
    ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X) Chrome/152.0.0 Safari/537.36, ' + 'abc'.repeat(100)
  await page.addInitScript(
    (k) => localStorage.setItem(k, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  await page.route('**/opsli-boot/**', async (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop()!
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: testUser,
      findMenuTree: [
        ...testMenus,
        { path: '/logs', title: '登录日志', component: 'views/modules/system/loginLogsManagement/index' },
      ],
      findPage: {
        total: 1,
        rows: [
          {
            id,
            username: 'tester',
            realName: '测试用户',
            userAgent: ua,
            loginFrom: 0,
            type: 1,
            createTime: '2026-12-15 18:00:00',
            remoteAddr: '127.0.0.1',
            encryptData: 'hidden-secret',
          },
        ],
      },
      getDictListByCode: [{ dictName: '电脑', dictValue: '0' }],
    }
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  const main = await view(page, '/logs')
  const client = main.getByText('Chrome 152 · macOS')
  await expect(client).toHaveAttribute('title', ua)
  await expect(main.locator('tbody')).toContainText('电脑')
  for (const width of [1440, 1024, 375]) {
    await page.setViewportSize({ width, height: 768 })
    await expect
      .poll(() =>
        client.evaluate(
          (el) => el.getBoundingClientRect().right <= el.closest('td')!.getBoundingClientRect().right + 1,
        ),
      )
      .toBe(true)
  }
  await main.getByText('详情', { exact: true }).first().click()
  const dialog = panel(page)
  await expect(dialog.getByText('登录日志详情')).toBeVisible()
  await expect(dialog.locator('pre')).toHaveText(ua)
  await expect(dialog).not.toContainText('hidden-secret')
  await expect(dialog.getByText(id)).toBeHidden()
  await dialog.getByText('更多信息').click()
  await expect(dialog.getByText(id)).toBeVisible()
  await expect(dialog.locator('.panel-content')).toHaveCSS('overflow-y', 'visible')
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
})

test('系统监控按实际采样绘图，可筛选曲线和切换资源余量', async ({ page }, info) => {
  await page.addInitScript(
    (k) => localStorage.setItem(k, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  let count = 0
  await page.route('**/opsli-boot/**', async (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop()!
    if (action === 'getSystemInfo') count++
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: testUser,
      findMenuTree: [
        ...testMenus,
        { path: '/monitor', title: '系统监控', component: 'views/modules/system/monitorManagement/index' },
      ],
      getSystemInfo: {
        cpuInfo: { used: count * 5, cpuNum: 8, cpuModel: 'Demo CPU\nphysical CPU packages' },
        memInfo: { usage: 75, free: '4 GB', total: '16 GB', used: '12 GB' },
        JVMInfo: { usage: 40, free: '60 MB', total: '100 MB', used: '40 MB' },
        systemInfo: { computerName: 'test-host' },
        sysFileInfo: [{ fileName: '磁盘', diskName: '/' + 'data/'.repeat(18), usage: 35 }],
      },
    }
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  const main = await view(page, '/monitor')
  await expect(main.locator('.capacity')).toContainText('4 GB')
  await expect(main).not.toContainText('physical CPU')
  await expect(main).not.toContainText('computerName')
  await main.getByText('立即采样').click()
  await expect(main.locator('.trend canvas')).toBeVisible()
  await expect(main.locator('.trend-caption')).toContainText('最近 2 次采样')
  const cpu = main.locator('.trend-legend').getByText('处理器')
  await cpu.click()
  await expect(cpu).toHaveAttribute('aria-pressed', 'false')
  await main.getByText('查看余量').click()
  await expect(main.locator('.capacity')).toContainText('90%')
  await page.setViewportSize({ width: 375, height: 667 })
  await main.getByText('查看趋势').click()
  await expect(main.locator('.trend canvas')).toBeVisible()
  expect(await main.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  expect(count).toBe(2)
})

test('数据表编辑分步弹窗保留字段草稿和来源列表', async ({ page }) => {
  test.skip(!writes || !process.env.OPSLI_GENERATED, '需要隔离库 test_car')
  await page.goto('/')
  await enter(page)
  const main = await view(page, '/deve/generator/creater')
  const term = main.getByPlaceholder('表名', { exact: true })
  await term.fill('test_car')
  await main.getByRole('button', { name: /^查\s*询$/ }).click()
  const row = main
    .locator('tbody tr')
    .filter({ has: page.getByText('test_car', { exact: true }) })
    .first()
  await rowAction(page, row, '编辑')
  const dialog = page.locator('.arco-modal:visible,.ant-modal:visible').last()
  const search = dialog.getByPlaceholder('搜索字段或描述')
  const grip = dialog.getByRole('button', { name: '移动字段 car_name', exact: true })
  await grip.press('ArrowDown')
  await expect(dialog.locator('.move-field').nth(2)).toHaveAttribute('aria-label', '移动字段 car_name')
  // 相邻行间也需经过拖动阈值，确保浏览器在松开鼠标前派发 dragover。
  await grip.dragTo(dialog.locator('.move-field').nth(1), { steps: 8 })
  await expect(dialog.locator('.move-field').nth(1)).toHaveAttribute('aria-label', '移动字段 car_name')
  await page.setViewportSize({ width: 375, height: 667 })
  const summary = dialog.getByRole('button', { name: /编辑基本信息/ })
  await summary.click()
  await expect(dialog.getByPlaceholder('表名', { exact: true })).toHaveValue('test_car')
  await dialog.getByRole('button', { name: /收起基本信息/ }).click()
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await page.setViewportSize({ width: 1440, height: 900 })
  await search.fill('car_name')
  const description = dialog.locator('.wizard-row label').nth(1).locator('input')
  await description.fill('汽车名称草稿')
  const next = dialog.getByRole('button', { name: '下一步' })
  await next.click()
  await expect(dialog.locator('.wizard-row.step1 strong')).toContainText('car_name')
  await dialog.getByRole('button', { name: '上一步' }).click()
  await expect(search).toHaveValue('car_name')
  await expect(description).toHaveValue('汽车名称草稿')
  await next.click()
  await next.click()
  await expect(dialog.locator('.wizard-row.step2 strong')).toContainText('car_name')
  await expect(dialog.locator('.panel-content')).toHaveCSS('overflow-y', 'visible')
  await page.route('**/generator/table/update', (route) => route.fulfill({ json: { code: 0, data: true } }))
  const request = page.waitForRequest('**/generator/table/update')
  await dialog.getByRole('button', { name: /保\s*存/ }).click()
  const payload = (await request).postDataJSON()
  expect(payload.columnList).toContainEqual(
    expect.objectContaining({ fieldName: 'car_name', fieldComments: '汽车名称草稿' }),
  )
  expect(payload.columnList.length).toBeGreaterThan(5)
  await expect(dialog).toHaveCount(0)
  await expect(term).toHaveValue('test_car')
  await expect(row).toBeVisible()
})

test('同步必须预览，取消和危险变更均不写入', async ({ page }, info) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  let blocked = false
  let fingerprint = 'v1'
  const writes: string[] = []
  await page.route('**/opsli-boot/**', async (route) => {
    const url = new URL(route.request().url())
    const action = url.pathname.split('/').pop()!
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: { ...testUser, perms: ['dev_generator_select', 'dev_generator_sync'] },
      findMenuTree: [
        ...testMenus,
        { path: '/tables', title: '代码生成器', component: 'views/modules/generator/table/index' },
      ],
      getDictListByCode: [],
      findPage: { total: 1, rows: [{ id: '73', tableName: 'orders', jdbcType: 'mysql' }] },
      syncPreview: {
        operation: 'add',
        tableName: 'orders',
        columns: [fingerprint === 'v1' ? 'note varchar(30) NULL' : 'note varchar(40) NULL'],
        fingerprint,
      },
    }
    if (action === 'sync') {
      writes.push(url.searchParams.get('fingerprint') || '')
      if (fingerprint === 'v1') {
        fingerprint = 'v2'
        return route.fulfill({ json: { code: 50103, msg: '表结构已变化，请重新预览' } })
      }
    }
    if (action === 'syncPreview' && blocked)
      return route.fulfill({ json: { code: 50104, msg: '字段长度有变化，未执行同步' } })
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  await page.goto('/#/tables')
  const row = page.locator('tbody tr').filter({ hasText: 'orders' }).first()
  const modal = panel(page)
  await rowAction(page, row, '同步')
  await expect(modal).toContainText('仅追加可空字段')
  await expect(modal).toContainText('note varchar(30)')
  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  expect(writes).toEqual([])
  await rowAction(page, row, '同步')
  await modal.getByRole('button', { name: '确认同步' }).click()
  await expect(modal).toContainText('note varchar(40)')
  expect(writes).toEqual(['v1'])
  await modal.getByRole('button', { name: '确认同步' }).click()
  await expect(modal).toHaveCount(0)
  expect(writes).toEqual(['v1', 'v2'])
  blocked = true
  await rowAction(page, row, '同步')
  await expect(modal).toContainText('未执行同步')
  await expect(modal.getByRole('button', { name: '确认同步' })).toHaveCount(0)
  expect(writes).toEqual(['v1', 'v2'])
})

test('隔离库建表、追加可空列、重复同步与拒绝缩短字段', async ({ page }, info) => {
  test.skip(!writes || process.env.OPSLI_SYNC_FIXTURE !== 'yes', '仅一次性同步样例库')
  await page.goto('/')
  await enter(page)
  const main = await view(page, '/deve/generator/creater')
  await main.getByPlaceholder('表名', { exact: true }).fill('qa_sync_')
  await main.getByRole('button', { name: /^查\s*询$/ }).click()
  const modal = panel(page)
  const prefix = info.project.name === 'arco' ? 'qa_sync_' : 'qa_sync_ant_'
  for (const name of [prefix + 'recover', prefix + 'add', prefix + 'new']) {
    const row = main.locator('tbody tr').filter({ hasText: name }).first()
    await rowAction(page, row, '同步')
    if (!name.endsWith('recover')) {
      await expect(modal).toContainText(name.endsWith('add') ? '仅追加可空字段' : '将新建表')
      await expect(modal).toContainText('extra')
      await modal.getByRole('button', { name: '确认同步' }).click()
      await expect(modal).toHaveCount(0)
      await rowAction(page, row, '同步')
    }
    await expect(modal).toContainText('表结构一致')
    await modal.getByRole('button', { name: '确认同步状态' }).click()
    await expect(modal).toHaveCount(0)
  }
  await rowAction(
    page,
    main
      .locator('tbody tr')
      .filter({ hasText: prefix + 'block' })
      .first(),
    '同步',
  )
  await expect(modal).toContainText('未执行同步')
  await expect(modal.getByRole('button', { name: '确认同步' })).toHaveCount(0)
})

test('AI 业务设计保留草稿、逐页编辑和校验，确认只带入新增向导', async ({ page }, info) => {
  const path = '/draft-design'
  let releaseModel!: () => void
  const pendingModel = new Promise<void>((resolve) => {
    releaseModel = resolve
  })
  let attempts = 0,
    checks = 0,
    readonly = false
  const calls: string[] = []
  const fields = ['客户名称', '联系人', '手机号', '所属行业', '跟进状态'].map((label, i) => ({
    label,
    name: 'field_' + i,
    type: 'varchar',
    inForm: true,
    inList: true,
    required: i === 0,
    query: false,
    dictionary: '',
  }))
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  await page.route('**/opsli-boot/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      action = url.pathname.split('/').pop()!
    if (url.pathname.includes('/generator/') && req.method() === 'POST') calls.push(action)
    const data: Record<string, unknown> = {
      getInfo: {
        ...testUser,
        perms: readonly ? ['dev_generator_select'] : ['dev_generator_select', 'dev_generator_insert'],
      },
      findMenuTree: [
        ...testMenus,
        { path, title: '代码生成器', component: 'views/modules/generator/table/index' },
      ],
      findPage: { total: 0, rows: [] },
      getDictListByCode: [],
      unread: 0,
      capabilities: { localModel: true },
      draft: { tableName: 'biz_customer', comments: '客户管理', fields },
      getFieldTypes: ['varchar', 'int', 'bigint', 'datetime', 'char'],
      getJavaFieldTypesBySafety: {},
    }
    if (action === 'draft') {
      attempts++
      expect(req.postDataJSON().mode).toBe('model')
      if (attempts === 3) {
        await pendingModel
        return route.abort().catch(() => undefined)
      }
      if (attempts > 1) return route.fulfill({ json: { code: 50181, msg: '本机模型繁忙，请稍后重试' } })
    }
    if (action === 'validate') {
      checks++
      data.validate = req.postDataJSON()
      expect(req.postDataJSON().fields[0].label).toBe('客户全称')
      expect(req.postDataJSON().fields[4].name).toBe('follow_status')
      if (checks === 1) return route.fulfill({ json: { code: 50181, msg: '生成器已有同名表，请更换表名' } })
    }
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  const main = await view(page, path)
  const dialog = panel(page)
  const button = (name: string | RegExp) => dialog.getByRole('button', { name, exact: true })
  const confirm = () =>
    page
      .getByRole('button', { name: /^确\s*认$/ })
      .last()
      .click()
  await main.getByText('AI 业务设计').click()
  await button('生成草稿').click()
  await expect(dialog.getByRole('alert')).toContainText('请填写')
  await button('客户管理').click()
  await button('生成草稿').click()
  await dialog.getByLabel('第 1 行字段描述').fill('客户全称')
  await dialog.getByLabel('第 5 行字段名', { exact: true }).fill('field_0')
  await button('确认带入向导').click()
  await expect(dialog.getByRole('alert')).toContainText('字段名重复')
  expect(checks).toBe(0)
  const corrected = dialog.getByLabel('第 5 行字段名', { exact: true })
  await expect(corrected).toBeFocused()
  await corrected.fill('follow_status')
  await expect(corrected).toHaveValue('follow_status')
  await button('上一步').click()
  await button('重新生成').click()
  const replaceDialog = page
    .locator('.arco-modal,.ant-modal')
    .filter({ hasText: '重新生成将替换当前字段草稿' })
  await replaceDialog.getByRole('button', { name: /^取\s*消$/ }).click()
  await expect(replaceDialog).toBeHidden()
  await expect(dialog.getByText('返回已有草稿')).toBeVisible()
  expect(attempts).toBe(1)
  await button('重新生成').click()
  await confirm()
  await expect(dialog.getByRole('alert')).toContainText('本机模型繁忙')
  await button('重新生成').click()
  await confirm()
  await expect.poll(() => attempts).toBe(3)
  await button('停止等待').click()
  try {
    await expect(dialog.getByRole('alert')).toContainText('已停止等待')
  } finally {
    releaseModel()
  }
  await button('返回已有草稿').click()
  await expect(dialog.getByLabel('第 1 行字段描述')).toHaveValue('客户全称')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(dialog.locator('.design-row')).toHaveCount(1)
  await button('新增字段').click()
  await dialog.getByLabel('第 6 行字段描述').fill('预算')
  await dialog.getByLabel('第 6 行类型').selectOption('decimal')
  await button('第 6 行移除字段').click()
  await confirm()
  await expect(dialog.getByLabel('第 5 行字段名', { exact: true })).toHaveValue('follow_status')
  expect(
    await dialog.locator('.design-assistant').evaluate((e) => e.scrollWidth - e.clientWidth),
  ).toBeLessThanOrEqual(1)
  await button('确认带入向导').click()
  await expect(dialog.getByRole('alert')).toContainText('同名表')
  await dialog.getByLabel('启用多租户', { exact: true }).click()
  await dialog.getByLabel('表名', { exact: true }).fill('biz_review')
  await button('确认带入向导').click()
  await expect(dialog.getByText('新增数据表')).toBeVisible()
  await expect(dialog.locator('.wizard')).toBeVisible()
  await expect(dialog).toContainText('业务表按登录租户隔离')
  await dialog.getByLabel('启用多租户', { exact: true }).click()
  await expect(dialog).toContainText('普通业务表')
  await expect(dialog.locator('.wizard-row input[value="客户全称"]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByText('放弃未保存的修改？')).toBeVisible()
  await confirm()
  await expect(dialog).toHaveCount(0)
  expect(calls).toEqual(['draft', 'draft', 'draft', 'validate', 'validate'])
  readonly = true
  await page.reload()
  await expect(main.getByText('代码生成器').first()).toBeVisible()
  await expect(main.getByText('AI 业务设计')).toHaveCount(0)
})

test('AI 管理按平台开发权限独立显示，租户和切换身份禁止直达', async ({ page }, info) => {
  let actor: Record<string, unknown> = {}
  let requests = 0
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  await page.route('**/opsli-boot/**', async (route) => {
    const url = new URL(route.request().url())
    const action = url.pathname.split('/').pop()!
    const data: Record<string, unknown> = {
      getInfo: { ...testUser, perms: ['dev_generator_select', 'dev_generator_model'], ...actor },
      findMenuTree: [
        ...testMenus,
        {
          path: '/system',
          component: 'Layout',
          title: '系统配置',
          children: [
            { path: 'set', title: '系统设置', component: 'views/modules/system/setManagement/index' },
            { path: 'forged', title: 'AI 管理', component: 'views/modules/system/ai/index' },
          ],
        },
      ],
      unread: 0,
      configuration: {
        models: [],
        configured: false,
        usedToday: 0,
        setting: { model: '', enabled: false, timeoutSeconds: 10, dailyLimit: 50, version: 0 },
      },
      usage: [],
    }
    if (url.pathname.includes('/generator/models/')) requests++
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  const path = '/system/settings/ai'
  const main = await view(page, path)
  await expect(main.getByText('平台共享模型')).toBeVisible()
  await expect(page.locator('.sidebar').getByText('AI 管理', { exact: true }).first()).toBeVisible()
  await expect(page.locator('.sidebar').getByText('常规设置', { exact: true }).first()).toBeVisible()
  await main.getByRole('button', { name: '用量统计' }).click()
  await expect(main.getByText('此周期暂无用量')).toBeVisible()
  const before = requests
  for (actor of [
    { tenantId: '42' },
    { switchTenantId: '42' },
    { switchTenantUserId: '73' },
    { perms: ['dev_generator_select'] },
    { perms: ['dev_generator_model'] },
  ]) {
    await page.reload()
    await expect(page.getByText('401 · 暂无访问权限')).toBeVisible()
    await expect(page.locator('.sidebar').getByText('AI 管理')).toHaveCount(0)
    await expect(page.locator('.model-manager')).toHaveCount(0)
  }
  expect(requests).toBe(before)
})

test('平台模型配置冲突保留输入，连接测试和记录按周期分页', async ({ page }, info) => {
  const path = '/design-settings'
  let setting = { model: 'alpha', version: 0, enabled: false, dailyLimit: 50, timeoutSeconds: 10 }
  let saves = 0,
    probes = 0
  let permitted = true
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  await page.route('**/opsli-boot/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      action = url.pathname.split('/').pop()!
    const data: Record<string, unknown> = {
      getInfo: {
        ...testUser,
        perms: permitted
          ? ['dev_generator_select', 'dev_generator_model']
          : ['dev_generator_select', 'dev_generator_insert'],
      },
      findMenuTree: [
        ...testMenus,
        { path, title: '代码生成器', component: 'views/modules/generator/table/index' },
      ],
      findPage: { total: 0, rows: [] },
      getDictListByCode: [],
      unread: 0,
      configuration: { models: ['alpha', 'beta'], configured: true, setting, usedToday: probes },
    }
    if (url.pathname.includes('/generator/models/')) {
      if (action === 'usage') {
        data.usage = [
          {
            purpose: 'TEST',
            summary: { calls: 2, success: 1, failed: 1, tests: 2, tokens: null, reported: 0 },
          },
          {
            purpose: 'FILTER',
            summary: { calls: 9, success: 8, failed: 0, tests: 0, tokens: 750, reported: 8 },
          },
        ]
      }
      if (action === 'save') {
        saves++
        expect(req.postDataJSON()).toEqual({ ...setting, model: 'beta', enabled: true, dailyLimit: 25 })
        if (saves === 1) {
          setting = { ...setting, version: 1 }
          return route.fulfill({ json: { code: 10107, msg: '版本冲突' } })
        }
        setting = { ...req.postDataJSON(), version: setting.version + 1 }
        data.save = true
      }
      if (action === 'test') {
        probes++
        expect(req.postDataJSON()).toEqual({ version: 2 })
        if (probes === 1) return route.fulfill({ json: { code: 50181, msg: '本机模型请求超时' } })
        data.test = { model: 'beta', elapsedMs: 16, tokens: null }
      }
      if (action === 'history') {
        const days = Number(url.searchParams.get('days')),
          current = Number(url.searchParams.get('page'))
        expect(url.searchParams.has('tenantId')).toBe(false)
        const calls =
          url.searchParams.get('result') === 'PENDING'
            ? 0
            : url.searchParams.get('purpose') === 'FILTER'
              ? 9
              : days === 1
                ? 2
                : 11
        const rows = Array.from({ length: current === 2 ? 1 : Math.min(calls, 10) }, (_, i) => ({
          time: '2026-12-18 09:41:12',
          model: current === 2 ? 'older' : 'beta',
          operator: '73',
          purpose: i === 0 ? 'TEST' : 'DESIGN',
          outcome: i === 0 ? 'TIMEOUT' : 'SUCCESS',
          elapsedMs: 17,
          promptTokens: null,
          completionTokens: null,
          totalTokens: null,
        }))
        data.history = {
          rows,
          summary: { calls, success: calls - 1, failed: 1, tests: 1, reported: 0, tokens: null },
        }
      }
    }
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  const main = await view(page, path)
  await expect(main.getByText('AI 业务设计')).toHaveCount(0)
  await main.getByRole('button', { name: 'AI 管理' }).click()
  const dialog = page.locator('.model-manager')
  await expect(page).toHaveURL(/#\/system\/settings\/ai$/)
  const button = (name: string) => dialog.getByRole('button', { name, exact: true })
  const edit = async () => {
    await dialog.getByLabel('本机模型', { exact: true }).selectOption('beta')
    await dialog.getByLabel('允许助手调用').click()
    await dialog.getByLabel('每日额度（次）').fill('25')
  }
  const saveButton = button('保存配置')
  await expect(saveButton).toBeDisabled()
  await edit()
  await expect(saveButton).toBeEnabled()
  await expect(saveButton).toHaveCSS('box-shadow', 'none')
  await expect
    .poll(() =>
      saveButton.evaluate((el) => {
        const text = el.querySelector('span') ?? el
        return getComputedStyle(text).color === getComputedStyle(el).color
      }),
    )
    .toBe(true)
  await expect(button('测试连接')).toBeDisabled()
  await dialog.getByLabel('超时（秒）').fill('21')
  await button('保存配置').click()
  await expect(dialog.getByRole('alert')).toContainText('20 秒')
  expect(saves).toBe(0)
  await dialog.getByLabel('超时（秒）').fill('10')
  await button('保存配置').click()
  await expect(dialog.getByRole('alert')).toContainText('已保留输入')
  await expect(dialog.getByLabel('每日额度（次）')).toHaveValue('25')
  await button('重新加载').click()
  await page
    .getByRole('button', { name: /^确\s*认$/ })
    .last()
    .click()
  await expect(dialog.getByLabel('本机模型', { exact: true })).toHaveValue('alpha')
  await edit()
  await button('保存配置').click()
  await expect(dialog.getByText(/配置已保存/)).toBeVisible()
  await button('测试连接').click()
  await expect(dialog.getByRole('alert')).toContainText('请求超时')
  await button('测试连接').click()
  await expect(dialog.getByText(/连接成功.*未上报/)).toBeVisible()
  await expect(dialog.getByText('今日已用 2 / 25 次')).toBeVisible()
  await button('调用记录').click()
  await expect(dialog.locator('.model-log tbody tr')).toHaveCount(2)
  await expect(dialog.locator('.model-log')).toContainText('未上报')
  await dialog.getByLabel('统计周期').selectOption('7')
  await expect(dialog.locator('.model-log tbody tr')).toHaveCount(10)
  await button('下一页').click()
  await expect(dialog.locator('.model-log')).toContainText('older')
  await page.setViewportSize({ width: 390, height: 844 })
  await dialog.getByLabel('统计周期').selectOption('30')
  await expect(dialog.locator('.model-log tbody tr')).toHaveCount(10)
  expect(await dialog.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
  await button('用量统计').click()
  await expect(dialog.locator('.model-stats')).toContainText('750')
  await expect(dialog.getByText(/8 \/ 11 次调用/)).toBeVisible()
  await expect(dialog.locator('.model-breakdown')).toContainText('未上报')
  expect(await dialog.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
  await dialog.locator('tr').filter({ hasText: 'AI 筛选' }).getByText('查看记录').click()
  await expect(dialog.getByLabel('统计周期')).toHaveValue('30')
  await expect(dialog.getByLabel('调用用途')).toHaveValue('FILTER')
  await expect(dialog.locator('tbody tr')).toHaveCount(9)
  await dialog.getByLabel('调用结果').selectOption('PENDING')
  await expect(dialog.getByText('没有符合条件的调用记录')).toBeVisible()
  expect(probes).toBe(2)
  await button('模型配置').click()
  await dialog.getByLabel('每日额度（次）').fill('31')
  await button('调用记录').click()
  await expect(page.getByText('放弃未保存的模型配置？')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog.getByLabel('每日额度（次）')).toHaveValue('31')
  await button('调用记录').click()
  await page
    .getByRole('button', { name: /^确\s*认$/ })
    .last()
    .click()
  await expect(dialog.getByLabel('调用用途')).toBeVisible()
  expect(saves).toBe(2)
  permitted = false
  await page.reload()
  await expect(page.getByText('401 · 暂无访问权限')).toBeVisible()
  await view(page, path)
  await expect(main.getByText('AI 业务设计')).toBeVisible()
  await expect(main.getByText('AI 管理')).toHaveCount(0)
})

test('客户管理生成页面可增删改查并回导 Excel', async ({ page }, info) => {
  test.skip(!writes || process.env.OPSLI_CUSTOMER !== 'yes', '仅在显式指定的隔离客户样例库运行')
  await page.goto('/')
  await enter(page)
  const main = await view(page, '/crm/customer')
  await expect(main.locator('h1')).toHaveText('客户管理')
  const key = '样例' + Date.now()
  const dialog = panel(page)
  const row = main.locator('tbody tr').filter({ hasText: key })
  await main.getByText('新增', { exact: true }).first().click()
  await dialog.getByLabel('客户名称', { exact: true }).fill(key)
  await dialog.getByLabel('联系人', { exact: true }).fill('测试客户')
  await dialog.getByLabel('所属行业', { exact: true }).fill('制造业')
  await dialog.getByLabel('跟进状态', { exact: true }).fill('待跟进')
  await save(page)
  await main.getByPlaceholder('客户名称').fill(key)
  await main.getByRole('button', { name: /^查\s*询$/ }).click()
  await expect(row).toHaveCount(1)
  await rowAction(page, row, '编辑')
  await dialog.getByLabel('跟进状态', { exact: true }).fill('已成交')
  await save(page)
  await expect(row).toContainText('已成交')
  if (process.env.OPSLI_SHOTS)
    await page.screenshot({ path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-customer.png' })
  const download = page.waitForEvent('download')
  await main.getByRole('button', { name: /导\s*出/ }).click()
  const excel = await download
  expect(excel.suggestedFilename()).toMatch(/\.xlsx?$/i)
  const remove = async () => {
    await rowAction(page, row, '删除')
    await save(page, /确认删除/)
    await expect(row).toHaveCount(0)
  }
  await remove()
  await main.getByRole('button', { name: /^导\s*入$/ }).click()
  await dialog.getByLabel('选择 Excel 文件').setInputFiles({
    name: excel.suggestedFilename(),
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: readFileSync((await excel.path())!),
  })
  await save(page, /^导\s*入$/)
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('制造业')
  await expect(row).toContainText('已成交')
  await remove()
})

test('模块接入沿用新表 ID，字典回退和菜单预览均须主动确认', async ({ page }, info) => {
  const path = '/module-guide'
  const id = '2133959842105462786'
  const writes: string[] = []
  let log: Record<string, string> | null = null
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  await page.route('**/opsli-boot/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      action = url.pathname.split('/').pop()!
    const data: Record<string, unknown> = {
      getInfo: {
        ...testUser,
        perms: [
          'dev_generator_select',
          'dev_generator_insert',
          'dev_generator_create',
          'dev_generator_createMenu',
          'system_menu_select',
          'system_dict_select',
        ],
      },
      findMenuTree: [
        ...testMenus,
        { path, title: '代码生成器', component: 'views/modules/generator/table/index' },
      ],
      findPage: { total: 0, rows: [] },
      getDictListByCode: [],
      matches: [],
      unread: 0,
      capabilities: { localModel: true },
      draft: {
        tableName: 'biz_customer',
        comments: '客户管理',
        fields: [
          {
            name: 'industry',
            label: '行业',
            type: 'varchar',
            inList: true,
            inForm: true,
            query: false,
            required: false,
            dictionary: 'industry',
          },
        ],
      },
      getFieldTypes: ['varchar', 'int', 'bigint', 'datetime', 'char'],
      getJavaFieldTypesBySafety: {},
      insert: id,
      list: [],
      getByTableId: log,
      findList: [{ id: '10', type: '1', menuName: '测试目录' }],
      menuPreview: {
        parent: '测试目录',
        title: '客户管理',
        path: '/gentest/customer',
        fingerprint: 'sample',
        menu: {
          url: 'customer',
          component: 'views/modules/crm/customer/index',
          buttons: [{ title: '查看', permission: 'crm_customer_select' }],
        },
      },
    }
    if (action === 'validate') data.validate = req.postDataJSON()
    if (action === 'insert') {
      const col = req.postDataJSON().columnList.at(-1)
      expect(col.showType).toBe('0')
      expect(col.dictTypeCode || '').toBe('')
      writes.push(action)
    }
    if (action === 'getByTableId' || action === 'menuPreview' || action === 'confirmMenu')
      expect(url.searchParams.get('tableId')).toBe(id)
    if (action === 'confirmMenu') {
      expect(url.searchParams.get('fingerprint')).toBe('sample')
      expect(url.searchParams.get('menuParentId')).toBe('10')
      writes.push(action)
    }
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  const main = await view(page, path)
  await main.getByText('AI 业务设计').click()
  const dialog = panel(page)
  const button = (name: string | RegExp) => dialog.getByRole('button', { name, exact: true })
  for (const name of ['客户管理', '生成草稿', '第 1 行智能字典']) await button(name).click()
  await expect(dialog).toContainText('请联系有字典新增权限的管理员')
  await expect(button('新建字典')).toHaveCount(0)
  await button('返回草稿').click()
  for (const name of ['改用文本输入', '确认带入向导', '下一步', '下一步']) await button(name).click()
  expect(writes).toEqual([])
  await button(/^保\s*存$/).click()
  await expect(dialog.getByText('模块接入', { exact: true })).toBeVisible()
  await expect(button('生成菜单')).toBeDisabled()
  await expect(button('同步预览')).toHaveCount(0)
  expect(writes).toEqual(['insert'])
  log = { moduleName: 'crm', subModuleName: 'customer' }
  await button('生成代码').click()
  await expect(dialog.getByLabel('模块名', { exact: true })).toHaveValue('crm')
  await page.keyboard.press('Escape')
  await button('生成菜单').click()
  await dialog.locator('[aria-label="上级菜单"]').first().click()
  await page.getByText('测试目录', { exact: true }).filter({ visible: true }).last().click()
  await button('预览菜单').click()
  await expect(dialog).toContainText('crm_customer_select')
  await expect(dialog).toContainText('生产环境中不可见')
  expect(writes).toEqual(['insert'])
  await button('确认创建').click()
  await expect(dialog).toContainText('尚未给角色授权')
  expect(writes).toEqual(['insert', 'confirmMenu'])
})

test('自定义模型配置加密提交、换址重填密钥，单一生成入口按平台配置调用', async ({ page }, info) => {
  const path = '/custom-model'
  const host = 'models.example.invalid',
    endpoint = 'https://' + host
  const key = generateKeyPairSync('rsa', { modulusLength: 2048 })
    .publicKey.export({ type: 'spki', format: 'der' })
    .toString('base64')
  const secret = 'fixture-' + key.slice(-24)
  let saved = false
  let checks = 0
  const drafts: unknown[] = []
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  await page.route('**/opsli-boot/**', async (route) => {
    const req = route.request(),
      action = new URL(req.url()).pathname.split('/').pop()!
    const data: Record<string, unknown> = {
      getInfo: {
        ...testUser,
        perms: ['dev_generator_select', 'dev_generator_model', 'dev_generator_insert'],
      },
      findMenuTree: [
        ...testMenus,
        { path, title: '代码生成器', component: 'views/modules/generator/table/index' },
      ],
      findPage: { total: 0, rows: [] },
      getDictListByCode: [],
      unread: 0,
      'public-key': key,
      configuration: {
        models: [],
        configured: false,
        customReady: true,
        permitted: saved,
        usedToday: 0,
        keyConfigured: saved,
        endpoint: saved ? endpoint : '',
        setting: {
          model: saved ? 'alpha' : '',
          enabled: saved,
          version: saved ? 1 : 0,
          dailyLimit: 10,
          timeoutSeconds: 10,
        },
      },
      capabilities: { remoteModel: saved, localModel: false, model: 'alpha', host, version: 1 },
      getFieldTypes: ['varchar'],
      getJavaFieldTypesBySafety: {},
      custom: true,
      test: { model: 'alpha', elapsedMs: 12, tokens: 31 },
    }
    if (action === 'capabilities') {
      checks++
      if (checks === 1) return route.fulfill({ json: { code: 50181, msg: '配置暂不可用' } })
      if (checks === 2) data.capabilities = { localModel: false, remoteModel: false }
    }
    if (action === 'custom') {
      const body = req.postDataJSON()
      expect(body).toEqual({ encryptData: expect.any(String) })
      expect(Buffer.from(body.encryptData, 'base64').length).toBeGreaterThanOrEqual(256)
      expect(req.postData()).not.toContain(secret)
      saved = true
    }
    if (action === 'test') expect(req.postDataJSON()).toEqual({ version: 1 })
    if (action === 'draft') {
      drafts.push(req.postDataJSON())
      return route.fulfill({ json: { code: 50181, msg: '请稍后再试' } })
    }
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  const main = await view(page, path)
  {
    await main.getByRole('button', { name: 'AI 管理' }).click()
    const dialog = page.locator('.model-manager')
    const button = (name: string) => dialog.getByRole('button', { name, exact: true })
    await button('配置自定义服务').click()
    const address = dialog.getByLabel('API 地址'),
      password = dialog.getByLabel('API Key')
    await address.fill('http://localhost/v1')
    await expect(password).toHaveAttribute('placeholder', /可留空/)
    await address.fill('http://' + host)
    await dialog.getByLabel('模型名称').fill('alpha')
    await dialog.getByLabel('允许助手调用').click()
    await button('保存配置').click()
    await expect(dialog.getByRole('alert')).toContainText('HTTPS')
    await address.fill(endpoint)
    await button('保存配置').click()
    await expect(dialog.getByRole('alert')).toContainText('API Key')
    expect(saved).toBe(false)
    await password.fill(secret)
    await expect(button('测试连接')).toBeDisabled()
    await button('保存配置').click()
    await expect(dialog.getByText(/配置已保存/)).toBeVisible()
    await expect(password).toHaveValue('')
    await expect(password).toHaveAttribute('placeholder', /留空保留/)
    await button('测试连接').click()
    await expect(dialog.getByText(/连接成功.*Token 31/)).toBeVisible()
    await address.fill(endpoint + '/other')
    await button('保存配置').click()
    await expect(dialog.getByRole('alert')).toContainText('API Key')
    await address.fill(endpoint)
    await view(page, path)
  }
  const dialog = panel(page)
  const button = (name: string) => dialog.getByRole('button', { name, exact: true })
  await main.getByText('AI 业务设计').click()
  await expect(dialog).toContainText('读取模型配置失败')
  const description = '我要管理开票记录，帮我设计一张表'
  await dialog.locator('textarea').fill(description)
  await expect(button('生成草稿')).toHaveCount(0)
  await button('刷新配置').click()
  await expect(dialog).toContainText('暂无可用模型')
  await expect(button('生成草稿')).toHaveCount(0)
  await button('刷新配置').click()
  await expect(dialog).toContainText(host)
  await expect(dialog).toContainText('可能计费')
  await expect(dialog.getByRole('button', { name: /生成/ })).toHaveCount(1)
  await expect(dialog).not.toContainText('离线')
  await expect(dialog.locator('textarea')).toHaveValue(description)
  expect(drafts).toHaveLength(0)
  await button('生成草稿').click()
  await expect(dialog.getByText('请稍后再试')).toBeVisible()
  expect(drafts).toEqual([{ mode: 'remote', description, version: 1 }])
  await expect(dialog.locator('textarea')).toHaveValue(description)
})

test('AI 连续修改按当前草稿预览，选择采纳后可撤销恢复', async ({ page }, info) => {
  const path = '/design-revision'
  const invoice = {
    name: 'invoice_no',
    label: '票号',
    type: 'varchar',
    required: false,
    inForm: true,
    inList: true,
    query: false,
    dictionary: '',
  }
  const notes = { ...invoice, name: 'notes', label: '备注', type: 'text' }
  const paid = { ...invoice, name: 'paid', label: '已收金额', type: 'decimal' }
  const draft = { tableName: 'biz_invoice', comments: '发票管理', fields: [invoice, notes] }
  const manual = { ...invoice, label: '发票号码' }
  const first = '票号必填，加已收金额，移除备注'
  const second = '去掉备注'
  const calls: string[] = []
  let attempts = 0
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  await page.route('**/opsli-boot/**', async (route) => {
    const req = route.request()
    const action = new URL(req.url()).pathname.split('/').pop()!
    if (req.method() === 'POST' && req.url().includes('/generator/')) calls.push(action)
    const data: Record<string, unknown> = {
      getInfo: { ...testUser, perms: ['dev_generator_select', 'dev_generator_insert'] },
      findMenuTree: [
        ...testMenus,
        { path, title: '代码生成器', component: 'views/modules/generator/table/index' },
      ],
      findPage: { total: 0, rows: [] },
      unread: 0,
      capabilities: { remoteModel: true, host: 'example.invalid', model: 'mock', version: 3 },
      draft,
      getFieldTypes: ['varchar', 'decimal', 'text'],
      getJavaFieldTypesBySafety: {},
    }
    if (action === 'revise') {
      attempts++
      const expected = { ...draft, fields: attempts === 1 ? [manual, notes] : [manual, notes, paid] }
      expect(req.postDataJSON()).toEqual({
        mode: 'remote',
        version: 3,
        instruction: attempts === 1 ? first : second,
        draft: expected,
      })
      if (attempts === 2) return route.fulfill({ json: { code: 50181, msg: '模型服务请求失败' } })
      if (attempts === 3) {
        await delayed
        return route
          .fulfill({ json: { code: 0, data: { ...draft, fields: [invoice] } } })
          .catch(() => undefined)
      }
      if (attempts === 4) return route.fulfill({ json: { code: 0, data: expected } })
      data.revise = {
        ...draft,
        fields: attempts === 1 ? [{ ...manual, required: true }, paid] : [manual, paid],
      }
    }
    if (action === 'validate') {
      expect(req.postDataJSON()).toEqual({ ...draft, fields: [manual, paid] })
      data.validate = req.postDataJSON()
    }
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  const main = await view(page, path)
  const dialog = panel(page)
  const button = (name: string | RegExp) => dialog.getByRole('button', { name, exact: true })
  const field = (i: number) => dialog.getByLabel('第 ' + i + ' 行字段描述')
  await main.getByText('AI 业务设计').click()
  await button('发票管理').click()
  await button('生成草稿').click()
  await expect(button('第 1 行智能字典')).toHaveCount(0)
  await field(1).fill('临时标题')
  await button(/撤\s*销/).click()
  await expect(field(1)).toHaveValue(invoice.label)
  await field(1).fill(manual.label)
  await expect(button(/恢\s*复/)).toBeDisabled()
  await button('让 AI 修改').click()
  await expect(dialog).toContainText('字段配置和本次修改要求')
  await dialog.getByLabel('修改要求').fill(first)
  expect(calls).toEqual(['draft'])
  await button('预览修改').click()
  await expect(dialog).toContainText('必填 否 → 是')
  await expect(dialog.getByLabel('删除 备注')).not.toBeChecked()
  await dialog.getByLabel('修改 发票号码').uncheck()
  await page.setViewportSize({ width: 390, height: 844 })
  await button('下一页变更').click()
  await expect(dialog.getByLabel('新增 已收金额')).toBeChecked()
  expect(
    await dialog.locator('.design-assistant').evaluate((e) => e.scrollWidth - e.clientWidth),
  ).toBeLessThanOrEqual(1)
  await button('采纳所选').click()
  await expect(field(3)).toHaveValue('已收金额')
  await page.setViewportSize({ width: 1440, height: 900 })
  await button(/撤\s*销/).click()
  await expect(field(3)).toHaveCount(0)
  await expect(field(1)).toHaveValue(manual.label)
  await button(/恢\s*复/).click()
  await expect(field(3)).toHaveValue('已收金额')
  await button('让 AI 修改').click()
  await dialog.getByText('查看最近的需求').click()
  await expect(dialog.getByText(first)).toBeVisible()
  await dialog.getByLabel('修改要求').fill(second)
  await button('预览修改').click()
  await expect(dialog.getByRole('alert')).toContainText('模型服务请求失败')
  await expect(dialog.getByLabel('修改要求')).toHaveValue(second)
  await button('预览修改').click()
  await expect.poll(() => attempts).toBe(3)
  try {
    await button('停止等待').click()
    await expect(dialog.getByRole('alert')).toContainText('已停止等待')
  } finally {
    release()
  }
  await expect(dialog.getByLabel('修改要求')).toHaveValue(second)
  await button('预览修改').click()
  await expect(dialog.getByRole('alert')).toContainText('没有字段变化')
  await button('预览修改').click()
  await button('采纳所选').click()
  await expect(dialog.getByRole('alert')).toContainText('请勾选')
  await button('放弃建议').click()
  await expect(field(2)).toHaveValue('备注')
  await button('让 AI 修改').click()
  await button('预览修改').click()
  await dialog.getByLabel('删除 备注').check()
  await button('采纳所选').click()
  await expect(dialog).toContainText('确认从草稿移除')
  await button(/^确\s*认$/).click()
  await expect(field(2)).toHaveValue('已收金额')
  await button('确认带入向导').click()
  await expect(dialog.getByText('新增数据表')).toBeVisible()
  expect(calls).toEqual(['draft', ...Array(6).fill('revise'), 'validate'])
})

test('智能字典复用、校验、取消、新建及撤销恢复只生成一次', async ({ page }, info) => {
  const path = '/design-dictionary'
  const paid = {
    name: 'is_paid',
    label: '是否回款',
    type: 'varchar',
    required: false,
    inForm: true,
    inList: true,
    query: true,
    dictionary: '',
  }
  const options = [
    { label: '待出票', value: 'pending' },
    { label: '已出票', value: 'issued' },
  ]
  const status = {
    ...paid,
    name: 'invoice_status',
    label: '开票状态',
    dictionary: 'invoice_status',
    options,
  }
  const draft = { tableName: 'biz_invoice', comments: '发票管理', fields: [paid, status] }
  const created = { code: 'tdict_invoice_status', name: '开票状态', shared: false, rank: 0 }
  const calls: string[] = []
  const writes: unknown[] = []
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  await page.route('**/opsli-boot/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      action = url.pathname.split('/').pop()!
    if (req.method() === 'POST' && url.pathname.includes('/generator/')) calls.push(action)
    const code = url.searchParams.get('typeCode')
    const data: Record<string, unknown> = {
      getInfo: {
        ...testUser,
        perms: ['dev_generator_select', 'dev_generator_insert', 'system_dict_select', 'system_dict_insert'],
      },
      findMenuTree: [
        ...testMenus,
        { path, title: '代码生成器', component: 'views/modules/generator/table/index' },
      ],
      findPage: { total: 0, rows: [] },
      unread: 0,
      capabilities: { remoteModel: true, host: 'example.invalid', model: 'mock', version: 3 },
      draft,
      getFieldTypes: ['varchar'],
      getJavaFieldTypesBySafety: {},
      matches:
        url.searchParams.get('code') === 'is_paid' && !url.searchParams.get('search')
          ? [{ code: 'no_yes', name: '否是', shared: true, rank: 2 }]
          : [],
      getDictListByCode:
        code === 'no_yes'
          ? [
              { dictName: '否', dictValue: '0' },
              { dictName: '是', dictValue: '1' },
            ]
          : code === created.code && writes.length
            ? [
                { dictName: '待开票', dictValue: 'pending' },
                { dictName: '已出票', dictValue: 'issued' },
              ]
            : [],
      create: created,
    }
    if (action === 'create') writes.push(req.postDataJSON())
    if (action === 'validate') {
      data.validate = req.postDataJSON()
      expect(req.postDataJSON().fields.map((f: { dictionary: string }) => f.dictionary)).toEqual([
        'no_yes',
        created.code,
      ])
    }
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  const main = await view(page, path)
  const dialog = panel(page)
  const button = (name: string | RegExp) => dialog.getByRole('button', { name, exact: true })
  const code = (i: number) => dialog.getByLabel('第 ' + i + ' 行字典编号建议')
  await main.getByText('AI 业务设计').click()
  await button('发票管理').click()
  await button('生成草稿').click()
  await button('第 1 行智能字典').click()
  await expect(dialog.getByText('否', { exact: true })).toBeVisible()
  await dialog.getByLabel('搜索字典').fill('不存在')
  await dialog.getByLabel('搜索字典').press('Enter')
  await expect(dialog).toContainText('没有匹配项')
  await dialog.getByLabel('搜索字典').fill('')
  await dialog.getByLabel('搜索字典').press('Enter')
  await button('关联所选').click()
  await expect(code(1)).toHaveValue('no_yes')
  await button('第 2 行智能字典').click()
  await button('新建字典').click()
  await page.setViewportSize({ width: 390, height: 844 })
  const first = dialog.getByLabel('选项 1 名称')
  await expect(first).toHaveValue('待出票')
  await expect(dialog).toContainText('模型建议')
  await expect
    .poll(() =>
      first.evaluate((input) => {
        const remove = input.parentElement!.querySelector('button')!
        return Math.abs(input.getBoundingClientRect().top - remove.getBoundingClientRect().top)
      }),
    )
    .toBeLessThanOrEqual(2)
  await first.fill('已出票')
  await button('创建并关联').click()
  await expect(dialog).toContainText('名称或值重复')
  expect(
    await dialog.locator('.design-assistant').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1)
  await first.fill('待开票')
  await button('创建并关联').click()
  await page
    .getByRole('button', { name: /^取\s*消$/ })
    .last()
    .click()
  expect(writes).toHaveLength(0)
  await expect(first).toHaveValue('待开票')
  await button('创建并关联').click()
  await page
    .getByRole('button', { name: /^确\s*认$/ })
    .last()
    .click()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(code(2)).toHaveValue(created.code)
  expect(writes).toEqual([
    { code: 'invoice_status', name: '开票状态', options: [{ ...options[0], label: '待开票' }, options[1]] },
  ])
  await button(/撤\s*销/).click()
  await expect(code(2)).toHaveValue('invoice_status')
  await button(/恢\s*复/).click()
  await expect(code(2)).toHaveValue(created.code)
  await button('确认带入向导').click()
  await expect.poll(() => calls).toEqual(['draft', 'create', 'validate'])
})

test('AI 主子表按表选取差异、连续修改、校验和撤销恢复不追加请求', async ({ page }, info) => {
  const path = '/design-pair'
  const notes = {
    name: 'notes',
    label: '备注',
    type: 'varchar',
    required: false,
    query: false,
    inList: true,
    inForm: true,
    dictionary: '',
  }
  const detail = { tableName: 'biz_item', comments: '商品明细', foreignKey: 'invoice_id', fields: [notes] }
  const draft = { tableName: 'biz_invoice', comments: '发票', fields: [notes], detail }
  const manual = {
    ...draft,
    comments: '开票记录',
    detail: { ...detail, foreignKey: 'bill_id', tableName: 'biz_line' },
  }
  const accepted = { ...manual, detail: { ...manual.detail, fields: [{ ...notes, label: '行备注' }] } }
  const revised = { ...accepted, fields: [{ ...notes, label: '发票备注' }] }
  const calls: string[] = []
  let turns = 0
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  await page.route('**/opsli-boot/**', async (route) => {
    const req = route.request(),
      action = new URL(req.url()).pathname.split('/').pop()!
    if (req.method() === 'POST' && req.url().includes('/generator/')) calls.push(action)
    const data: Record<string, unknown> = {
      getInfo: { ...testUser, perms: ['dev_generator_select', 'dev_generator_insert'] },
      findMenuTree: [
        ...testMenus,
        { path, title: '代码生成器', component: 'views/modules/generator/table/index' },
      ],
      findPage: { total: 0, rows: [] },
      unread: 0,
      capabilities: {
        remoteModel: true,
        host: 'example.invalid',
        model: 'mock',
        version: 3,
        relations: true,
      },
      draft,
      revise: revised,
      validate: revised,
    }
    if (action === 'draft')
      expect(req.postDataJSON()).toMatchObject({
        mode: 'remote',
        version: 3,
        relations: true,
        description: expect.stringContaining('多行明细'),
      })
    if (action === 'revise') expect(req.postDataJSON().draft).toEqual(turns++ === 0 ? manual : accepted)
    if (action === 'validate') expect(req.postDataJSON()).toEqual(revised)
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  const main = await view(page, path)
  const dialog = panel(page)
  const button = (name: string | RegExp) => dialog.getByRole('button', { name, exact: true })
  const field = dialog.getByLabel('第 1 行字段描述')
  const key = dialog.getByLabel('子表关联字段')
  await main.getByText('AI 业务设计').click()
  await button('发票与明细').click()
  await button('生成草稿').click()
  await expect(button(/^主表 ·/)).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByLabel('表描述', { exact: true }).fill('开票记录')
  await key.fill('notes')
  await button('让 AI 修改').click()
  await expect(dialog.getByRole('alert')).toContainText('关联字段与业务字段冲突')
  await expect(button(/^子表 ·/)).toHaveAttribute('aria-pressed', 'true')
  await key.fill('bill_id')
  const name = dialog.getByLabel('表名', { exact: true })
  await name.fill(draft.tableName)
  await button('校验主子表').click()
  await expect(dialog.getByRole('alert')).toContainText('不能相同')
  await name.fill('biz_line')
  await button(/^主表 ·/).click()
  await expect(name).toHaveValue(draft.tableName)
  expect(calls).toEqual(['draft'])
  await button('让 AI 修改').click()
  await dialog.getByLabel('修改要求').fill('主表备注改发票备注，子表备注改行备注')
  await button('预览修改').click()
  await dialog.getByLabel('修改 主表 发票备注').uncheck()
  await expect(dialog.getByLabel('修改 子表 行备注')).toBeChecked()
  await button('采纳所选').click()
  await expect(field).toHaveValue('行备注')
  await button(/撤\s*销/).click()
  await expect(field).toHaveValue('备注')
  await button(/恢\s*复/).click()
  await expect(field).toHaveValue('行备注')
  await button(/^主表 ·/).click()
  await expect(field).toHaveValue('备注')
  await button('让 AI 修改').click()
  await dialog.getByLabel('修改要求').fill('主表备注改发票备注')
  await button('预览修改').click()
  await button('采纳所选').click()
  await expect(field).toHaveValue('发票备注')
  if (process.env.OPSLI_SHOTS)
    await page.screenshot({ path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-pair.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  await button(/^子表 ·/).click()
  await expect(field).toHaveValue('行备注')
  await expect(key).toHaveValue('bill_id')
  expect(
    await dialog.locator('.design-assistant').evaluate((e) => e.scrollWidth - e.clientWidth),
  ).toBeLessThanOrEqual(1)
  await button('校验主子表').click()
  await expect(dialog).toContainText('主子表校验通过')
  if (process.env.OPSLI_SHOTS)
    await page.screenshot({ path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-mobile.png' })
  await button('移除子表').click()
  await button(/^确\s*认$/).click()
  await expect(button('确认带入向导')).toBeVisible()
  await expect(field).toHaveValue('发票备注')
  await button(/撤\s*销/).click()
  await expect(field).toHaveValue('行备注')
  await expect(key).toHaveValue('bill_id')
  await button(/恢\s*复/).click()
  await button('添加子表').click()
  await expect(key).toHaveValue('invoice_id')
  await expect(field).toHaveValue('')
  await field.fill('数量')
  await dialog.getByLabel('第 1 行字段名', { exact: true }).fill('amount')
  await button(/^主表 ·/).click()
  await expect(field).toHaveValue('发票备注')
  await button(/^子表 ·/).click()
  await expect(field).toHaveValue('数量')
  await button('新增字段').click()
  const second = dialog.getByLabel('第 2 行字段描述')
  await second.fill('金额')
  await button(/^主表 ·/).click()
  await button(/撤\s*销/).click()
  await expect(second).toHaveValue('')
  await button(/恢\s*复/).click()
  await expect(second).toHaveValue('金额')
  expect(calls).toEqual(['draft', 'revise', 'revise', 'validate'])
})

for (const mode of ['成功', '预览重试', '只保存']) {
  test('AI 关联保存与生成预览 · ' + mode, async ({ page }, info) => {
    const path = '/design-save'
    const item = {
      name: 'amount',
      label: '金额',
      type: 'decimal',
      required: true,
      query: false,
      inList: true,
      inForm: true,
      dictionary: '',
    }
    const draft = {
      tableName: 'biz_invoice',
      comments: '发票',
      fields: [item],
      detail: { tableName: 'biz_line', comments: '发票行', fields: [item], foreignKey: 'invoice_id' },
    }
    const parent = {
      id: '2100000000000000001',
      tableName: draft.tableName,
      comments: draft.comments,
      tableType: '0',
    }
    const detail = {
      id: '2100000000000000002',
      tableName: draft.detail.tableName,
      comments: draft.detail.comments,
      tableType: '0',
    }
    const templateId = info.project.name === 'arco' ? '2050101000000000100' : '2050101000000000200'
    const calls: string[] = []
    let saved = false,
      failed = false
    await page.addInitScript(
      (key) => localStorage.setItem(key, 'mock'),
      'opsli-' + info.project.name + '-session',
    )
    await page.route('**/opsli-boot/**', async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        action = url.pathname.split('/').pop()!
      if (req.method() === 'POST' && url.pathname.includes('/generator/')) calls.push(action)
      const perms = ['dev_generator_select', 'dev_generator_insert']
      if (mode !== '只保存') perms.push('dev_generator_create')
      const data: Record<string, unknown> = {
        getInfo: { ...testUser, perms },
        findMenuTree: [
          ...testMenus,
          { path, title: '代码生成器', component: 'views/modules/generator/table/index' },
        ],
        findPage: saved ? { total: 2, rows: [parent, detail] } : { total: 0, rows: [] },
        unread: 0,
        capabilities: { localModel: true, relations: true, saveRelations: true, version: 1 },
        draft,
        save: { main: parent, detail, foreignKey: 'invoice_id' },
        list: [],
        get: {
          ...detail,
          columnList: [{ fieldName: 'invoice_id', javaType: 'String', fieldType: 'bigint' }],
        },
        preview: {
          stamp: '20260101000000',
          fingerprint: 'verified',
          changes: ['SAME', 'CHANGED'],
          files: [
            { path: 'server/BizInvoice.java', content: 'class BizInvoice {}' },
            { path: 'web/resource.ts', content: 'export const resource = {}' },
          ],
        },
      }
      if (action === 'save') {
        expect(url.pathname).toContain('/design/relation/save')
        expect(req.postDataJSON()).toEqual(mode === '预览重试' ? { ...draft, multiTenant: true } : draft)
        if (mode === '成功' && !failed) {
          failed = true
          return route.fulfill({ json: { code: 50181, msg: '子表名已存在，请更换或刷新列表' } })
        }
        saved = true
      }
      if (action === 'preview') {
        expect(saved).toBe(true)
        expect(Object.fromEntries(url.searchParams)).toMatchObject({
          tableId: parent.id,
          childTableId: detail.id,
          foreignKey: 'invoice_id',
          moduleName: 'biz',
          subModuleName: 'invoice',
          templateId,
        })
        if (mode === '预览重试' && !failed) {
          failed = true
          return route.fulfill({ json: { code: 50149, msg: '模板暂不可用' } })
        }
      }
      if (url.pathname.endsWith('/design/relation/get')) {
        expect(url.searchParams.get('tableId')).toBe(parent.id)
        data.get = { childTableId: detail.id, foreignKey: 'invoice_id' }
      }
      if (url.pathname.endsWith('/template/findPage'))
        data.findPage = {
          total: 1,
          rows: [
            {
              id: templateId,
              tempName: info.project.name === 'arco' ? 'ReactArcoDesign' : 'ReactAntDesign',
            },
          ],
        }
      if (action === 'create' || action === 'sync' || action === 'confirmMenu') calls.push('unexpected')
      await route.fulfill({ json: { code: 0, data: data[action] } })
    })
    const main = await view(page, path)
    await main.getByText('AI 业务设计').click()
    const dialog = panel(page)
    const button = (name: string | RegExp) => dialog.getByRole('button', { name, exact: true })
    await button('发票与明细').click()
    await button('生成草稿').click()
    if (mode === '预览重试') {
      await dialog.getByLabel('启用多租户', { exact: true }).click()
      await expect(dialog).toContainText('主表和子表按登录租户隔离')
    }
    const save = button(mode === '只保存' ? '保存主子表' : '保存并预览代码')
    await save.click()
    await expect(dialog).toContainText('biz_invoice.id → biz_line.invoice_id')
    await button(/^取\s*消$/).click()
    await expect(save).toBeVisible()
    expect(calls).toEqual(['draft'])
    async function commit() {
      await save.click()
      await button(/^确\s*认$/).click()
    }
    await commit()
    if (mode === '只保存') {
      await expect(dialog).toHaveCount(0)
      await expect(main.getByText('biz_line', { exact: true })).toBeVisible()
      expect(calls).toEqual(['draft', 'save'])
      return
    }
    if (mode === '成功') {
      await expect(dialog.getByRole('alert')).toContainText('子表名已存在')
      await expect(dialog.getByLabel('子表关联字段')).toHaveValue('invoice_id')
      expect(calls).toEqual(['draft', 'save'])
      await commit()
    } else {
      await expect(dialog).toContainText('主子表及关联已保存')
      await expect(dialog).toContainText('模板暂不可用')
      await expect(dialog).toContainText('biz_invoice.id → biz_line.invoice_id')
      await button('下一步').click()
    }
    await expect(dialog).toContainText('代码预览 · 2')
    await expect(dialog).toContainText('已选 2 / 2')
    await button('仅选增量').click()
    await expect(dialog).toContainText('已选 1 / 2')
    await expect(dialog.getByLabel('生成源码', { exact: true })).toContainText('export const resource')
    await expect(dialog.getByLabel('生成 web/resource.ts')).toBeChecked()
    await button('全选').click()
    await button('参数核对').click()
    await expect(dialog).toContainText('biz_invoice.id → biz_line.invoice_id')
    if (process.env.OPSLI_SHOTS && mode === '成功')
      await page.screenshot({ path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-linked.png' })
    await button('上一步').click()
    await expect(dialog.getByLabel('子模块名', { exact: true })).toHaveValue('invoice')
    await expect(dialog).toContainText('biz_invoice.id → biz_line.invoice_id')
    expect(calls).toEqual(
      mode === '成功' ? ['draft', 'save', 'save', 'preview'] : ['draft', 'save', 'preview', 'preview'],
    )
    if (mode === '成功') {
      await page.keyboard.press('Escape')
      const row = main.getByRole('row').filter({ hasText: 'biz_invoice' })
      await rowAction(page, row, '生成代码')
      await expect(dialog).toContainText('biz_invoice.id → biz_line.invoice_id')
      await expect(dialog.getByLabel('子模块名', { exact: true })).toHaveValue('invoice')
      expect(calls).toEqual(['draft', 'save', 'save', 'preview'])
    }
  })
}

test('生成发票页面的明细维护、跨单拦截和主表删除保护', async ({ page, browser }, info) => {
  test.skip(!writes || process.env.OPSLI_INVOICE !== 'yes', '限已安装发票样例的隔离库')
  await page.goto('/')
  await enter(page)
  const main = await view(page, '/biz/invoice')
  const upgraded = process.env.OPSLI_INVOICE_DELTA === 'yes'
  const key = 'INV' + Date.now()
  const row = (suffix: string) =>
    main
      .locator('tbody tr')
      .filter({ hasText: key + suffix })
      .first()
  const drawer = page.locator('.opsli-drawer:visible')
  const modal = page.locator('.arco-modal:visible,.ant-modal:visible').last()
  const line = (amount: string) => drawer.locator('tbody tr').filter({ hasText: amount }).first()
  for (const suffix of ['A', 'B']) {
    await main.getByText('新增', { exact: true }).first().click()
    await modal.getByPlaceholder('发票号码').fill(key + suffix)
    const date = modal.getByRole('textbox', { name: '开票日期' })
    await date.fill('2026-03-18')
    await date.press('Enter')
    await save(page)
    await expect(row(suffix)).toBeVisible()
  }
  async function open(suffix: string) {
    const loaded = page.waitForResponse(
      (r) => r.url().includes('/details/') && r.url().includes('/findPage'),
    )
    await rowAction(page, row(suffix), '关联明细')
    await expect(drawer).toContainText(key + suffix)
    return loaded
  }
  async function closeDrawer() {
    await page.keyboard.press('Escape')
    await expect(drawer).toHaveCount(0)
  }
  async function add(amount: string) {
    await drawer.getByText('新增', { exact: true }).click()
    await expect(modal.getByText('主表编号')).toHaveCount(0)
    await modal.locator('[aria-label="数量"]').fill('2')
    await modal.getByPlaceholder('金额').fill(amount)
    if (upgraded) await modal.getByPlaceholder('行备注').fill('明细 ' + amount)
    await modal.getByRole('button', { name: /保\s*存/ }).click()
    await expect(line(amount)).toBeVisible()
    await expect(modal).toHaveCount(0)
  }
  const a = await open('A')
  await add('18.25')
  await add('30.55')
  await rowAction(page, line('18.25'), '详情')
  await expect(modal.locator('dd')).toHaveText(upgraded ? ['2', '18.25', '明细 18.25'] : ['2', '18.25'])
  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  await rowAction(page, line('18.25'), '编辑')
  await modal.getByPlaceholder('金额').fill('19.75')
  if (upgraded) await modal.getByPlaceholder('行备注').fill('调整后')
  await modal.getByRole('button', { name: /保\s*存/ }).click()
  await expect(line('19.75')).toBeVisible()
  if (upgraded) await expect(line('19.75')).toContainText('调整后')
  await expect(modal).toHaveCount(0)
  if (process.env.OPSLI_SHOTS)
    await page.screenshot({ path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-invoice.png' })
  await closeDrawer()
  const b = await open('B')
  expect((await b.json()).data.rows).toHaveLength(0)
  await expect(line('19.75')).toHaveCount(0)
  const headers = { 'T-Authorization': (await a.request().headerValue('t-authorization'))! }
  const api = async (url: URL, data?: object, auth = headers) => {
    const response = await page.request.fetch(url.href, {
      headers: auth,
      method: data ? 'POST' : 'GET',
      data,
    })
    return response.json()
  }
  const first = new URL(a.url()),
    second = new URL(b.url())
  const records = (await api(first)).data.rows
  expect(records).toHaveLength(2)
  const source = records[0],
    other = second.pathname.split('/').at(-2)!
  expect(source.invoiceId).not.toBe(other)
  if (process.env.OPSLI_TENANT_FIXTURE) {
    const tenant = await browser.newPage({ baseURL: info.project.use.baseURL })
    try {
      await tenant.goto('/')
      const loaded = tenant.waitForRequest(
        (r) => r.url().includes('/opsli-boot/api/') && !!r.headers()['t-authorization'],
      )
      await enter(tenant, process.env.OPSLI_TENANT_FIXTURE, false)
      const auth = { 'T-Authorization': (await loaded).headers()['t-authorization'] }
      expect((await api(new URL('../../findPage?pageNo=1&pageSize=10', first), undefined, auth)).code).toBe(0)
      expect((await api(first, undefined, auth)).code).toBe(50150)
      expect((await api(new URL('get?id=' + source.id, first), undefined, auth)).code).toBe(50150)
      for (const action of ['insert', 'update', 'del?id=' + source.id]) {
        expect((await api(new URL(action, first), source, auth)).code).toBe(50150)
      }
      expect((await api(new URL('../../del?id=' + source.invoiceId, first), {}, auth)).code).toBe(50150)
      expect((await api(first)).data.rows).toHaveLength(2)
    } finally {
      await tenant.close()
    }
  }
  expect((await api(new URL('get?id=' + source.id + 'x', first))).code).toBe(50150)
  expect(
    (await api(new URL('update', first), { ...source, version: source.version + 1, quantity: 17 })).code,
  ).toBe(10107)
  expect((await api(new URL('get?id=' + source.id, first))).data.quantity).toBe(2)
  const foreign = { ...source, invoiceId: other }
  expect((await api(new URL('get?id=' + source.id, second))).code).toBe(50150)
  expect((await api(new URL('insert', second), source)).code).toBe(50150)
  expect((await api(new URL('update', second), foreign)).code).toBe(50150)
  expect((await api(new URL('update', first), foreign)).code).toBe(50150)
  expect((await api(new URL('del?id=' + source.id, second), {})).code).toBe(50150)
  expect((await api(new URL('../../delAll?ids=' + other + ',' + source.invoiceId, first), {})).code).toBe(
    50151,
  )
  expect((await api(second)).data.rows).toHaveLength(0)
  await add('52.45')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(line('52.45')).toBeVisible()
  const heading = drawer.getByRole('heading', { name: '发票号码 · ' + key + 'B' })
  await expect(heading).toBeInViewport({ ratio: 1 })
  if (process.env.OPSLI_SHOTS) {
    await expect(page.getByRole('alert')).toHaveCount(0)
    await page.screenshot({ path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-narrow.png' })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await closeDrawer()
  await rowAction(page, row('A'), '删除')
  await modal.getByRole('button', { name: /确认删除/ }).click()
  await expect(page.getByText('请先删除关联明细', { exact: false }).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  if (process.env.OPSLI_INVOICE_VIEWER) {
    const reader = await browser.newPage({ baseURL: info.project.use.baseURL })
    try {
      await reader.goto('/')
      await enter(reader, process.env.OPSLI_INVOICE_VIEWER)
      const list = await view(reader, '/biz/invoice')
      const read = reader.waitForResponse(
        (r) => r.url().includes('/details/') && r.url().includes('/findPage'),
      )
      await rowAction(
        reader,
        list
          .locator('tbody tr')
          .filter({ hasText: key + 'A' })
          .first(),
        '关联明细',
      )
      const readHeaders = {
        'T-Authorization': (await (await read).request().headerValue('t-authorization'))!,
      }
      const panel = reader.locator('.opsli-drawer:visible')
      await expect(panel.getByText('19.75', { exact: true })).toBeVisible()
      await expect(panel.getByText(/^(新增|编辑|删除|更多)$/)).toHaveCount(0)
      await panel.getByText('详情', { exact: true }).first().click()
      await expect(reader.locator('.related-record')).toContainText('金额')
      for (const action of ['insert', 'update', 'del?id=' + source.id]) {
        expect((await api(new URL(action, first), source, readHeaders)).code).toBe(100210)
      }
    } finally {
      await reader.close()
    }
  }
  for (const [suffix, amounts] of [
    ['A', ['19.75', '30.55']],
    ['B', ['52.45']],
  ] as const) {
    await open(suffix)
    await expect(line(suffix === 'A' ? '52.45' : '19.75')).toHaveCount(0)
    for (const value of amounts) {
      await rowAction(page, line(value), '删除')
      await modal.getByRole('button', { name: /确认删除/ }).click()
      await expect(line(value)).toHaveCount(0)
      await expect(modal).toHaveCount(0)
    }
    await closeDrawer()
    await rowAction(page, row(suffix), '删除')
    await modal.getByRole('button', { name: /确认删除/ }).click()
    await expect(row(suffix)).toHaveCount(0)
    await expect(modal).toHaveCount(0)
  }
  expect((await api(first)).code).toBe(50150)
})

test('生成客户单表的租户隔离与平台开发工具边界', async ({ page, browser }, info) => {
  test.skip(!writes || !process.env.OPSLI_TENANT_FIXTURE, '限安装多租户样例的双租户隔离库')
  const other = await browser.newPage({ baseURL: info.project.use.baseURL })
  async function customer(client: Page, credentials: string) {
    await client.goto('/')
    await enter(client, credentials, false)
    const loaded = client.waitForRequest((r) => r.url().includes('/crm/customer/findPage'))
    const main = await view(client, '/biz/customer')
    const request = await loaded
    const headers = { 'T-Authorization': (await request.headerValue('t-authorization'))! }
    async function api(path: string, data?: object) {
      const url = new URL(path, request.url()).href
      const response = data
        ? await client.request.post(url, { headers, data })
        : await client.request.get(url, { headers })
      return response.json()
    }
    for (const action of [
      'table/findPage',
      'template/findPage',
      'models/configuration',
      'design/capabilities',
    ]) {
      expect((await api('../../generator/' + action)).code).toBe(100210)
    }
    const name = '客户' + Date.now()
    await main.getByText('新增', { exact: true }).first().click()
    await expect(panel(client)).not.toContainText('租户')
    await panel(client).getByPlaceholder('客户名称').fill(name)
    await save(client)
    await expect(main.locator('tbody tr').filter({ hasText: name }).first()).toBeVisible()
    const list = async () =>
      (await api('findPage?pageNo=1&pageSize=100')).data.rows as { id: string; customerName: string }[]
    const row = (await list()).find((item) => item.customerName === name)!
    expect(row).toBeDefined()
    expect(row).not.toHaveProperty('tenantId')
    return { api, row, list }
  }
  try {
    const a = await customer(page, fixture!)
    const b = await customer(other, process.env.OPSLI_TENANT_FIXTURE!)
    for (const [own, foreign] of [
      [a, b],
      [b, a],
    ]) {
      const id = foreign.row.id
      expect((await own.list()).some((item) => item.id === id)).toBe(false)
      expect((await own.api('get?id=' + id)).code).toBe(50150)
      expect((await own.api('update', { ...foreign.row, customerName: '越权' })).code).toBe(50150)
      expect((await own.api('del?id=' + id, {})).code).toBe(50150)
      expect((await own.api('delAll?ids=' + own.row.id + ',' + id, {})).code).toBe(50150)
      expect((await own.api('get?id=' + own.row.id)).data.customerName).toBe(own.row.customerName)
    }
    for (const { api, row } of [a, b]) expect((await api('del?id=' + row.id, {})).code).toBe(0)
  } finally {
    await other.close()
  }
})

test('平台开发者可选择业务表租户模式，已保存的租户字段锁定', async ({ page }, info) => {
  test.skip(!writes || process.env.OPSLI_GENERATOR_TENANCY !== 'yes', '限已配置多租户客户表的隔离库')
  await page.goto('/')
  await enter(page, fixture!, false)
  const main = await view(page, '/deve/generator/creater')
  await main.getByPlaceholder('表名', { exact: true }).fill('biz_customer')
  await main.getByRole('button', { name: /^查\s*询$/ }).click()
  const row = main.locator('tbody tr').filter({ has: page.getByText('biz_customer', { exact: true }) })
  await rowAction(page, row.first(), '编辑')
  const dialog = panel(page)
  await expect(dialog.getByText('已启用多租户', { exact: true })).toBeVisible()
  await expect(dialog.getByLabel('启用多租户', { exact: true })).toHaveCount(0)
  await dialog.getByPlaceholder('搜索字段或描述').fill('tenant_id')
  await expect(dialog.locator('.wizard-row input[value="tenant_id"]')).not.toBeEditable()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await main.getByText('新增', { exact: true }).first().click()
  await expect(dialog).toContainText('普通业务表')
  const toggle = dialog.getByLabel('启用多租户', { exact: true })
  await expect(toggle).not.toBeChecked()
  await toggle.click()
  await expect(toggle).toBeChecked()
  await expect(dialog).toContainText('业务表按登录租户隔离')
  if (process.env.OPSLI_SHOTS) {
    await page.screenshot({
      animations: 'disabled',
      path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-tenant.png',
    })
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(dialog.locator('.tenant-option')).toBeInViewport({ ratio: 1 })
  const overflow = await dialog.locator('.tenant-option').evaluate((e) => e.scrollWidth - e.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await expect(dialog).toContainText('普通业务表')
})

async function openFilterEditor(page: Page, main: Locator) {
  await main.getByRole('button', { name: 'AI 助手' }).click()
  await panel(page).getByRole('button', { name: '筛选编辑器' }).click()
}

test('AI 筛选先预览，编辑后确认，保存复用和取消不再请求模型', async ({ page }, info) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  const queries: URLSearchParams[] = []
  const calls: unknown[] = []
  let enabled = true
  await page.route('**/opsli-boot/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      p = url.pathname.split('/').pop()!
    if (p === 'findPage' && !url.searchParams.has('statsGroup')) queries.push(url.searchParams)
    if (p === 'parse') calls.push(req.postDataJSON())
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: { ...testUser, perms: ['gentest_carinfo_select'] },
      findMenuTree: [
        ...testMenus,
        { path: '/gentest/carinfo', title: '汽车信息', component: 'views/modules/gentest/carinfo/index' },
      ],
      findPage: {
        total: 1,
        rows: [{ id: '9', carBrand: url.searchParams.get('carBrand_LIKE') || '只留在列表' }],
      },
      capabilities: { enabled, remote: true, version: 3 },
      parse: { carBrand_LIKE: '星河', produceData_BEGIN: '2026-01-01', produceData_END: '2026-01-31' },
    }
    await route.fulfill({ json: { code: 0, data: data[p] } })
  })
  const main = await view(page, '/gentest/carinfo')
  await expect(main.getByText('只留在列表').first()).toBeVisible()
  const count = queries.length
  await expect(main.getByText('智能导入', { exact: true })).toHaveCount(0)
  const open = () => openFilterEditor(page, main)
  await open()
  const dialog = panel(page)
  await expect(dialog).toContainText('可能计费')
  await expect(dialog).not.toContainText('只留在列表')
  const text = '查一月生产的星河汽车'
  await dialog.getByRole('textbox').fill(text)
  await dialog.getByText('生成条件').click()
  await expect(dialog.getByText('品牌（包含）')).toBeVisible()
  expect(calls).toEqual([{ text, resource: 'gentest/carinfo', version: 3, remote: true }])
  expect(queries).toHaveLength(count)
  await dialog.getByPlaceholder('品牌（包含）').fill('星云')
  await dialog.getByText('上一步').click()
  await expect(dialog.getByRole('textbox')).toHaveValue(text)
  await dialog.getByText('返回预览', { exact: true }).click()
  await expect(dialog.getByPlaceholder('品牌（包含）')).toHaveValue('星云')
  await dialog.getByLabel('方案名称').fill('一月汽车')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await dialog.getByText('保存并查询').click()
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => queries.at(-1)?.get('carBrand_LIKE')).toBe('星云')
  expect(queries.at(-1)?.get('produceData_END')).toBe('2026-01-31')
  const saved = await page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('opsli-filters:'))
      .map((k) => localStorage.getItem(k))
      .join(''),
  )
  expect(saved).toContain('一月汽车')
  expect(saved).not.toContain(text)
  await main.getByRole('button', { name: /^重\s*置$/ }).click()
  await expect(main.getByText('只留在列表').first()).toBeVisible()
  await expect(main.getByPlaceholder('品牌', { exact: true })).toHaveValue('')
  await main.getByText(/常用筛选/).click()
  await dialog.getByLabel('应用一月汽车').click()
  await expect(main.getByText('星云', { exact: true }).first()).toBeVisible()
  await expect(main.getByPlaceholder('品牌', { exact: true })).toHaveValue('星云')
  await open()
  await expect(dialog).toContainText('可能计费')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(main.getByPlaceholder('品牌', { exact: true })).toHaveValue('星云')
  expect(calls).toHaveLength(1)
  const before = queries.length
  await open()
  await dialog.getByRole('textbox').fill(text)
  await dialog.getByText('生成条件').click()
  await expect(dialog.getByText('预览筛选条件')).toBeVisible()
  await page.keyboard.press('Escape')
  await page
    .getByRole('button', { name: /^确\s*认$/ })
    .last()
    .click()
  await expect(dialog).toHaveCount(0)
  await expect(main.getByPlaceholder('品牌', { exact: true })).toHaveValue('星云')
  expect(queries).toHaveLength(before)
  enabled = false
  await open()
  await expect(dialog).toContainText('模型暂不可用')
  await expect(dialog.getByText('生成条件')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await main.getByPlaceholder('品牌', { exact: true }).fill('银河')
  await main.getByRole('button', { name: /^查\s*询$/ }).click()
  await expect(main.getByText('银河', { exact: true }).first()).toBeVisible()
  expect(calls).toHaveLength(2)
})

test('智能导入按需匹配、复用方案、预检纠错，取消不写入', async ({ page }, info) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  const calls: string[] = []
  let invalid = true
  await page.route('**/opsli-boot/**', async (route) => {
    const req = route.request(),
      p = new URL(req.url()).pathname.split('/').pop()!
    if (req.url().includes('/excel/smart/') && req.method() === 'POST') calls.push(p)
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: { ...testUser, perms: ['gentest_carinfo_select', 'gentest_carinfo_import'] },
      findMenuTree: [
        ...testMenus,
        { path: '/gentest/carinfo', title: '汽车信息', component: 'views/modules/gentest/carinfo/index' },
      ],
      findPage: { total: 0, rows: [] },
      capabilities: { enabled: true, remote: true, version: 3 },
      inspect: {
        headers: ['汽车名称', '车款', '备注'],
        columns: [
          { key: 'carName', label: '汽车名称', kind: '文本', required: true },
          { key: 'carType', label: '车型', kind: '文本', required: true },
        ],
      },
      suggest: { 2: 'carType' },
      preview: {
        ticket: invalid ? '' : 'sample',
        preview: {
          total: 1,
          invalidRows: invalid ? 1 : 0,
          issues: invalid ? [{ row: 4, column: 2, field: '车型', message: '必填项不能为空' }] : [],
          samples: invalid ? [] : [{ row: 4, values: ['星河', '旅行车'] }],
        },
      },
      confirm: 1,
    }
    await route.fulfill({ json: { code: 0, data: data[p] } })
  })
  const main = await view(page, '/gentest/carinfo')
  const dialog = panel(page)
  const open = async () => main.getByText('智能导入', { exact: true }).click()
  const action = async (name: string) => dialog.getByRole('button', { name }).click()
  const load = async () => {
    await dialog.locator('input[type=file]').setInputFiles({
      name: '示例.xlsx',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('sample'),
    })
    await action('读取表头')
    await expect(dialog).toContainText('已匹配')
  }
  await open()
  await load()
  await expect(dialog).toContainText('尚未匹配必填字段「车型」')
  await expect(dialog).toContainText('可能计费')
  expect(calls).toEqual(['inspect'])
  await action('AI 匹配')
  await expect(dialog).toContainText('已匹配 2 / 3')
  await dialog.locator('.ant-select,.arco-select').last().click()
  await page
    .locator('.ant-select-item-option:visible,.arco-select-option:visible')
    .filter({ hasText: '忽略此列' })
    .first()
    .click()
  await action('上一步')
  await action('继续匹配')
  await expect(dialog).toContainText('已尝试匹配')
  await expect(dialog).toContainText('忽略此列')
  await action('保存映射方案')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(dialog).toContainText('已应用本机保存的方案')
  await expect.poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await action('开始预检')
  await expect(dialog).toContainText('必填项不能为空')
  await expect(dialog.getByText(/确认导入/)).toHaveCount(0)
  const file = page.waitForEvent('download')
  await action('下载错误报告')
  expect(readFileSync(await (await file).path(), 'utf8')).toContain('"4","2","车型","必填项不能为空"')
  await action('重新选择文件')
  invalid = false
  await load()
  await expect(dialog).toContainText('已应用本机保存的方案')
  await action('开始预检')
  await expect(dialog).toContainText('旅行车')
  await page.keyboard.press('Escape')
  await page
    .getByRole('button', { name: /^确\s*认$/ })
    .last()
    .click()
  await expect(dialog).toHaveCount(0)
  expect(calls).toEqual(['inspect', 'suggest', 'preview', 'inspect', 'preview'])
  await page.setViewportSize({ width: 1440, height: 900 })
  await open()
  await load()
  await action('开始预检')
  await action('确认导入 1 行')
  await expect(dialog).toHaveCount(0)
  expect(calls.slice(5)).toEqual(['inspect', 'preview', 'confirm'])
})

test('AI 追问沿用已生效条件，预览差异可编辑，撤销和重查隔离上下文', async ({ page }, info) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  const queries: URLSearchParams[] = []
  const calls: Record<string, unknown>[] = []
  const december = { produceData_BEGIN: '2026-12-01', produceData_END: '2026-12-31' }
  const november = { produceData_BEGIN: '2026-11-01', produceData_END: '2026-11-30' }
  const brand = { carBrand_LIKE: '星河' }
  const replies = [
    { ...brand, ...december },
    { ...brand, ...november },
    november,
    { carBrand_LIKE: '青禾' },
    {},
  ]
  await page.route('**/opsli-boot/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const p = url.pathname.split('/').pop()!
    if (p === 'findPage' && !url.searchParams.has('statsGroup')) queries.push(url.searchParams)
    if (p === 'parse') {
      calls.push(req.postDataJSON())
      await new Promise((resolve) => setTimeout(resolve, 150))
    }
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: { ...testUser, perms: ['gentest_carinfo_select'] },
      findMenuTree: [
        ...testMenus,
        { path: '/gentest/carinfo', title: '汽车信息', component: 'views/modules/gentest/carinfo/index' },
      ],
      findPage: {
        total: 1,
        rows: [
          {
            id: '9',
            carName:
              '列表结果-' +
              (url.searchParams.get('carBrand_LIKE') || '全部') +
              '-' +
              (url.searchParams.get('produceData_BEGIN') || '不限'),
            carBrand: '禁止外发的行',
          },
        ],
      },
      capabilities: { enabled: true, remote: true, version: 3 },
      parse: replies[calls.length - 1],
    }
    if (p === 'parse' && calls.length === 6)
      return route.fulfill({ json: { code: 50181, msg: '模型请求超时' } })
    await route.fulfill({ json: { code: 0, data: data[p] } })
  })
  const main = await view(page, '/gentest/carinfo')
  const open = () => openFilterEditor(page, main)
  const dialog = panel(page)
  const desc = dialog.locator('#ai-query')
  const brandInput = main.getByPlaceholder('品牌', { exact: true })
  await brandInput.fill('星河')
  await main.getByRole('button', { name: /^查\s*询$/ }).click()
  await expect.poll(() => queries.at(-1)?.get('carBrand_LIKE')).toBe('星河')
  await brandInput.fill('草稿')
  const original = queries.length
  const generate = async (text: string, restart = false) => {
    await open()
    await expect(dialog).toContainText('可能计费')
    if (restart) await dialog.getByText('重新查询', { exact: true }).click()
    await desc.fill(text)
    await dialog.getByText('生成条件').evaluate((button: HTMLButtonElement) => {
      button.click()
      button.click()
    })
    await expect(dialog.getByText('预览筛选条件')).toBeVisible()
  }
  const confirm = async () => {
    await dialog.getByText('确认查询', { exact: true }).click()
    await expect(dialog).toHaveCount(0)
  }
  await generate('只看十二月')
  expect(calls).toEqual([
    { resource: 'gentest/carinfo', current: brand, text: '只看十二月', remote: true, version: 3 },
  ])
  await expect(dialog.getByText('保留', { exact: true })).toHaveCount(1)
  await expect(dialog.getByText('新增', { exact: true })).toHaveCount(2)
  expect(queries).toHaveLength(original)
  await confirm()
  await expect.poll(() => queries.at(-1)?.get('produceData_END')).toBe('2026-12-31')
  await generate('改成十一月')
  expect(calls[1].current).toEqual({ ...brand, ...december })
  await expect(dialog.getByText('修改', { exact: true })).toHaveCount(2)
  await expect(dialog).toContainText('2026-12-01')
  await confirm()
  await expect.poll(() => queries.at(-1)?.get('produceData_BEGIN')).toBe('2026-11-01')
  await page.setViewportSize({ width: 390, height: 844 })
  await generate('不限品牌')
  expect(calls[2].current).toEqual({ ...brand, ...november })
  await expect(dialog.getByText('移除', { exact: true })).toBeVisible()
  const edit = dialog.getByPlaceholder('品牌（包含）')
  await edit.fill('星海')
  await expect(dialog.getByText('修改', { exact: true })).toBeVisible()
  await edit.clear()
  await expect.poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await confirm()
  await expect.poll(() => queries.at(-1)?.get('carBrand_LIKE')).toBeNull()
  await expect(main.getByText('列表结果-全部-2026-11-01').first()).toBeVisible()
  await open()
  await dialog.getByText('撤销上次修改').click()
  await expect(dialog).toHaveCount(0)
  // 命中列表缓存时无需额外请求，直接核对恢复的筛选和结果行。
  await expect(brandInput).toHaveValue('星河')
  await expect(main.getByText('列表结果-星河-2026-11-01').first()).toBeVisible()
  expect(calls).toHaveLength(3)
  await generate('只看青禾', true)
  expect(calls[3]).not.toHaveProperty('current')
  await expect(dialog.getByText('移除', { exact: true })).toHaveCount(2)
  await confirm()
  await expect.poll(() => queries.at(-1)?.get('carBrand_LIKE')).toBe('青禾')
  expect(queries.at(-1)?.get('produceData_END')).toBeNull()
  await generate('不限品牌')
  await expect(dialog.getByText('确认清空筛选')).toBeVisible()
  await dialog.locator('.ai-add .ant-select,.ai-add .arco-select').click()
  await page
    .locator('.ant-select-item-option:visible,.arco-select-option:visible')
    .filter({ hasText: '车型' })
    .click()
  await dialog.getByPlaceholder('车型（包含）').fill('旅行车')
  await expect(dialog.getByText('新增', { exact: true })).toBeVisible()
  await expect(dialog.getByText('确认查询', { exact: true })).toBeVisible()
  expect(calls).toHaveLength(5)
  await dialog.getByText('上一步').click()
  await dialog.getByText('重新查询', { exact: true }).click()
  await expect(dialog.getByText('返回预览', { exact: true })).toHaveCount(0)
  await desc.fill('超时测试')
  const count = queries.length
  await dialog.getByText('生成条件').click()
  await expect(dialog).toContainText('模型请求超时')
  await expect(desc).toHaveValue('超时测试')
  expect(calls).toHaveLength(6)
  expect(queries).toHaveLength(count)
  await page.keyboard.press('Escape')
  await page
    .getByRole('button', { name: /^确\s*认$/ })
    .last()
    .click()
  await expect(dialog).toHaveCount(0)
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(brandInput).toHaveValue('青禾')
  await main.getByRole('button', { name: /^重\s*置$/ }).click()
  await open()
  await expect(dialog.getByText('撤销上次修改')).toHaveCount(0)
  await expect(dialog.getByText('继续筛选')).toHaveCount(0)
})

test('AI 追问切换模块后丢弃晚到的旧响应', async ({ page }, info) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  let finish!: () => void
  const paused = new Promise<void>((resolve) => {
    finish = resolve
  })
  let calls = 0
  await page.route('**/opsli-boot/**', async (route) => {
    const p = new URL(route.request().url()).pathname.split('/').pop()!
    if (p === 'parse') {
      calls++
      await paused
    }
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: { ...testUser, perms: ['gentest_carinfo_select'] },
      findMenuTree: [
        ...testMenus,
        { path: '/gentest/carinfo', title: '汽车信息', component: 'views/modules/gentest/carinfo/index' },
      ],
      findPage: { total: 0, rows: [] },
      capabilities: { enabled: true, remote: false, version: 2 },
      parse: { carBrand_LIKE: '过期条件' },
    }
    await route.fulfill({ json: { code: 0, data: data[p] } })
  })
  const main = await view(page, '/gentest/carinfo')
  await main.getByPlaceholder('品牌', { exact: true }).fill('原品牌')
  await main.getByRole('button', { name: /^查\s*询$/ }).click()
  await openFilterEditor(page, main)
  await panel(page).locator('#ai-query').fill('换个品牌')
  await panel(page).getByText('生成条件').click()
  await expect.poll(() => calls).toBe(1)
  await page.evaluate(() => {
    location.hash = '#/index'
  })
  await expect(main).toHaveCount(0)
  finish()
  await page.evaluate(() => {
    location.hash = '#/gentest/carinfo'
  })
  await expect(main).toBeVisible()
  await expect(panel(page)).toHaveCount(0)
  await openFilterEditor(page, main)
  await expect(panel(page).locator('#ai-query')).toHaveValue('')
  await expect(panel(page)).not.toContainText('过期条件')
  expect(calls).toBe(1)
})

test('组合筛选按字段分组，翻页、方案重载和 AI 追问保留多值', async ({ page }, info) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  const queries: URLSearchParams[] = []
  const prompts: Record<string, unknown>[] = []
  const brands = ['星河,办公', '青禾商贸']
  let capabilities = 0
  await page.route('**/opsli-boot/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const p = url.pathname.split('/').pop()!
    const params = url.searchParams
    if (p === 'findPage' && !url.searchParams.has('statsGroup')) queries.push(params)
    if (p === 'parse') prompts.push(req.postDataJSON())
    if (p === 'capabilities') capabilities++
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: { ...testUser, perms: ['gentest_carinfo_select'] },
      findMenuTree: [
        ...testMenus,
        { path: '/gentest/carinfo', title: '汽车信息', component: 'views/modules/gentest/carinfo/index' },
      ],
      findPage: {
        total: 14,
        rows: [
          {
            id: '9',
            carName: (params.has('carBrand_LIKE') ? '当前页' : '未筛选页') + params.get('pageNo'),
          },
        ],
      },
      capabilities: { enabled: true, remote: false, version: 2 },
      parse: { carBrand_LIKE: [...brands, '极光'], carName_EQ: '样车' },
    }
    await route.fulfill({ json: { code: 0, data: data[p] } })
  })
  const main = await view(page, '/gentest/carinfo')
  const dialog = panel(page)
  await main.getByText('组合筛选', { exact: true }).click()
  await expect(dialog).toContainText('不同字段同时满足（且）')
  await dialog.getByPlaceholder('汽车名称（等于）').fill('样车')
  await dialog.getByPlaceholder('品牌（包含）', { exact: true }).fill(brands[0])
  await dialog.getByRole('button', { name: '品牌（包含）添加或条件' }).click()
  await dialog.getByText('确认查询', { exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('填写各项')
  const second = dialog.getByPlaceholder('品牌（包含）选项2')
  await second.fill(brands[0])
  await dialog.getByText('确认查询', { exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('重复')
  await second.fill(brands[1])
  await dialog.getByLabel('方案名称').fill('双品牌')
  await dialog.getByText('保存并查询').click()
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => queries.at(-1)?.getAll('carBrand_LIKE')).toEqual(brands)
  expect(queries.at(-1)?.get('carName_EQ')).toBe('样车')
  await expect(main.getByLabel('编辑品牌组合条件')).toContainText('星河,办公 或 青禾商贸')
  await main.locator('.arco-pagination,.ant-pagination').getByText('2', { exact: true }).first().click()
  await expect(main.getByText('当前页2').first()).toBeVisible()
  expect(queries.at(-1)?.getAll('carBrand_LIKE')).toEqual(brands)
  await main.getByText(/^常用筛选/).click()
  await expect(dialog.getByLabel('应用双品牌')).toContainText('且 品牌 (星河,办公 或 青禾商贸)')
  await dialog.getByLabel('重命名双品牌').click()
  await dialog.getByLabel('方案名称').fill('候选品牌')
  await dialog.getByLabel('方案名称').press('Enter')
  await expect(dialog.getByLabel('应用候选品牌')).toBeVisible()
  await page.reload()
  await main.getByText(/^常用筛选/).click()
  await dialog.getByLabel('调整候选品牌').click()
  await expect(dialog.getByPlaceholder('品牌（包含）选项2')).toHaveValue(brands[1])
  await expect(dialog.getByText('更新并查询')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(main.getByText('未筛选页1').first()).toBeVisible()
  await main.getByText(/^常用筛选/).click()
  await dialog.getByLabel('应用候选品牌').click()
  await expect.poll(() => queries.at(-1)?.getAll('carBrand_LIKE')).toEqual(brands)
  expect(queries.at(-1)?.get('pageNo')).toBe('1')
  expect(capabilities).toBe(0)
  expect(prompts).toHaveLength(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await openFilterEditor(page, main)
  await expect(dialog).toContainText('星河,办公 或 青禾商贸')
  await dialog.locator('#ai-query').fill('品牌再加极光')
  await dialog.getByText('生成条件').click()
  await expect(dialog.getByText('预览筛选条件')).toBeVisible()
  expect(prompts[0].current).toEqual({ carBrand_LIKE: brands, carName_EQ: '样车' })
  await expect(dialog.getByPlaceholder('品牌（包含）选项3')).toHaveValue('极光')
  await expect.poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await dialog.getByLabel('移除品牌（包含）选项2').click()
  await dialog.getByText('确认查询', { exact: true }).click()
  await expect.poll(() => queries.at(-1)?.getAll('carBrand_LIKE')).toEqual([brands[0], '极光'])
  await main.getByRole('button', { name: /^重\s*置$/ }).click()
  await expect(main.getByText('未筛选页1').first()).toBeVisible()
  await expect(main.getByLabel('编辑品牌组合条件')).toHaveCount(0)
  await expect(main.getByPlaceholder('汽车名称', { exact: true })).toHaveValue('')
  const refresh = page.waitForRequest((req) => new URL(req.url()).pathname.endsWith('/carinfo/findPage'))
  await main.getByRole('button', { name: /^查\s*询$/ }).click()
  const reset = new URL((await refresh).url()).searchParams
  expect(reset.has('carBrand_LIKE')).toBe(false)
  expect(reset.has('carName_EQ')).toBe(false)
  await main.getByText(/^常用筛选/).click()
  await dialog.getByLabel('调整候选品牌').click()
  await dialog.getByPlaceholder('品牌（包含）选项2').fill('新品牌')
  await dialog.getByText('更新并查询').click()
  await expect.poll(() => queries.at(-1)?.getAll('carBrand_LIKE')).toEqual([brands[0], '新品牌'])
  await main.getByText(/^常用筛选/).click()
  await expect(dialog.getByLabel('应用候选品牌')).toContainText('新品牌')
  await dialog.getByLabel('调整候选品牌').click()
  const add = dialog.getByLabel('品牌（包含）添加或条件')
  const extended = [brands[0], '新品牌']
  for (let i = 3; i <= 8; i++) {
    await add.click()
    const option = '品牌' + i
    await dialog.getByPlaceholder('品牌（包含）选项' + i).fill(option)
    extended.push(option)
  }
  await expect(add).toBeDisabled()
  await dialog.getByText('上一组选项').click()
  await expect(dialog.getByPlaceholder('品牌（包含）选项4')).toHaveValue('品牌4')
  await dialog.getByLabel('方案名称').fill('八个品牌')
  await dialog.getByText('保存并查询').click()
  await expect.poll(() => queries.at(-1)?.getAll('carBrand_LIKE')).toEqual(extended)
  await main.getByText(/^常用筛选/).click()
  await expect(dialog.getByLabel('应用候选品牌')).not.toContainText('品牌8')
  await expect(dialog.getByLabel('应用八个品牌')).toContainText('品牌8')
  await dialog.getByLabel('删除八个品牌').click()
  await page
    .getByRole('button', { name: /^确\s*认$/ })
    .last()
    .click()
  await expect(dialog.getByLabel('应用八个品牌')).toHaveCount(0)
  await dialog.getByLabel('删除候选品牌').click()
  await page
    .getByRole('button', { name: /^确\s*认$/ })
    .last()
    .click()
  await expect(dialog.getByText('暂无筛选方案')).toBeVisible()
  expect(prompts).toHaveLength(1)
})

test('智能统计按生效组合跨页汇总，分组下钻后恢复原查询，全程不访问模型', async ({ page }, info) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  const requests: URLSearchParams[] = []
  const model: string[] = []
  let mode: 'ok' | 'legacy' | 'empty' = 'ok'
  await page.route('**/opsli-boot/**', async (route) => {
    const url = new URL(route.request().url())
    const endpoint = url.pathname.split('/').pop()!
    const params = url.searchParams
    if (url.pathname.includes('/ai/')) model.push(endpoint)
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: { ...testUser, perms: ['gentest_carinfo_select'] },
      findMenuTree: [
        ...testMenus,
        { path: '/gentest/carinfo', title: '汽车信息', component: 'views/modules/gentest/carinfo/index' },
      ],
    }
    if (endpoint === 'findPage') {
      requests.push(params)
      const field = params.get('statsGroup')
      const detailKey = params.get('statsKey')
      const current = Number(params.get('pageNo'))
      data.findPage = { total: 20, rows: [{ id: '1', carName: '原列表第' + current + '页' }] }
      if (field && mode !== 'legacy') {
        const monthly = [
          { key: 'dec', value: '2026-12', count: 8 },
          { key: 'nov', value: '2026-11', count: 4 },
          { key: 'oct', value: '2026-10', count: 3 },
          { key: 'sep', value: '2026-09', count: 2 },
          { key: 'aug', value: '2026-08', count: 1 },
          { key: 'jul', value: '2026-07', count: 1 },
        ]
        const groups =
          field === 'produceData'
            ? current === 1
              ? monthly
              : [{ key: 'n', value: null, count: 1 }]
            : [
                { key: 'a', value: '星河', count: 12 },
                { key: 'b', value: '青禾', count: 8 },
              ]
        data.findPage = {
          total: mode === 'empty' ? 0 : detailKey === 'n' ? 1 : detailKey ? 8 : 20,
          statistics: {
            field,
            detailKey,
            groups: detailKey || mode === 'empty' ? [] : groups,
            more: mode === 'ok' && field === 'produceData' && !detailKey && current === 1,
          },
          rows: detailKey
            ? Array.from({ length: detailKey === 'n' ? 1 : current === 1 ? 6 : 2 }, (_, i) => ({
                id: String((current - 1) * 6 + i + 1),
                carName: detailKey === 'n' ? '未登记日期' : '样车 ' + ((current - 1) * 6 + i + 1),
                carType: i % 2 ? '轿车' : '越野车',
                carBrand: i % 3 ? '星河' : '青禾',
                produceData: detailKey === 'n' ? null : '2026-12-' + (21 - i),
                izUsable: '1',
              }))
            : [],
        }
      }
    }
    await route.fulfill({ json: { code: 0, data: data[endpoint] } })
  })
  const main = await view(page, '/gentest/carinfo')
  const dialog = panel(page)
  await main.getByText('组合筛选', { exact: true }).click()
  await dialog.getByPlaceholder('品牌（包含）', { exact: true }).fill('星河')
  await dialog.getByLabel('品牌（包含）添加或条件').click()
  await dialog.getByPlaceholder('品牌（包含）选项2').fill('青禾')
  await dialog.getByText('确认查询', { exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await main.locator('.arco-pagination,.ant-pagination').getByText('2', { exact: true }).first().click()
  await expect(main.getByText('原列表第2页').first()).toBeVisible()
  const input = main.getByPlaceholder('汽车名称', { exact: true })
  await input.fill('未提交')
  const open = main.getByRole('button', { name: '智能统计' })
  await open.click()
  const count = dialog.locator('.stats-heading strong')
  await expect(count).toHaveText('20')
  const december = dialog.getByRole('button', { name: /2026 年 12 月/ })
  await expect(december).toContainText('40%')
  await expect(dialog.locator('.stats-caption')).toContainText('星河 或 青禾')
  await expect(dialog.locator('.stats-caption')).not.toContainText('未提交')
  await december.click()
  await expect(count).toHaveText('8')
  await expect(dialog.getByText('样车 1')).toBeVisible()
  await dialog.getByText('下一页').click()
  await expect(dialog.getByText('样车 7')).toBeVisible()
  expect(requests.at(-1)?.get('statsKey')).toBe('dec')
  await dialog.getByText('返回统计').click()
  await expect(count).toHaveText('20')
  await dialog.getByText('下一页').click()
  await dialog.getByText('未填写').click()
  await expect(dialog.getByText('未登记日期')).toBeVisible()
  await dialog.getByText('返回统计').click()
  await expect(dialog.getByText('未填写')).toBeVisible()
  await expect(dialog.getByText('第 2 页')).toBeVisible()
  await dialog.locator('.stats-picker .arco-select,.stats-picker .ant-select').click()
  await page
    .locator('.ant-select-item-option:visible,.arco-select-option:visible')
    .getByText('品牌', { exact: true })
    .first()
    .click()
  await expect(dialog.getByText('60%')).toBeVisible()
  expect(requests.at(-1)?.get('statsGroup')).toBe('carBrand')
  expect(requests.at(-1)?.get('pageNo')).toBe('1')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(input).toHaveValue('未提交')
  await expect(main.getByText('原列表第2页').first()).toBeVisible()
  mode = 'legacy'
  await open.click()
  await expect(dialog).toContainText('列表尚未支持统计')
  mode = 'empty'
  await dialog.getByText('重新加载').click()
  await expect(dialog.getByText('暂无匹配记录')).toBeVisible()
  await expect(count).toHaveText('0')
  for (const p of requests.filter((p) => p.has('statsGroup'))) {
    expect(p.getAll('carBrand_LIKE')).toEqual(['星河', '青禾'])
    expect(p.has('carName_EQ')).toBe(false)
  }
  expect(model).toHaveLength(0)
})

test('租户 AI 筛选只需列表查询权限，重新检查不发送描述，拒绝时保留页面', async ({ page }, info) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  let state = '平台已关闭 AI 服务'
  const requests: unknown[] = []
  await page.route('**/opsli-boot/**', async (route) => {
    const url = new URL(route.request().url())
    const endpoint = url.pathname.split('/').pop()!
    if (endpoint === 'capabilities') {
      expect(url.searchParams.get('resource')).toBe('test')
      if (state === 'denied') return route.fulfill({ json: { code: 100210, msg: '无权访问' } })
      if (state === 'offline') return route.abort()
    }
    if (endpoint === 'parse') {
      requests.push(route.request().postDataJSON())
      return route.fulfill({ status: 403 })
    }
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: { ...testUser, tenantId: '42', perms: ['gentest_test_select'] },
      findMenuTree: [
        { path: '/gentest/test', title: '业务测试', component: 'views/modules/test/index' },
      ],
      findPage: { total: 0, rows: [] },
      capabilities: { enabled: !state, reason: state, remote: !state, version: 3 },
    }
    await route.fulfill({ json: { code: 0, data: data[endpoint] } })
  })
  const main = await view(page, '/gentest/test')
  await openFilterEditor(page, main)
  const dialog = panel(page)
  await expect(dialog.getByRole('alert')).toHaveText(state)
  const text = '查名称包含甲的记录'
  await dialog.getByRole('textbox').fill(text)
  for (const reason of ['平台尚未配置可用模型', '平台尚未启用模型调用', '平台今日 AI 调用额度已用完，北京时间零点重置', 'denied', 'offline']) {
    state = reason
    await dialog.getByText('重新检查').click()
    const expected = reason === 'denied' ? '核对查询权限' : reason === 'offline' ? '无法获取 AI 筛选状态' : reason
    await expect(dialog.getByRole('alert')).toContainText(expected)
    await expect(dialog.getByText('生成条件')).toHaveCount(0)
  }
  state = ''
  await dialog.getByText('重新检查').click()
  await expect(dialog).toContainText('可能计费')
  expect(requests).toEqual([])
  await dialog.getByText('生成条件').click()
  await expect(dialog.getByRole('alert')).toContainText('核对查询权限')
  await expect(dialog.getByRole('textbox')).toHaveValue(text)
  await expect(page).toHaveURL(/#\/gentest\/test$/)
  expect(requests).toEqual([{ resource: 'test', text, version: 3, remote: true }])
})

test('智能表格在业务列表无模型时仍可用，系统列表只开放本地筛选和统计', async ({ page }, info) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  const aiRequests: string[] = []
  const stats: URLSearchParams[] = []
  await page.route('**/opsli-boot/**', async (route) => {
    const url = new URL(route.request().url())
    const endpoint = url.pathname.split('/').pop()!
    const group = url.searchParams.get('statsGroup')
    if (url.pathname.includes('/ai/filter/')) aiRequests.push(endpoint)
    if (group) stats.push(url.searchParams)
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: {
        ...testUser,
        perms: [
          'gentest_test_select',
          'gentest_user_select',
          'system_role_select',
          'system_dict_select',
          'system_options_select',
        ],
      },
      findMenuTree: [
        ...testMenus,
        { path: '/dict', title: '数据字典', component: 'views/modules/system/dictManagement/index' },
        { path: '/options', title: '参数配置', component: 'views/modules/system/optionsManagement/index' },
        { path: '/gentest/test', title: '业务测试', component: 'views/modules/test/index' },
        { path: '/gentest/user', title: '示例用户', component: 'views/modules/gentest/user/index' },
      ],
      capabilities: { enabled: false, remote: false, version: 0 },
      findPage: { total: 0, rows: [], statistics: group ? { field: group, groups: [], more: false } : undefined },
    }
    await route.fulfill({ json: { code: 0, data: data[endpoint] } })
  })
  const dialog = panel(page)
  for (const [path, label, key, dimension] of [
    ['/roles', '角色名称', 'roleName_LIKE', 'label'],
    ['/dict', '字典名称', 'typeName_LIKE', 'typeCode'],
    ['/options', '参数名称', 'optionName_LIKE', 'optionCode'],
    ['/gentest/test', '名称', 'name_LIKE', 'type'],
    ['/gentest/user', '姓名', 'name_LIKE', 'birth'],
  ]) {
    const main = await view(page, path)
    const ai = main.getByRole('button', { name: 'AI 助手' })
    if (!path.startsWith('/gentest/')) await expect(ai).toHaveCount(0)
    else {
      await ai.click()
      await expect(dialog).toContainText('模型暂不可用')
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
    }
    const requests = aiRequests.length
    await main.getByRole('button', { name: '组合筛选' }).click()
    await dialog.getByPlaceholder(label + '（包含）', { exact: true }).fill('甲')
    await dialog.getByLabel(label + '（包含）添加或条件').click()
    await dialog.getByPlaceholder(label + '（包含）选项2').fill('乙')
    await dialog.getByText('确认查询', { exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await main.getByRole('button', { name: '智能统计' }).click()
    await expect(dialog.locator('.stats-heading strong')).toHaveText('0')
    await expect(dialog.getByRole('button', { name: 'AI 数据分析' })).toHaveCount(0)
    expect(stats.at(-1)?.get('statsGroup')).toBe(dimension)
    expect(stats.at(-1)?.getAll(key)).toEqual(['甲', '乙'])
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    expect(aiRequests).toHaveLength(requests)
  }
  expect(aiRequests).toEqual(['capabilities', 'capabilities'])
})

test('AI 全局设置可直达、初始化、按需限制地址和停用，策略冲突保留输入，普通开发人员不可见', async ({ page }, info) => {
  let admin = true
  let conflict = false
  let policy = {
    enabled: false,
    allowlistEnabled: false,
    version: 0,
    endpoints: [] as string[],
    keyState: 'EMPTY',
    restricted: false,
  }
  let reads = 0
  let probes = 0
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  await page.route('**/opsli-boot/**', async (route) => {
    const req = route.request()
    const action = new URL(req.url()).pathname.split('/').pop()!
    const data: Record<string, unknown> = {
      getInfo: {
        ...testUser,
        izSuperAdmin: admin,
        perms: [
          'system_options_select',
          'system_options_update',
          'dev_generator_select',
          'dev_generator_model',
        ],
      },
      findMenuTree: [
        ...testMenus,
        {
          path: '/system',
          component: 'Layout',
          title: '系统配置',
          children: [
            { path: 'set', title: '系统设置', component: 'views/modules/system/setManagement/index' },
          ],
        },
      ],
      findAllOptions: {},
      unread: 0,
      configuration: {
        globalEnabled: policy.enabled,
        customReady: policy.keyState === 'READY' && (!policy.allowlistEnabled || !!policy.endpoints.length),
        setting: { model: 'one', enabled: true, version: 1, dailyLimit: 100, timeoutSeconds: 10 },
        models: ['one'],
        configured: true,
        usedToday: 0,
      },
    }
    if (action === 'test') probes++
    if (action === 'initialize') {
      expect(req.postDataJSON()).toEqual({ version: 0 })
      policy = { ...policy, version: 1, keyState: 'READY' }
      data.initialize = true
    }
    if (action === 'global') {
      if (req.method() === 'GET') {
        reads++
        data.global = policy
      } else {
        const change = req.postDataJSON()
        if (conflict) return route.fulfill({ json: { code: 10107, msg: 'conflict' } })
        expect(Object.keys(change).sort()).toEqual(
          change.allowlistEnabled
            ? ['allowlistEnabled', 'enabled', 'endpoints', 'version']
            : ['allowlistEnabled', 'enabled', 'version'],
        )
        expect(change.version).toBe(policy.version)
        policy = { ...policy, ...change, version: policy.version + 1 }
        data.global = true
      }
    }
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  const confirm = () =>
    page
      .getByRole('button', { name: /^确\s*认$/ })
      .last()
      .click()
  const main = await view(page, '/system/settings/ai')
  const testConnection = main.getByRole('button', { name: '测试连接' })
  await expect(testConnection).toBeDisabled()
  await main.getByText('AI 全局设置', { exact: true }).click()
  const settings = page.locator('.ai-global:visible')
  await settings.getByRole('button', { name: '初始化主密钥' }).click()
  await confirm()
  await expect(settings.getByText('已初始化', { exact: true })).toBeVisible()
  const addresses = settings.getByLabel('允许的服务地址')
  const toggle = settings.getByLabel('启用 AI 服务')
  const save = settings.getByRole('button', { name: '保存全局设置' })
  const allowlist = settings.getByLabel('启用服务地址白名单')
  const checkLayout = async (mode: string) => {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 })
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width)
      if (process.env.OPSLI_SHOTS)
        await page.screenshot({
          path: process.env.OPSLI_SHOTS + '/' + info.project.name + mode + width + '.png',
          fullPage: true,
          animations: 'disabled',
        })
    }
  }
  await expect(page.getByRole('button', { name: /^确\s*认$/ }).last()).toBeHidden()
  await expect(page.getByText('主密钥已初始化，请安全备份').last()).toBeHidden()
  await checkLayout('default')
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(addresses).toHaveCount(0)
  await expect(settings.getByText(/填写一次 API 地址/)).toBeVisible()
  await toggle.click()
  await save.click()
  await confirm()
  await expect(settings).toHaveAttribute('data-dirty', 'false')
  await expect(save).toBeDisabled()
  expect(policy.allowlistEnabled).toBe(false)
  await expect(addresses).toHaveCount(0)
  await settings.getByText('前往模型配置').click()
  await main.getByRole('button', { name: '配置自定义服务' }).click()
  await expect(main.getByLabel('API 地址')).toBeEnabled()
  await main.getByRole('button', { name: '返回本机服务' }).click()
  await confirm()
  await main.getByText('AI 全局设置', { exact: true }).click()
  await allowlist.click()
  await save.click()
  await expect(page.getByText(/白名单为空，所有自定义服务将停用/)).toBeVisible()
  await page.getByRole('button', { name: /^取\s*消$/ }).last().click()
  await addresses.fill('http://bad.example.invalid')
  await save.click()
  await expect(settings.getByRole('alert')).toContainText('HTTPS')
  const approved = 'https://gateway.example.invalid\nhttp://localhost/v1'
  await addresses.fill(approved)
  await save.click()
  await confirm()
  await expect(settings).toHaveAttribute('data-dirty', 'false')
  await expect(save).toBeDisabled()
  expect(policy.allowlistEnabled).toBe(true)
  await expect(settings.getByText('开启', { exact: true })).toBeVisible()
  await expect(addresses).toHaveValue(approved)
  await allowlist.click()
  await expect(addresses).toHaveCount(0)
  await save.click()
  await confirm()
  await expect(settings).toHaveAttribute('data-dirty', 'false')
  await expect(save).toBeDisabled()
  expect(policy.allowlistEnabled).toBe(false)
  await expect(addresses).toHaveCount(0)
  await settings.getByText('前往模型配置').click()
  await expect(testConnection).toBeEnabled()
  await main.getByText('AI 全局设置', { exact: true }).click()
  await expect(addresses).toHaveCount(0)
  await allowlist.click()
  await expect(addresses).toHaveValue(approved)
  await toggle.click()
  await save.click()
  await confirm()
  await expect(settings.getByText('关闭', { exact: true })).toBeVisible()
  await expect(settings).toHaveAttribute('data-dirty', 'false')
  expect(policy.enabled).toBe(false)
  await expect(page.getByText('AI 全局设置已保存').last()).toBeHidden()
  await expect(page.getByRole('button',{name:/^确\s*认$/}).last()).toBeHidden()
  await checkLayout('listed')
  conflict = true
  await addresses.fill('https://other.example.invalid')
  await save.click()
  await confirm()
  await expect(settings.getByRole('alert')).toContainText('已保留')
  await expect(addresses).toHaveValue('https://other.example.invalid')
  await settings.getByText('撤销修改').click()
  await page.locator('.settings-groups').getByRole('button', { name: '系统默认' }).click()
  await expect(settings).toHaveCount(0)
  await page.locator('.settings-groups').getByRole('button', { name: 'AI 全局设置' }).click()
  await expect(settings).toBeVisible()
  await expect(settings.getByText('关闭', { exact: true })).toBeVisible()
  policy.restricted = true
  await settings.getByRole('button', { name: '重新加载' }).click()
  await expect(settings.getByText(/运维设置的地址限制始终生效/)).toBeVisible()
  const before = reads
  admin = false
  await page.reload()
  await expect(page.locator('.settings-edit:visible')).toBeVisible()
  await expect(page.getByText('AI 全局设置')).toHaveCount(0)
  expect(reads).toBe(before)
  expect(probes).toBe(0)
})

test('数据分析按已授权指标聚合，切换图表、对比和下钻不请求模型', async ({ page }, info) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  const requests: URLSearchParams[] = []
  const model: string[] = []
  const metrics = [
    { id: 'count', label: '记录数' },
    { id: 'sum.money', label: '金额合计' },
  ]
  await page.route('**/opsli-boot/**', async (route) => {
    const url = new URL(route.request().url())
    const endpoint = url.pathname.split('/').pop()!
    if (url.pathname.includes('/ai/') || url.pathname.includes('/generator/')) model.push(endpoint)
    const params = url.searchParams
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: { ...testUser, tenantId: '42', perms: ['gentest_user_select'] },
      findMenuTree: [
        ...testMenus,
        { path: '/gentest/user', title: '示例用户', component: 'views/modules/gentest/user/index' },
      ],
      findPage: { total: 1, rows: [{ id: 'initial', name: '原列表记录' }] },
    }
    const field = params.get('statsGroup')
    if (endpoint === 'findPage' && field) {
      requests.push(params)
      const metric = params.get('statsMetric') || 'count'
      const detailKey = params.get('statsKey')
      const grain = params.get('statsGrain')
      const groups = [
        {
          key: 'first',
          value: grain === 'day' ? '2026-01-01' : grain === 'year' ? '2026' : '2026-01',
          count: 2,
          amount: metric === 'count' ? '2' : '1200.25',
          previous: { period: '2025-12', amount: '1000', percent: '20.03' },
          yearAgo: { period: '2025-01', amount: '0' },
        },
        {
          key: 'second',
          value: grain === 'day' ? '2025-12-31' : grain === 'year' ? '2025' : '2025-12',
          count: 1,
          amount: metric === 'count' ? '1' : '1000',
        },
      ]
      data.findPage = {
        total: detailKey ? 1 : 3,
        rows: detailKey ? [{ id: 'drill', name: '授权范围内的明细' }] : [],
        statistics: {
          field,
          grain,
          metrics,
          metric,
          compared: !!params.get('statsCompare'),
          amount: metric === 'count' ? '3' : '2200.25',
          detailKey,
          groups: detailKey ? [] : groups,
          more: false,
        },
      }
    }
    await route.fulfill({ json: { code: 0, data: data[endpoint] } })
  })
  const main = await view(page, '/gentest/user')
  const dialog = panel(page)
  await main.getByRole('button', { name: '智能统计' }).click()
  await expect(dialog.locator('.stats-heading strong')).toHaveText('3')
  await dialog.getByText('占比图', { exact: true }).click()
  await expect(dialog.locator('.stats-chart canvas')).toBeVisible()
  expect(requests).toHaveLength(1)
  await dialog.locator('.stats-metric .arco-select,.stats-metric .ant-select').click()
  await page
    .locator('.ant-select-item-option:visible,.arco-select-option:visible')
    .getByText('金额合计', { exact: true })
    .first()
    .click()
  await expect(dialog.locator('.stats-heading strong')).toHaveText('2,200.25')
  await expect(dialog.getByText('+20.03%', { exact: true })).toBeVisible()
  await expect(dialog.getByText('基期为零', { exact: true })).toBeVisible()
  await expect(dialog.getByText('占比图', { exact: true })).toHaveCount(0)
  expect(requests.at(-1)?.get('statsMetric')).toBe('sum.money')
  await dialog.getByText('按日', { exact: true }).click()
  await expect(dialog.getByText('2026-01-01', { exact: true })).toBeVisible()
  await dialog.getByText('按年', { exact: true }).click()
  await expect(dialog.getByText('2026', { exact: true })).toBeVisible()
  await expect(dialog.getByText('环比', { exact: true })).toHaveCount(0)
  await dialog.getByText('按月', { exact: true }).click()
  await expect(dialog.getByText('环比', { exact: true })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  const before = requests.length
  for (const name of ['柱状图', '趋势图']) {
    await dialog.getByText(name, { exact: true }).click()
    await expect(dialog.locator('.stats-chart canvas')).toBeVisible()
  }
  expect(requests).toHaveLength(before)
  await dialog.locator('.stats-chart-links button').first().click()
  await expect(dialog.getByText('授权范围内的明细')).toBeVisible()
  expect(requests.at(-1)?.get('statsKey')).toBe('second')
  expect(requests.at(-1)?.get('statsGrain')).toBe('month')
  await dialog.getByText('返回统计').click()
  await expect(dialog.locator('.stats-chart canvas')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(main.getByText('原列表记录').first()).toBeVisible()
  expect(model).toEqual([])
})

test('AI 数据分析对比、下钻和换图只提交一次问题，失败不自动重试', async ({ page }, info) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  const questions: Record<string, unknown>[] = []
  const stats: URLSearchParams[] = []
  const metrics = [
    { id: 'count', label: '记录数' },
    { id: 'sum.money', label: '金额合计' },
  ]
  const period = 'birth:month:2026-12:previous:decrease'
  await page.route('**/opsli-boot/**', async (route) => {
    const url = new URL(route.request().url())
    const endpoint = url.pathname.split('/').pop()!
    const params = url.searchParams
    const field = params.get('statsGroup')
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: { ...testUser, tenantId: '42', perms: ['gentest_user_select'] },
      findMenuTree: [
        ...testMenus,
        { path: '/gentest/user', title: '示例用户', component: 'views/modules/gentest/user/index' },
      ],
      findPage: { total: 1, rows: [{ id: 'base', name: '原始名单' }] },
      capabilities: { enabled: true, remote: true, version: 3 },
      ask: {
        intent: 'analyze',
        plan: {
          group: 'name',
          metric: 'sum.money',
          chart: 'bar',
          window: period,
          filters: { money_BEGIN: '10' },
        },
      },
    }
    if (endpoint === 'ask') {
      questions.push(route.request().postDataJSON())
      if (questions.length > 1)
        return route.fulfill({ json: { code: 50181, msg: '平台今日模型调用额度已用完' } })
    }
    if (endpoint === 'findPage' && field) {
      stats.push(params)
      const detailKey = params.get('statsKey')
      const comparing = params.has('statsWindow')
      const baseline = { period: '2026-11', amount: '2000', delta: '-400', percent: '-20' }
      data.findPage = {
        total: detailKey ? 1 : 2,
        rows: detailKey ? [{ id: 'first', name: '可见明细' }] : [],
        statistics: {
          field,
          metrics,
          detailKey,
          metric: params.get('statsMetric') || 'count',
          grain: params.get('statsGrain'),
          compared: true,
          amount: '1600',
          more: false,
          ...(comparing
            ? {
                window: {
                  field: 'birth',
                  grain: 'month',
                  current: '2026-12',
                  baseline: '2026-11',
                  mode: 'previous',
                  sort: 'decrease',
                },
                baseline,
              }
            : {}),
          groups: detailKey
            ? []
            : [
                {
                  key: 'a',
                  value: '陈明',
                  count: 1,
                  amount: '500',
                  previous: { period: '2026-11', amount: '1000', delta: '-500', percent: '-50' },
                },
                {
                  key: 'b',
                  value: '陈丽',
                  count: 1,
                  amount: '1100',
                  previous: { period: '2026-11', amount: '1000', delta: '100', percent: '10' },
                },
              ],
        },
      }
    }
    await route.fulfill({ json: { code: 0, data: data[endpoint] } })
  })
  const main = await view(page, '/gentest/user')
  const dialog = panel(page)
  await main.getByRole('button', { name: '组合筛选' }).click()
  await dialog.getByPlaceholder('姓名（包含）', { exact: true }).fill('陈')
  await dialog.getByText('确认查询', { exact: true }).click()
  await main.getByRole('button', { name: 'AI 助手' }).click()
  await expect(dialog).toContainText('远程模型')
  await expect(dialog.locator('.stats-heading strong')).toHaveText('2')
  expect(questions).toHaveLength(0)
  const text = '按生日比较十二月和十一月，哪些人的金额合计下降最多？只统计金额至少10的记录'
  await dialog.getByLabel('向助手提问').fill(text)
  await dialog.getByRole('button', { name: '发送问题' }).dblclick()
  await expect(dialog.locator('.stats-chart canvas')).toBeVisible()
  expect(questions).toEqual([
    {
      resource: 'gentest/user',
      version: 3,
      remote: true,
      text,
      context: { plan: { group: 'name', metric: 'count', chart: 'bar' }, keys: ['name_LIKE'], editable: [] },
      nonce: expect.stringMatching(/^[a-f0-9]{32}$/),
    },
  ])
  await expect(dialog.locator('.analysis-insight')).toContainText('减少 400（-20%）')
  await expect(dialog.locator('.analysis-insight')).toContainText('减少 500（-50%）')
  await dialog.getByText('表格', { exact: true }).click()
  await expect(dialog.getByText('变化量', { exact: true })).toBeVisible()
  await dialog.getByText('柱状图', { exact: true }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await dialog.locator('.stats-chart-links button').first().click()
  await expect(dialog.getByText('可见明细', { exact: true }).first()).toBeVisible()
  const drill = stats.at(-1)!
  expect(drill.get('name_LIKE')).toBe('陈')
  expect(drill.get('money_BEGIN')).toBe('10')
  expect(drill.get('statsWindow')).toBe(period)
  expect(drill.get('statsKey')).toBe('a')
  await dialog.getByText('返回统计').click()
  await expect(dialog.getByLabel('向助手提问')).toHaveValue('')
  expect(questions).toHaveLength(1)
  await dialog.getByLabel('向助手提问').fill('按姓名统计人数')
  await dialog.getByRole('button', { name: '发送问题' }).click()
  await expect(dialog).toContainText('平台今日模型调用额度已用完')
  expect(questions[1].context).toEqual({
    plan: { group: 'name', metric: 'sum.money', chart: 'bar', window: period },
    keys: ['name_LIKE', 'money_BEGIN'],
    editable: ['money_BEGIN'],
  })
  await dialog.getByRole('button', { name: '重新开始' }).click()
  await expect(dialog.locator('.stats-heading strong')).toHaveText('2')
  expect(stats.at(-1)?.has('statsWindow')).toBe(false)
  expect(stats.at(-1)?.has('money_BEGIN')).toBe(false)
  expect(questions).toHaveLength(2)
})

test('AI 助手从概览到排名和第二组明细零调用，能澄清并连续缩小范围', async ({ page }, info) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  const questions: Record<string, unknown>[] = []
  const stats: URLSearchParams[] = []
  let release!: () => void
  const late = new Promise<void>((resolve) => {
    release = resolve
  })
  let lastList: URLSearchParams | undefined
  await page.route('**/opsli-boot/**', async (route) => {
    const url = new URL(route.request().url())
    const endpoint = url.pathname.split('/').pop()!
    const params = url.searchParams
    const field = params.get('statsGroup')
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: { ...testUser, tenantId: '42', perms: ['gentest_test_select'] },
      findMenuTree: [{ path: '/gentest/test', title: '业务测试', component: 'views/modules/test/index' }],
      capabilities: { enabled: true, remote: true, version: 3 },
      findPage: { total: 1, rows: [{ id: 'normal', name: '原列表数据' }] },
    }
    if (endpoint === 'ask') {
      questions.push(route.request().postDataJSON())
      if (questions.length === 4) await late
      data.ask =
        questions.length === 4
          ? { intent: 'detail', index: 1 }
          : questions.length === 1
            ? { intent: 'filter', filters: { name_LIKE: '合同' } }
            : questions.length === 2
              ? { intent: 'analyze', plan: { group: 'type', metric: 'count', chart: 'pie' } }
              : { intent: 'clarify', reason: 'group' }
    }
    if (endpoint === 'findPage' && !field) lastList = params
    if (endpoint === 'findPage' && field) {
      stats.push(params)
      const detailKey = params.get('statsKey')
      const focus = params.get('name_LIKE') === '合同'
      const groups = [
        { key: 'first', value: '报价', count: 6 },
        { key: 'second', value: '合同', count: 4 },
        { key: 'third', value: '回访', count: 2 },
      ]
      const byName = [
        { key: 'a', value: '甲', count: 6 },
        { key: 'b', value: '乙', count: 6 },
      ]
      data.findPage = {
        total: detailKey || focus ? 4 : 12,
        rows: detailKey ? [{ id: 'detail', name: '本租户合同明细' }] : [],
        statistics: {
          field,
          detailKey,
          metric: 'count',
          metrics: [{ id: 'count', label: '记录数' }],
          groups: detailKey ? [] : focus ? [groups[1]] : field === 'name' ? byName : groups,
          more: false,
        },
      }
    }
    await route.fulfill({ json: { code: 0, data: data[endpoint] } })
  })
  const main = await view(page, '/gentest/test')
  await expect(main.getByRole('button', { name: 'AI 筛选' })).toHaveCount(0)
  await main.getByRole('button', { name: 'AI 助手' }).click()
  const drawer = panel(page)
  const question = drawer.getByLabel('向助手提问')
  const ask = async (text: string) => {
    await question.fill(text)
    await drawer.getByRole('button', { name: '发送问题' }).click()
  }
  await expect(drawer.locator('.stats-heading strong')).toHaveText('12')
  await expect(drawer).toContainText('远程模型')
  expect(stats.at(-1)?.get('statsGroup')).toBe('type')
  await ask('都有啥数据')
  await expect(drawer.locator('.assistant-toolbar')).toContainText('都有啥数据')
  await expect(drawer.locator('.analysis-insight')).toContainText('50%')
  await ask('按名称分组')
  await expect(drawer.locator('.analysis-dimension')).toContainText('按名称分组')
  await expect(drawer.locator('.analysis-insight')).toHaveText('名称中「甲」、「乙」并列最多，各有 6 条，各占 50%')
  await ask('有什么类型')
  await expect(drawer.locator('.analysis-dimension')).toContainText('按类型分组')
  expect(questions).toHaveLength(0)
  await ask('按名称分组')
  await expect(drawer.locator('.analysis-dimension')).toContainText('按名称分组')
  await ask('那个类型数据最多')
  await expect(drawer.locator('.analysis-dimension')).toContainText('按类型分组')
  await expect(drawer.locator('.analysis-insight')).toHaveText('类型中「报价」最多，有 6 条，占 50%')
  expect(stats.at(-1)?.get('statsGroup')).toBe('type')
  expect(questions).toHaveLength(0)
  await ask('哪种最多？')
  await expect(drawer.locator('.stats-chart canvas')).toBeVisible()
  await ask('只看第二种')
  await expect(drawer.getByText('本租户合同明细', { exact: true }).first()).toBeVisible()
  expect(stats.at(-1)?.get('statsKey')).toBe('second')
  await drawer.getByText('返回统计').click()
  await ask('查看第八组')
  await expect(drawer).toContainText('本页有 3 个分组')
  await ask('按金额统计')
  await expect(drawer).toContainText('请从当前可用的指标中选择')
  await ask('按月看趋势')
  await expect(drawer).toContainText('当前列表没有可分析的日期')
  expect(questions).toHaveLength(0)
  await ask('名称中有合同的记录')
  await expect(drawer.locator('.stats-heading strong')).toHaveText('4')
  expect(stats.at(-1)?.get('name_LIKE')).toBe('合同')
  expect(lastList?.has('name_LIKE')).toBe(false)
  await ask('换成各类占比')
  await expect(drawer.getByRole('img', { name: '记录数占比图' })).toBeVisible()
  expect(questions).toHaveLength(2)
  expect(questions[1].context).toEqual({
    keys: ['name_LIKE'],
    editable: ['name_LIKE'],
    plan: { group: 'type', metric: 'count', chart: 'bar' },
  })
  expect(JSON.stringify(questions[1])).not.toContain('合同')
  await ask('继续拆分')
  await expect(drawer).toContainText('想按哪个字段分组')
  await drawer.getByRole('button', { name: '按类型分组' }).click()
  await expect(drawer.locator('.assistant-toolbar')).toContainText('按类型分组')
  expect(questions).toHaveLength(3)
  try {
    await ask('看看排在首位的详细记录')
    await expect.poll(() => questions.length).toBe(4)
    await drawer.getByRole('button', { name: '上一步' }).click()
  } finally {
    release()
  }
  await expect(drawer.locator('.assistant-toolbar')).toContainText('换成各类占比')
  await expect(drawer.getByLabel('向助手提问')).toBeEnabled()
  await expect(drawer.getByRole('img', { name: '记录数占比图' })).toBeVisible()
  await drawer.getByText('将附加条件应用到列表', { exact: true }).click()
  await expect(drawer).toHaveCount(0)
  await expect.poll(() => lastList?.get('name_LIKE')).toBe('合同')
})

test('AI 助手能用业务别名、展示口径和波动，推荐追问不扣额度', async ({ page }, info) => {
  await page.addInitScript(
    (k) => localStorage.setItem(k, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  let calls = 0
  const metrics = [
    { id: 'count', label: '记录数' },
    {
      id: 'sum.money',
      label: '金额合计',
      aliases: ['总金额'],
      description: '同名记录分别计入，空金额不计',
    },
  ]
  await page.route('**/opsli-boot/**', async (route) => {
    const url = new URL(route.request().url())
    const endpoint = url.pathname.split('/').pop()!
    const params = url.searchParams
    const field = params.get('statsGroup')
    const metric = params.get('statsMetric') || 'count'
    const byMonth = field === 'birth'
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: { ...testUser, tenantId: '42', perms: ['gentest_user_select'] },
      findMenuTree: [
        { path: '/gentest/user', title: '示例用户', component: 'views/modules/gentest/user/index' },
      ],
      capabilities: { enabled: true, remote: true, version: 3 },
      findPage: {
        total: 4,
        rows: [],
        statistics: field
          ? {
              field,
              metrics,
              metric,
              more: false,
              amount: metric === 'count' ? '4' : '150',
              grain: params.get('statsGrain'),
              compared: byMonth,
              insights: byMonth
                ? [{ kind: 'fall', groups: 0, percent: '-50' }]
                : [{ kind: 'share', groups: 3, percent: metric === 'count' ? '75' : '90' }],
              groups: byMonth
                ? [
                    {
                      key: 'dec',
                      value: '2026-12',
                      count: 2,
                      amount: '50',
                      previous: { period: '2026-11', amount: '100', delta: '-50', percent: '-50' },
                    },
                    { key: 'nov', value: '2026-11', count: 2, amount: '100' },
                  ]
                : ['甲', '乙', '丙', '丁'].map((value, i) => ({
                    key: 'g' + i,
                    value,
                    count: 1,
                    amount: metric === 'count' ? '1' : ['60', '45', '30', '15'][i],
                  })),
            }
          : undefined,
      },
    }
    if (['ask', 'parse', 'analysis'].includes(endpoint)) calls++
    await route.fulfill({ json: { code: 0, data: data[endpoint] } })
  })
  const main = await view(page, '/gentest/user')
  await main.getByRole('button', { name: 'AI 助手' }).click()
  const drawer = panel(page)
  await expect(drawer.locator('.metric-finding')).toContainText('75%')
  await expect(drawer).toContainText('远程模型')
  await drawer.getByLabel('向助手提问').fill('总金额是多少？')
  await drawer.getByRole('button', { name: '发送问题' }).click()
  await expect(drawer.locator('.metric-definition')).toContainText('同名记录分别计入')
  await expect(drawer.locator('.metric-finding')).toContainText('90%')
  await drawer.getByRole('button', { name: '按月看趋势' }).click()
  await expect(drawer.locator('.metric-finding')).toContainText('下降 50%')
  await expect(drawer.locator('.stats-chart canvas')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => drawer.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await drawer.getByRole('button', { name: '按姓名分组' }).click()
  await expect(drawer.locator('.metric-finding')).toContainText('90%')
  expect(calls).toBe(0)
})

test('AI 助手在模型关闭时切换关联指标并按原筛选下钻', async ({ page }, info) => {
  await page.addInitScript(
    (k) => localStorage.setItem(k, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  let calls = 0
  const requests: URLSearchParams[] = []
  const metrics = [
    { id: 'count', label: '记录数' },
    {
      id: 'related.lines',
      label: '明细金额合计',
      category: '主子表联合分析',
      dimension: '姓名',
      relationGroup: 'name',
    },
    {
      id: 'related.sector',
      label: '各行业人数',
      category: '跨表分析',
      dimension: '行业',
      relationGroup: 'name',
    },
  ]
  await page.route('**/opsli-boot/**', async (route) => {
    const url = new URL(route.request().url())
    const endpoint = url.pathname.split('/').pop()!
    const params = url.searchParams
    const field = params.get('statsGroup')
    const metric = params.get('statsMetric') || 'count'
    const detailKey = params.get('statsKey')
    const amount = metric === 'related.lines' ? '550' : '2'
    if (['ask', 'analysis', 'parse'].includes(endpoint)) calls++
    if (endpoint === 'findPage' && field) requests.push(params)
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: { ...testUser, tenantId: '42', perms: ['gentest_user_select'] },
      findMenuTree: [
        { path: '/gentest/user', title: '示例用户', component: 'views/modules/gentest/user/index' },
      ],
      capabilities: { enabled: false, remote: false },
      findPage: {
        total: 2,
        rows: detailKey
          ? [
              { id: '1', name: '陈甲' },
              { id: '2', name: '陈乙' },
            ]
          : [],
        statistics: field
          ? {
              field,
              metrics,
              metric,
              amount,
              detailKey,
              more: false,
              groups: [
                { key: 'group1', value: metric === 'related.sector' ? '软件' : '陈', count: 2, amount },
              ],
            }
          : undefined,
      },
    }
    await route.fulfill({ json: { code: 0, data: data[endpoint] } })
  })
  const main = await view(page, '/gentest/user')
  const drawer = panel(page)
  await main.getByRole('button', { name: '组合筛选' }).click()
  await drawer.getByPlaceholder('姓名（包含）', { exact: true }).fill('陈')
  await drawer.getByText('确认查询', { exact: true }).click()
  await main.getByRole('button', { name: 'AI 助手' }).click()
  await drawer.getByRole('button', { name: /主子表联合分析/ }).click()
  await expect(drawer.locator('.stats-heading strong')).toHaveText('550')
  await drawer.getByRole('button', { name: /跨表分析/ }).click()
  await expect(drawer.locator('.stats-head')).toContainText('行业')
  await expect(drawer.locator('.stats-head')).toContainText('占比')
  await expect(drawer.locator('button.stats-line')).toContainText('100%')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => drawer.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await drawer.locator('button.stats-line').filter({ hasText: '软件' }).click()
  await expect(drawer.locator('.stats-table')).toContainText('陈甲')
  expect(requests.at(-1)?.get('statsKey')).toBe('group1')
  expect(requests.at(-1)?.get('statsMetric')).toBe('related.sector')
  for (const query of requests) {
    expect(query.get('statsGroup')).toBe('name')
    expect(query.get('name_LIKE')).toBe('陈')
  }
  expect(calls).toBe(0)
})

test('AI 助手连续追问追加替换移除与回退，租户切换丢弃迟到结果', async ({ page }, info) => {
  const key = 'opsli-' + info.project.name + '-session'
  await page.addInitScript((k) => localStorage.setItem(k, 'mock'), key)
  const questions: Record<string, unknown>[] = []
  const stats: URLSearchParams[] = []
  let tenantId = '42',
    release!: () => void
  const late = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/opsli-boot/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url())
    const action = url.pathname.split('/').pop()!
    const params = url.searchParams
    const field = params.get('statsGroup')
    const data: Record<string, unknown> = {
      getInfo: { ...testUser, tenantId, perms: ['gentest_carinfo_select'] },
      findMenuTree: [
        { path: '/gentest/carinfo', title: '汽车信息', component: 'views/modules/gentest/carinfo/index' },
      ],
      capabilities: { enabled: true, remote: true, version: 3 },
      unread: 0,
      getDictListByCode: [],
      findPage: { total: 0, rows: [] },
    }
    if (action === 'ask') {
      questions.push(request.postDataJSON())
      if (tenantId === '43') return route.fulfill({ json: { code: 100210, msg: '无权访问' } })
      if (questions.length === 6) await late
      data.ask = [
        {
          intent: 'analyze',
          plan: { metric: 'count', group: 'carBrand', chart: 'bar', filters: { carType_LIKE: '旅行车' } },
        },
        { intent: 'filter', filters: { carBrand_LIKE: '星云' } },
        { intent: 'filter', filters: { carBrand_LIKE: '晴川' }, append: ['carBrand_LIKE'] },
        { intent: 'filter', filters: { carBrand_LIKE: '星河' } },
        { intent: 'filter', remove: ['carBrand_LIKE'] },
        { intent: 'filter', filters: { carBrand_LIKE: '旧租户迟到响应' } },
      ][questions.length - 1]
    }
    if (action === 'findPage' && field) {
      stats.push(params)
      const brands = params.getAll('carBrand_LIKE')
      const total =
        tenantId === '43' ? 9 : brands.length ? brands.length * 2 : params.has('carType_LIKE') ? 7 : 12
      data.findPage = {
        total,
        rows: [],
        statistics: {
          field,
          metric: 'count',
          metrics: [{ id: 'count', label: '记录数' }],
          groups: [{ key: 'row-token', value: '私有分组', count: total }],
          more: false,
        },
      }
    }
    return route.fulfill({ json: { code: 0, data: data[action] } })
  })
  const main = await view(page, '/gentest/carinfo')
  const open = () => main.getByRole('button', { name: 'AI 助手' }).click()
  await open()
  const drawer = panel(page)
  const button = (name: string) => drawer.getByRole('button', { name, exact: true })
  const ask = async (text: string) => {
    await drawer.getByLabel('向助手提问').fill(text)
    await button('发送问题').click()
  }
  const total = async (n: number) => {
    await expect(drawer.locator('.stats-heading strong')).toHaveText(String(n))
  }
  await total(12)
  await ask('旅行车都有什么品牌')
  await total(7)
  await ask('星云的呢')
  await total(2)
  await ask('晴川的也算上')
  await total(4)
  expect(stats.at(-1)?.getAll('carBrand_LIKE')).toEqual(['星云', '晴川'])
  await expect(drawer.locator('.conversation-filters')).toContainText('星云 或 晴川')
  await button('全屏显示').click()
  await expect(button('退出全屏')).toBeVisible()
  await button('退出全屏').click()
  await ask('换成星河')
  await expect(drawer.locator('.conversation-filters')).toContainText('替换')
  await total(2)
  expect(stats.at(-1)?.getAll('carBrand_LIKE')).toEqual(['星河'])
  expect(stats.at(-1)?.get('carType_LIKE')).toBe('旅行车')
  expect(JSON.stringify(questions[3])).not.toMatch(/星云|晴川|旅行车|私有分组|row-token/)
  await ask('这次不限品牌')
  await total(7)
  await expect(drawer.locator('.conversation-reply')).toContainText('已移除品牌')
  await ask('撤销')
  await total(2)
  await button('重做').click()
  await total(7)
  await drawer.getByRole('button', { name: /对话记录/ }).click()
  await expect(drawer.locator('.conversation-history li')).toHaveCount(6)
  await drawer.locator('.conversation-history').getByText('晴川的也算上').click()
  await total(4)
  await expect(drawer.getByRole('button', { name: '重做' })).toBeVisible()
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 880 })
    await expect.poll(() => drawer.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    if (process.env.OPSLI_SHOTS)
      await page.screenshot({
        path: process.env.OPSLI_SHOTS + '/' + info.project.name + '-conversation-' + width + '.png',
        animations: 'disabled',
      })
  }
  await drawer.getByText('表格', { exact: true }).click()
  await button('移除品牌条件').click()
  await total(7)
  await expect(drawer.locator('.stats-line.stats-head')).toBeVisible()
  await expect(button('重做')).toHaveCount(0)
  expect(questions).toHaveLength(5)
  await button('上一步').click()
  await total(4)
  await expect(drawer.locator('.stats-line.stats-head')).toBeVisible()
  await expect(drawer.locator('.conversation-filters')).toContainText('星云 或 晴川')
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toMatch(
    /晴川|旅行车|私有分组/,
  )
  try {
    await ask('进一步分析这些车')
    await expect.poll(() => questions.length).toBe(6)
    tenantId = '43'
    await page.evaluate(
      (k) => window.dispatchEvent(new StorageEvent('storage', { key: k + '-changed' })),
      key,
    )
    await expect(drawer).toHaveCount(0)
  } finally {
    release()
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await open()
  await total(9)
  await expect(drawer).not.toContainText('旧租户迟到响应')
  await expect(drawer.locator('.conversation-filters')).toHaveCount(0)
  await expect(drawer.getByRole('button', { name: /对话记录/ })).toHaveCount(0)
  expect(stats.at(-1)?.has('carBrand_LIKE')).toBe(false)
  expect(stats.at(-1)?.has('carType_LIKE')).toBe(false)
  expect(new Set(questions.map((q) => q.nonce)).size).toBe(6)
  await ask('分析本月登记的车辆')
  await expect(drawer).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText('核对查询权限')
  expect(questions).toHaveLength(7)
  expect(questions[6].context).toMatchObject({ keys: [], editable: [] })
})

test('AI 助手交叉分析一次提问支持透视、指标明细、换轴与回退，手动配置不调用模型', async ({
  page,
}, info) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'mock'),
    'opsli-' + info.project.name + '-session',
  )
  const stats: URLSearchParams[] = []
  const questions: unknown[] = []
  const metrics = [
    { id: 'count', label: '记录数' },
    { id: 'sum.money', label: '金额合计' },
  ]
  await page.route('**/opsli-boot/**', async (route) => {
    const url = new URL(route.request().url())
    const action = url.pathname.split('/').pop()!
    const p = url.searchParams,
      field = p.get('statsGroup')
    const data: Record<string, unknown> = {
      unread: 0,
      getInfo: { ...testUser, tenantId: '42', perms: ['gentest_user_select'] },
      findMenuTree: [
        ...testMenus,
        { path: '/gentest/user', title: '示例用户', component: 'views/modules/gentest/user/index' },
      ],
      capabilities: { enabled: true, remote: true, version: 3 },
      findPage: { total: 1, rows: [{ id: 'base', name: '原始名单' }] },
      ask: {
        intent: 'analyze',
        plan: {
          chart: 'pivot',
          group: 'name',
          column: 'birth',
          columnGrain: 'month',
          metric: 'count',
          extraMetrics: ['sum.money'],
          filters: { money_BEGIN: '10' },
        },
      },
    }
    if (action === 'ask') questions.push(route.request().postDataJSON())
    if (action === 'findPage' && field) {
      stats.push(p)
      const detailKey = p.get('statsKey'),
        column = p.get('statsColumn'),
        second = p.get('statsColumnPage') === '2'
      const amounts = second ? ['1', '24'] : ['2', '1200']
      const summary = column && !detailKey
      data.findPage = {
        total: detailKey ? 2 : 3,
        rows: detailKey ? [{ id: 'a', name: '可见明细' }] : [],
        statistics: {
          field,
          grain: p.get('statsGrain'),
          metric: p.get('statsMetric') || 'count',
          metrics,
          detailKey,
          more: false,
          groups: [{ key: 'row-token', value: field === 'birth' ? '2026-12' : '陈丽', count: 3 }],
          pivot: summary
            ? {
                ids: ['count', 'sum.money'],
                column,
                columnGrain: p.get('statsColumnGrain'),
                totals: ['3', '1224'],
                columns: [
                  {
                    key: 'col-token',
                    value: column === 'birth' ? (second ? '2026-11' : '2026-12') : '陈丽',
                    totals: amounts,
                  },
                ],
                moreColumns: !second,
                rows: [{ totals: ['3', '1224'], cells: [amounts] }],
              }
            : null,
        },
      }
    }
    await route.fulfill({ json: { code: 0, data: data[action] } })
  })
  const main = await view(page, '/gentest/user'),
    dialog = panel(page)
  const button = (name: string) => dialog.getByRole('button', { name, exact: true })
  const table = dialog.getByRole('region', { name: '透视表' })
  await main.getByRole('button', { name: 'AI 助手' }).click()
  await expect(dialog).toContainText('远程模型')
  await dialog.getByLabel('向助手提问').fill('按姓名和生日月份交叉统计笔数与金额合计，只看金额至少十元的')
  await button('发送问题').click()
  await expect(table).toContainText('2026-12')
  expect(stats.at(-1)?.get('statsExtra')).toBe('sum.money')
  await expect(table.locator('tfoot')).toContainText('1,224')
  if (process.env.OPSLI_SHOTS)
    await page.screenshot({ path: process.env.OPSLI_SHOTS + '/pivot-' + info.project.name + '.png' })
  await table.getByRole('button', { name: '1,200' }).click()
  await expect(dialog).toContainText('可见明细')
  expect(Object.fromEntries(stats.at(-1)!)).toMatchObject({
    money_BEGIN: '10',
    statsKey: 'row-token',
    statsColumnKey: 'col-token',
    statsMetric: 'sum.money',
    statsColumn: 'birth',
    statsColumnGrain: 'month',
  })
  expect(stats.at(-1)?.has('statsExtra')).toBe(false)
  await button('返回统计').click()
  await button('下一列页').click()
  await expect(table).toContainText('2026-11')
  await button('交换行列').click()
  await expect(table).toContainText('2026-12')
  expect(stats.at(-1)?.get('statsGroup')).toBe('birth')
  expect(stats.at(-1)?.get('statsColumn')).toBe('name')
  expect(stats.at(-1)?.has('statsCompare')).toBe(false)
  await button('上一步').click()
  await expect(table).toContainText('2026-12')
  expect(stats.at(-1)?.get('statsGroup')).toBe('name')
  expect(questions).toHaveLength(1)
  expect(JSON.stringify(questions)).not.toMatch(/陈丽|row-token|原始名单/)
  await page.keyboard.press('Escape')
  await main.getByRole('button', { name: '智能统计' }).click()
  await button('交叉分析与多指标').click()
  await dialog.getByRole('checkbox', { name: '金额合计' }).check()
  if (process.env.OPSLI_SHOTS)
    await page.screenshot({ path: process.env.OPSLI_SHOTS + '/axes-' + info.project.name + '.png' })
  await button('生成透视表').click()
  await expect(table).toContainText('1,224')
  expect(stats.at(-1)?.has('money_BEGIN')).toBe(false)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(table).toBeVisible()
  expect(await table.evaluate((e) => e.getBoundingClientRect().right)).toBeLessThanOrEqual(390)
  await button('返回普通统计').click()
  await expect(table).toHaveCount(0)
  expect(questions).toHaveLength(1)
})

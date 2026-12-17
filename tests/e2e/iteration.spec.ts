import { test, expect, type Page } from '@playwright/test'
import { testMenus, testUser } from '../../packages/testing/src'

async function enter(page: Page, edition: string) {
  await page.addInitScript((key) => localStorage.setItem(key, 'mock'), 'opsli-' + edition + '-session')
  await page.route('**/opsli-boot/**', async (route) => {
    const url = new URL(route.request().url())
    const data: Record<string, unknown> = {
      getInfo: {
        ...testUser,
        perms: [...testUser.perms, 'system_role_delete', 'system_user_select', 'system_user_export'],
      },
      findMenuTree: [
        ...testMenus,
        { path: '/users', title: '用户管理', component: 'views/modules/system/userManagement/index' },
      ],
      findPage: {
        total: 2,
        rows: [
          { id: '100', roleName: '研发', username: 'testA' },
          { id: '101', roleName: '运维', username: 'testB' },
        ],
      },
      unread: 6,
      getDictListByCode: [],
    }
    await route.fulfill({ json: { code: 0, data: data[url.pathname.split('/').pop()!] } })
  })
  await page.goto('/#/roles')
  await expect(page.locator('.shell')).toBeVisible()
}

test('未读消息分页、失败重试、末页回退和全部已读的边界', async ({ page }, info) => {
  await enter(page, info.project.name)
  const messages = Array.from({ length: 6 }, (_, i) => ({
    id: String(9007199254740999n - BigInt(i)),
    title: '通知' + i,
    content: '测试内容',
    createdAt: '2026-12-17 09:00:00',
    read: false,
    category: 'login',
  }))
  let fail = true,
    through = ''
  await page.route('**/inbox/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      p = url.searchParams
    if (url.pathname.endsWith('/stream')) return route.fulfill({ status: 204 })
    if (url.pathname.endsWith('/page')) {
      if (fail) {
        fail = false
        await route.fulfill({ json: { code: 500, msg: '不可用' } })
        return
      }
      const rows = messages.filter((m) => p.get('unread') !== 'true' || !m.read)
      const size = Number(p.get('size')),
        start = (Number(p.get('page')) - 1) * size
      return route.fulfill({
        json: { code: 0, data: { total: rows.length, rows: rows.slice(start, start + size) } },
      })
    }
    if (url.pathname.endsWith('/unread'))
      return route.fulfill({ json: { code: 0, data: messages.filter((m) => !m.read).length } })
    expect(req.method()).toBe('POST')
    if (url.pathname.endsWith('/read-all')) {
      through = p.get('through') || ''
      messages.forEach((m) => (m.read = true))
    } else if (url.pathname.endsWith('/read')) messages.find((m) => m.id === p.get('id'))!.read = true
    return route.fulfill({ json: { code: 0, data: 1 } })
  })
  const bell = page.getByTitle('消息中心')
  await expect(bell).toContainText('6')
  await bell.click()
  await page.getByText('重新加载', { exact: true }).click()
  const panel = page.locator('.panel-content')
  await expect(panel.locator('article')).toHaveCount(5)
  await panel.getByRole('button', { name: '未读', exact: true }).click()
  await panel.getByLabel('下一页').click()
  await expect(panel.locator('article')).toHaveCount(1)
  await panel.getByTitle('标记已读').click()
  await expect(panel.locator('article')).toHaveCount(5)
  await expect(bell).toContainText('5')
  await panel.getByRole('button', { name: '全部已读' }).click()
  await expect(panel.getByText('暂无未读消息')).toBeVisible()
  expect(through).toBe(messages[0].id)
  await expect(bell.locator('b')).toHaveCount(0)
})

test('表头拖动、方向键、列固定、刷新后保留及重置', async ({ page }, info) => {
  await enter(page, info.project.name)
  await page.goto('/#/users')
  const main = page.locator('[data-route="/users"]')
  const grip = main.getByRole('separator', { name: '调整用户名列宽' }).first()
  await main.getByTitle('列设置').click()
  await page.getByRole('button', { name: '固定用户名', exact: true }).click()
  await page.getByRole('button', { name: /^保\s*存$/ }).click()
  await expect(grip).toBeVisible()
  const width = Number(await grip.getAttribute('aria-valuenow'))
  const box = (await grip.boundingBox())!
  await page.mouse.move(box.x + 4, box.y + 8)
  await page.mouse.down()
  await page.mouse.move(box.x + 84, box.y + 8, { steps: 5 })
  await page.mouse.up()
  await expect(grip).toHaveAttribute('aria-valuenow', String(width + 80))
  await grip.press('ArrowRight')
  await page.reload()
  await expect(grip).toHaveAttribute('aria-valuenow', String(width + 96))
  await expect
    .poll(() => grip.evaluate((el) => getComputedStyle(el.closest('th')!).position))
    .toBe('sticky')
  await grip.press('Home')
  await expect(grip).toHaveAttribute('aria-valuenow', String(width))
  await page.setViewportSize({ width: 375, height: 667 })
  await expect(grip).toHaveCount(0)
})

test('批量删除显示预览和处理中状态，失败不丢选择且不重试', async ({ page }, info) => {
  await enter(page, info.project.name)
  let requests = 0
  let release!: () => void
  const pending = new Promise<void>((r) => (release = r))
  await page.route('**/delAll*', async (route) => {
    requests++
    await pending
    await route.fulfill({ json: { code: 500, msg: '批量请求失败' } })
  })
  const main = page.locator('[data-route="/roles"]')
  await main.locator('thead th').first().locator('label').click()
  await main.getByRole('button', { name: /批量删除/ }).click()
  await expect(page.getByText('研发、运维')).toBeVisible()
  await page.getByRole('button', { name: '确认批量删除' }).click()
  await expect(page.getByText('正在提交批量删除请求…')).toBeVisible()
  release()
  await expect(page.getByText(/未确认整批处理结果/)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(main.getByText('取消选择 (2)')).toBeVisible()
  expect(requests).toBe(1)
})

test('导出授权、生成、失败和手动重试下载', async ({ page }, info) => {
  await enter(page, info.project.name)
  await page.goto('/#/users')
  const main = page.locator('[data-route="/users"]')
  let auth!: () => void,
    download!: () => void,
    attempt = 0
  const gate = new Promise<void>((r) => (auth = r)),
    ready = new Promise<void>((r) => (download = r))
  await page.route('**/excel/auth/export*', async (route) => {
    await gate
    return route.fulfill({ json: { code: 0, data: 'ticket' } })
  })
  await page.route('**/excel/export/ticket*', async (route) => {
    await ready
    if (!attempt++) return route.fulfill({ json: { code: 500, msg: '下载凭证过期' } })
    return route.fulfill({
      body: 'test',
      headers: { 'Content-Disposition': 'attachment; filename=data.xlsx' },
    })
  })
  const button = main.getByRole('button', { name: /^导\s*出$/ })
  await button.click()
  await expect(main.getByText('正在获取导出凭证…')).toBeVisible()
  auth()
  await expect(main.getByText('正在生成 Excel 文件…')).toBeVisible()
  download()
  await expect(page.getByText('下载凭证过期')).toBeVisible()
  await expect(main.locator('.export-progress')).toHaveCount(0)
  const saved = page.waitForEvent('download', { timeout: 10000 })
  await button.click()
  expect((await saved).suggestedFilename()).toBe('data.xlsx')
  await expect(main.locator('.export-progress')).toHaveCount(0)
})

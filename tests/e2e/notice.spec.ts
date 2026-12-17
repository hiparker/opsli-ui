import { test, expect } from '@playwright/test'
import { testUser, testMenus } from '../../packages/testing/src'

test('公告按角色投递，核对范围、版本、已读名单和撤回', async ({ page }, info) => {
  const role = '9007199254740999'
  const id = '9007199254741001'
  let state = 'draft',
    version = 1
  let saved = false
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'test-session'),
    'opsli-' + info.project.name + '-session',
  )
  await page.route('**/opsli-boot/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const op = url.pathname.split('/').pop()!
    const params = url.searchParams
    if (op === 'stream') {
      expect(req.headers()['t-authorization']).toBe('test-session')
      expect(url.search).toBe('')
      return route.fulfill({ status: 204 })
    }
    const doc = {
      id,
      title: '月末核对',
      content: '核对本月汇总',
      state,
      version,
      audience: { type: 'role', ids: [role] },
    }
    const data: Record<string, unknown> = {
      getInfo: { ...testUser, perms: [...testUser.perms, 'system_notice_manage'] },
      findMenuTree: testMenus,
      findPage: { total: 0, rows: [] },
      unread: 0,
      page: { total: 0, rows: [] },
      list: { total: saved ? 1 : 0, rows: saved ? [doc] : [] },
      options: { total: 1, rows: [{ id: role, name: '财务' }] },
      save: id,
      preview: { fingerprint: 'verified', recipients: 2 },
      stats: {
        total: 2,
        read: 1,
        rows: [
          { id: '1', name: '甲', readAt: '2026-12-17 16:00:00' },
          { id: '2', name: '乙' },
        ],
      },
    }
    if (op === 'save') {
      expect(req.postDataJSON()).toMatchObject({ state: 'draft', audience: { type: 'role', ids: [role] } })
      saved = true
    }
    if (op === 'publish' || op === 'withdraw') {
      expect(req.method()).toBe('POST')
      expect(params.get('version')).toBe(String(version))
      expect(params.get('id')).toBe(id)
      if (op === 'publish') expect(params.get('fingerprint')).toBe('verified')
      state = op === 'publish' ? 'published' : 'withdrawn'
      version++
    }
    await route.fulfill({ json: { code: 0, data: data[op] ?? null } })
  })
  const click = (name: string) =>
    page.getByRole('button', { name: new RegExp('^' + name.split('').join('\\s*') + '$') }).click()
  await page.goto('/#/roles')
  await page.getByTitle('消息中心').click()
  await click('通知公告管理')
  await click('新建公告')
  await page.getByLabel('标题', { exact: true }).fill('月末核对')
  await page.getByLabel('正文', { exact: true }).fill('核对本月汇总')
  await click('下一步')
  await click('指定角色')
  await page.getByLabel('财务', { exact: true }).check()
  await click('保存草稿')
  await click('发布')
  await expect(page.getByText('指定角色，共 2 人')).toBeVisible()
  await expect(page.locator('.nc-names')).toContainText('财务')
  await click('确认发布')
  await click('阅读统计')
  await expect(page.locator('.nc-reader')).toHaveCount(2)
  await expect(page.getByText('已读 1', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await click('撤回')
  await click('确认')
  await expect(page.locator('.nc article')).toContainText('已撤回')
})

test('侧栏四个消息页面、发送时间与已读进度、个人消息与铃铛共用状态', async ({ page }, info) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, 'test-session'),
    'opsli-' + info.project.name + '-session',
  )
  const menu = {
    path: '/messages',
    component: 'Layout',
    title: '消息管理',
    children: Object.entries({
      notices: '通知公告',
      templates: '消息模板',
      sent: '发送记录',
      inbox: '我的消息',
    }).map(([path, title]) => ({ path, title, component: 'messages/' + path })),
  }
  let read = false
  await page.route('**/opsli-boot/**', async (route) => {
    const url = new URL(route.request().url())
    const op = url.pathname.split('/').pop()!
    if (op === 'stream') return route.fulfill({ status: 204 })
    if (op === 'findMenuTree') expect(url.searchParams.get('messageMenu')).toBe('true')
    if (op === 'read') read = true
    const document = {
      id: '20',
      version: 3,
      title: '调休安排',
      content: '详见日历',
      state: 'withdrawn',
      audience: { type: 'all', ids: [] },
      updatedAt: '2026-12-02 10:00:00',
    }
    const data: Record<string, unknown> = {
      getInfo: { ...testUser, perms: [...testUser.perms, 'system_notice_manage'] },
      findMenuTree: [...testMenus, menu],
      findPage: { total: 0, rows: [] },
      unread: read ? 0 : 1,
      page: {
        total: 1,
        rows: [
          {
            id: '25',
            title: '例会提醒',
            content: '上午例会',
            read,
            category: 'notice',
            createdAt: '2026-12-02 09:00:00',
          },
        ],
      },
      records: {
        total: 1,
        rows: [{ document, sentAt: '2026-12-01 10:00:00', sender: '测试管理员', recipients: 10, read: 3 }],
      },
      list: { total: 0, rows: [] },
      read: 1,
    }
    await route.fulfill({ json: { code: 0, data: data[op] ?? null } })
  })
  await page.goto('/#/roles')
  const side = page.locator('aside')
  const active = page.locator('main [data-route]:visible')
  await side.getByText('消息管理', { exact: true }).click()
  for (const [item, action] of [
    ['通知公告', '新建公告'],
    ['消息模板', '新建模板'],
    ['发送记录', '阅读统计'],
    ['我的消息', '全部已读'],
  ]) {
    await side.getByText(item, { exact: true }).click()
    await expect(active.getByRole('heading', { name: item })).toBeVisible()
    await expect(active.getByRole('button', { name: action })).toBeVisible()
    if (item === '发送记录') {
      await expect(active).toContainText('已读 3 / 10')
      await expect(active).toContainText('测试管理员')
      await expect(active).toContainText('2026-12-01 10:00:00')
      await expect(active).not.toContainText('2026-12-02')
      await expect(active.getByText('新建公告')).toHaveCount(0)
    }
  }
  await active.getByTitle('标记已读').click()
  const bell = page.getByTitle('消息中心')
  await expect(bell.locator('b')).toHaveCount(0)
  await bell.click()
  await expect(page.locator('.panel-content .inbox-list article')).toHaveAttribute('data-unread', 'false')
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(active.getByRole('heading', { name: '我的消息' })).toBeVisible()
})

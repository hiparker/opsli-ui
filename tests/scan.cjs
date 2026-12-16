/* eslint-disable @typescript-eslint/no-require-imports */
const { chromium } = require('@playwright/test')
const fs = require('node:fs')
const path = require('node:path')
const out = process.env.OPSLI_SHOTS
const fixture = process.env.OPSLI_E2E_FIXTURE
if (!out || !fixture || process.env.OPSLI_ISOLATED !== 'yes')
  throw Error('需设置隔离库账号路径、隔离标记和输出目录')
const user = JSON.parse(fs.readFileSync(fixture, 'utf8'))
async function scan(browser, edition, port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('请指定隔离前端端口')
  const dest = path.join(out, edition)
  fs.mkdirSync(dest, { recursive: true })
  const root = 'http://127.0.0.1:' + port
  const p = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  p.setDefaultTimeout(30000)
  p.on('pageerror', (e) => {
    console.error(edition, 'pageerror', e.message.slice(0, 100))
    process.exitCode = 1
  })
  await p.goto(root)
  await p.getByPlaceholder('用户名 / 手机号 / 邮箱').fill(user.principal)
  await p.locator('input[type=password]').fill(user.password)
  await p.locator('form button[type=submit]').click()
  await p.locator('.shell').waitFor()
  const routes = await p
    .locator('.sidebar a')
    .evaluateAll((a) => a.map((n) => n.hash.slice(1)).filter(Boolean))
  const report = []
  if (!routes.includes('/deve/vab/form')) throw Error('未加载开发菜单')
  for (const route of new Set(['/', ...routes, '/personal/center'])) {
    if (route !== '/') await p.goto(root + '/#' + route)
    const active = p.locator(
      'main [data-route=' + JSON.stringify(route === '/' ? '/index' : route) + ']:visible',
    )
    await active.waitFor()
    await active.locator('h1').first().waitFor()
    if (route === '/devops/sysmonitor') {
      await active.getByText('立即采样').click()
      await active.locator('.trend canvas').waitFor()
    }
    if (['/', '/index', '/deve/vab/echarts'].includes(route)) {
      await active.locator('.chart canvas').first().waitFor()
    }
    const demo = /^\/(deve\/(vab|mall)|examples)\//.test(route)
    if (demo) {
      await active.locator('.lab-body').waitFor()
      await active.locator('.lab-body > .empty .spin').waitFor({ state: 'hidden' })
      if ((await active.locator('h1').first().innerText()) === '未找到示例')
        throw Error('示例缺失 ' + route)
    }
    await p.waitForTimeout(280)
    if (await active.locator('.grid-frame[aria-busy]').count())
      await active.locator('.grid-frame[aria-busy=false]').first().waitFor()
    for (const width of [1366, 375]) {
      await p.setViewportSize({ width, height: width > 500 ? 768 : 667 })
      await p.waitForTimeout(280)

      const metrics = await active.evaluate((el) => {
        const bad = Array.from(
          el.querySelectorAll(
            'button,input,select,textarea,.native,.ant-select,.arco-select,h2,h1,.cell-text,.row-actions',
          ),
        )
          .filter(
            (x) =>
              x.offsetWidth &&
              !(x.matches('input,textarea') || x.closest('.cm-editor')) &&
              ((x.scrollWidth > x.clientWidth + 2 && getComputedStyle(x).textOverflow !== 'ellipsis') ||
                (!x.closest('.grid-frame,.segments,.ant-pagination,.arco-pagination,.object-list') &&
                  x.getBoundingClientRect().right > innerWidth + 2)),
          )
          .map((x) => x.tagName + '.' + x.className)
          .slice(0, 6)
        return {
          bad,
          px: document.documentElement.scrollWidth - innerWidth,
          controls: el.querySelectorAll('button,input,select,textarea,[role=button]').length,
          missing: !el.querySelector('h1'),
          height: el.clientHeight,
        }
      })
      report.push({ route, width, ...metrics })

      if (metrics.px > 1 || metrics.bad.length || (demo && (!metrics.controls || metrics.missing))) {
        console.error(edition, route, width, metrics)
        process.exitCode = 1
      }
      await p.screenshot({ path: path.join(dest, route.replaceAll('/', '_') + '-' + width + '.png') })
    }
  }
  fs.writeFileSync(path.join(dest, 'audit.json'), JSON.stringify(report))
  console.log(edition, report.length)
  await p.close()
}
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' })
  try {
    for (const edition of ['arco', 'antd'])
      await scan(b, edition, Number(process.env['OPSLI_' + edition.toUpperCase() + '_PORT']))
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e.message.slice(0, 450))
  process.exitCode = 1
})

/* eslint-disable @typescript-eslint/no-require-imports */
const { chromium } = require('@playwright/test')
const fs = require('node:fs')
const out = process.env.OPSLI_SHOTS,
  stage = process.argv[2]
if (!out || !['before', 'after'].includes(stage)) throw Error('设置 OPSLI_SHOTS 并传入 before 或 after')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' })
  try {
    for (const [name, port] of [
      ['arco', 5173],
      ['antd', 5174],
    ]) {
      const path = out + '/' + name + '-' + stage
      const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } })
      const p = await ctx.newPage(),
        root = 'http://127.0.0.1:' + port
      p.setDefaultTimeout(12000)
      await p.goto(root)
      await p.getByRole('button', { name: '快速登录' }).click()
      await p.getByRole('button', { name: /系统管理员/ }).click()
      await p.locator('.shell').waitFor()
      const settle = async () => {
        await p.waitForTimeout(430)
      }
      const shot = async (id) => {
        await settle()
        await p.screenshot({ path: path + '-' + id + '.png' })
      }
      await p.locator('.chart canvas').first().waitFor()
      await shot('home')
      await p.goto(root + '/#/org/tenant')
      const add = p.getByText('新增', { exact: true }).first()
      await add.waitFor()
      await p.locator('.grid-frame[aria-busy=false]').waitFor()
      await shot('list')
      await add.click()
      await p.locator('.panel-content').waitFor()
      await shot('editor')
      await p.keyboard.press('Escape')
      await p.locator('.panel-content').waitFor({ state: 'hidden' })
      await p.goto(root + '/#/personal/center')
      await p.getByText('更换头像', { exact: true }).first().waitFor()
      await shot('profile')
      await p.goto(root + '/#/org/tenant')
      await add.waitFor()
      await settle()
      const metrics = await p.evaluate(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
        const result = { tab: [], dialog: [], feedback: [], long: [], frames: [] }
        const observer = new PerformanceObserver((items) =>
          result.long.push(...items.getEntries().map((e) => e.duration)),
        )
        observer.observe({ type: 'longtask' })
        const frame = () => new Promise((r) => requestAnimationFrame(r))
        const run = async (el, ready, kind) => {
          if (!el) throw Error('missing ' + kind)
          const start = performance.now()
          el.click()
          await frame()
          result.feedback.push(performance.now() - start)
          while (!ready()) {
            if (performance.now() - start > 2000) throw Error('timeout ' + kind)
            await frame()
          }
          await frame()
          result[kind].push(performance.now() - start)
        }
        let prev = 0,
          raf
        const count = (t) => {
          if (prev) result.frames.push(t - prev)
          prev = t
          raf = requestAnimationFrame(count)
        }
        raf = requestAnimationFrame(count)
        for (let i = 0; i < 20; i++) {
          const route = i % 2 ? '/org/tenant' : '/personal/center'
          await run(
            document.querySelector('.tabs a[href="#' + route + '"]'),
            () => document.querySelector('[data-route="' + route + '"]:not([hidden])'),
            'tab',
          )
          await sleep(230)
        }
        result.nodes = [
          document.querySelectorAll('[data-route]').length,
          document.querySelectorAll('canvas').length,
        ]
        for (let i = 0; i < 20; i++) {
          const add = [...document.querySelectorAll('main button')].find(
            (e) => e.offsetWidth && e.innerText.trim() === '新增',
          )
          await run(add, () => document.querySelector('.panel-content')?.offsetWidth, 'dialog')
          await sleep(290)
          const close =
            document.querySelector(
              '.arco-modal-close-icon,.arco-drawer-close-icon,.ant-modal-close,.arco-modal-close-btn',
            ) ||
            [...document.querySelectorAll('button')].find(
              (el) => el.offsetWidth && el.textContent.replace(/\s/g, '') === '取消',
            )
          if (!close)
            throw Error(
              'missing dialog close ' +
                i +
                ' ' +
                document.querySelector('.panel-content')?.parentElement?.className,
            )
          close.click()
          const exit = performance.now()
          while (document.querySelector('.panel-content')?.offsetWidth) {
            if (performance.now() - exit > 2000) throw Error('dialog exit timeout')
            await frame()
          }
          await sleep(Math.max(0, 340 - performance.now() + exit))
        }
        cancelAnimationFrame(raf)
        observer.disconnect()
        return Object.fromEntries(
          Object.entries(result).map(([k, v]) => [
            k,
            k === 'nodes'
              ? v
              : {
                  n: v.length,
                  p95: Math.round(v.sort((a, b) => a - b)[Math.ceil(v.length * 0.95) - 1] || 0),
                  max: Math.round(Math.max(0, ...v)),
                },
          ]),
        )
      })
      console.log(name, metrics)
      fs.writeFileSync(path + '.json', JSON.stringify(metrics, null, 2))
      await ctx.close()
    }
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

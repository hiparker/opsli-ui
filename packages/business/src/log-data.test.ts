import { it, expect } from 'vitest'
import { clientName, logText } from './log-data'
it('客户端摘要优先识别实际浏览器，保留未知客户端原文', () => {
  for (const [ua, label] of [
    ['Mozilla (Macintosh; Intel Mac OS X) Chrome/159.0.0 Safari/537.36', 'Chrome 159 · macOS'],
    ['Windows Chrome/130.1 Edg/131.1', 'Edge 131 · Windows'],
    ['iPhone Version/18.1 Mobile Safari/604.1', 'Safari 18 · iOS'],
    ['Android Chrome/103.1 MicroMessenger/8.1', '微信 8 · Android'],
    ['Linux Firefox/105', 'Firefox 105 · Linux'],
    ['Chrome/122', 'Chrome 122'],
    ['Local, Client', 'Local, Client'],
  ])
    expect(clientName(ua)).toBe(label)
})
it('日志文本仅格式化有效对象和数组，编号、逗号、纯文本原样保留', () => {
  const id = '2132765774939734017'
  expect(logText(id)).toBe(id)
  expect(logText('{"id":' + id + '}')).toContain(id)
  expect(logText(' [1, 2]')).toContain('\n')
  expect(logText('[记录] a,b')).toBe('[记录] a,b')
  expect(logText({ id })).toContain(id)
  expect(logText(undefined)).toBe('—')
})

import { expect, it } from 'vitest'
import { isLocalHttp, isModelAddress } from './model-address'

it('本机 HTTP 与 HTTPS 地址共用校验，拒绝向远端发送明文请求', () => {
  for (const url of ['http://localhost', 'http://127.0.0.1/v1', 'http://[::1]/v1/chat/completions']) {
    expect(isLocalHttp(url)).toBe(true)
    expect(isModelAddress(url)).toBe(true)
  }
  expect(isModelAddress('https://gateway.internal')).toBe(true)
  for (const url of [
    'http://gateway.internal',
    'http://localhost.example.invalid',
    'http://localhost@foo',
    'http://localhost/?key=x',
    'https://service.invalid#fragment',
  ]) {
    expect(isModelAddress(url), url).toBe(false)
  }
})

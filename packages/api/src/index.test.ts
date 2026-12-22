import { vi, afterEach, expect, it } from 'vitest'
import axios from 'axios'
import { JSEncrypt } from 'jsencrypt'
import CryptoJS from 'crypto-js'
import { session, useSession } from '@opsli/core'
import {
  api,
  call,
  decode,
  unwrap,
  attachment,
  saveResponse,
  seal,
  decrypt,
  login,
  bootstrap,
  sendCode,
  report,
  BusinessError,
  excel,
  upload,
} from './index'
import { testUser, testMenus } from '../../testing/src'
afterEach(() => {
  vi.restoreAllMocks()
  session('')
  vi.useRealTimers()
})
const rsa = new JSEncrypt({ default_key_size: '1024' })
const key = rsa.getPublicKeyB64()
const response = (data: unknown) => ({
  data: JSON.stringify({ code: 0, data }),
  headers: {},
  status: 200,
  statusText: 'OK',
  config: { headers: new axios.AxiosHeaders() },
})
it('保留数字业务码、版本和 19 位主键精度', () => {
  expect(decode('{"code":0,"id":1234567890123456789,"version":3,"sum":1.25}')).toEqual({
    code: 0,
    id: '1234567890123456789',
    version: 3,
    sum: 1.25,
  })
  expect(unwrap({ code: 200, data: 'ok', msg: '' })).toBe('ok')
})
it('加密跨块中文与补充平面字符', () => {
  const value = { name: '测😀试'.repeat(48) }
  const bytes = atob(seal(value, key).encryptData)
  let raw = ''
  for (let i = 0; i < bytes.length; i += 128) raw += rsa.decrypt(btoa(bytes.slice(i, i + 128)))
  expect(JSON.parse(raw)).toEqual(value)
})
it('DES 登录与身份加载', async () => {
  const payload = { accessToken: 'example' }
  const encoded = CryptoJS.DES.encrypt(JSON.stringify(payload), CryptoJS.enc.Base64.parse(key), {
    mode: CryptoJS.mode.ECB,
    padding: CryptoJS.pad.Pkcs7,
  }).toString()
  expect(decrypt(encoded, key)).toEqual(payload)
  const spy = vi
    .spyOn(axios, 'request')
    .mockResolvedValueOnce(response(key))
    .mockResolvedValueOnce(response(encoded))
    .mockResolvedValueOnce(response(testUser))
    .mockResolvedValueOnce(response(testMenus))
  await login({ principal: 'tester' }, false)
  await bootstrap()
  expect(useSession.getState()).toMatchObject({ user: testUser, menus: testMenus, token: 'example' })
  expect(spy.mock.calls[2][0].headers).toEqual({ 'T-Authorization': 'example' })
  expect(spy.mock.calls[3][0].params).toEqual({ messageMenu: true })
})
it('验证码请求、空凭证与上传', async () => {
  const spy = vi
    .spyOn(axios, 'request')
    .mockResolvedValueOnce(response(key))
    .mockResolvedValueOnce(response('sent'))
    .mockResolvedValueOnce(response(key))
    .mockResolvedValueOnce(response({}))
    .mockResolvedValueOnce(response({}))
  await sendCode('email', 'mail@example.com')
  expect(spy.mock.calls[1][0].data).toHaveProperty('encryptData')
  await expect(login({}, true)).rejects.toThrow('凭证')
  await upload(api + 'upload', new File(['image'], 'file'))
  expect(spy.mock.calls[4][0].data).toBeInstanceOf(FormData)
})
it('身份切换后拒绝迟到的响应', async () => {
  vi.spyOn(axios, 'request').mockImplementation(async () => {
    session('next')
    return response('old')
  })
  await expect(call(api + 'old')).rejects.toMatchObject({ name: 'AbortError' })
  report(new DOMException('stale', 'AbortError'))
  expect(useSession.getState().notice).toBeUndefined()
})
it('错误、权限、版本冲突和会话过期', () => {
  for (const code of [10100, 10107, 401, 402, 100208, 100209, 403, 100210]) {
    location.hash = '#/roles'
    session('old')
    useSession.setState({ user: testUser })
    expect(() => unwrap({ code, data: null, msg: '错误' })).toThrow(BusinessError)
    const denied = [403, 100210].includes(code)
    expect(location.hash).toBe(denied ? '#/401' : '#/roles')
    if ([401, 402, 100208, 100209].includes(code)) {
      expect(useSession.getState().token).toBe('')
      expect(useSession.getState().user).toBeUndefined()
    } else expect(useSession.getState().token).toBe('old')
  }
  report(new BusinessError(10107, '冲突'))
  expect(useSession.getState().notice?.conflict).toBe(true)
  report(new Error('请求失败'))
  expect(useSession.getState().notice?.text).toBe('请求失败')
})
it('防止令牌进入查询参数和外部地址', async () => {
  const spy = vi.spyOn(axios, 'request').mockResolvedValue(response([]))
  await call(api + 'test', 'get', { 'T-Authorization': 'no', orgIdGroup: '' })
  expect(spy.mock.calls[0][0].params).toEqual({ orgIdGroup: '' })
  await expect(call('https://outside')).rejects.toThrow('无效')
})
it('文件名和 JSON 错误识别', async () => {
  expect(attachment("attachment; filename*=UTF-8''%E4%B8%AD.xlsx")).toBe('中.xlsx')
  expect(attachment('attachment; filename="../a.zip"')).toBe('a.zip')
  expect(attachment('filename=x.html')).toBe('')
  const blob = {
    size: 12,
    type: 'application/json',
    text: async () => '{"code":10100,"msg":"拒绝"}',
  } as Blob
  await expect(saveResponse(blob, 'attachment')).rejects.toThrow('拒绝')
})
it('导出使用短期凭证及认证头、释放下载链接', async () => {
  vi.useFakeTimers()
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  URL.createObjectURL = vi.fn(() => 'blob:local')
  URL.revokeObjectURL = vi.fn()
  const spy = vi
    .spyOn(axios, 'request')
    .mockResolvedValueOnce(response('ticket'))
    .mockResolvedValueOnce({
      ...response(null),
      data: new Blob(['file']),
      headers: { 'content-disposition': 'attachment; filename=a.xlsx' },
    })
  await excel('test', {}, true)
  expect(spy.mock.calls[1][0].url).toBe(api + 'test/excel/export/ticket')
  expect(click).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(31000)
  expect(URL.revokeObjectURL).toHaveBeenCalledOnce()
})
it('行锁仍保留当前输入', () => {
  report(new BusinessError(10100, '记录锁定'))
  expect(useSession.getState().notice?.text).toContain('保留')
})
it('AI 筛选与分析在弹窗内处理权限拒绝，普通接口仍跳转，登录失效仍退出', async () => {
  location.hash = '#/list'
  session('mock')
  useSession.setState({ user: testUser })
  const denied = { ...response(null), status: 403 }
  vi.spyOn(axios, 'request')
    .mockResolvedValueOnce(denied)
    .mockResolvedValueOnce({ ...response(null), data: '{"code":100210}' })
    .mockResolvedValueOnce(denied)
    .mockResolvedValueOnce(denied)
    .mockResolvedValueOnce(denied)
    .mockResolvedValueOnce({ ...response(null), status: 401 })
  await expect(call(api + 'ai/filter/capabilities')).rejects.toMatchObject({ code: 403 })
  await expect(call(api + 'ai/filter/parse', 'post')).rejects.toMatchObject({ code: 100210 })
  await expect(call(api + 'ai/filter/ask', 'post')).rejects.toMatchObject({ code: 403 })
  await expect(call(api + 'ai/filter/analysis', 'post')).rejects.toMatchObject({ code: 403 })
  expect(location.hash).toBe('#/list')
  await expect(call(api + 'test')).rejects.toMatchObject({ code: 403 })
  expect(location.hash).toBe('#/401')
  await expect(call(api + 'ai/filter/capabilities')).rejects.toMatchObject({ code: 401 })
  expect(useSession.getState().token).toBe('')
})

it('未登录的认证失败、权限不足、下载会话失效分别处理', async () => {
  const mock = vi.spyOn(axios, 'request')
  const deny = (status: number) =>
    mock.mockResolvedValueOnce({ ...response(null), status, data: 'Access denied' })
  deny(401)
  await expect(call(api + 'test')).rejects.toMatchObject({ code: 401 })
  session('token')
  deny(403)
  await expect(call(api + 'test')).rejects.toMatchObject({ code: 403 })
  expect(useSession.getState().token).toBe('token')
  deny(401)
  await expect(call(api + 'test')).rejects.toMatchObject({ code: 401 })
  expect(useSession.getState().token).toBe('')
  session('download')
  const blob = { type: 'application/json', text: async () => '{"code":401}' } as Blob
  await expect(saveResponse(blob, '')).rejects.toMatchObject({ code: 401 })
  expect(useSession.getState().token).toBe('')
  session('new')
  const abort = new AbortController()
  abort.abort()
  await expect(saveResponse(blob, '', abort.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(useSession.getState().token).toBe('new')
})
it('导出阶段按真实传输字节提示，未知长度不伪造进度，失败不下载', async () => {
  const progress = vi.fn()
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click')
  vi.spyOn(axios, 'request')
    .mockResolvedValueOnce(response('ticket'))
    .mockImplementationOnce(async (options) => {
      const event = { loaded: 2048, bytes: 2048, lengthComputable: false }
      options.onDownloadProgress?.(event)
      options.onDownloadProgress?.({ ...event, total: 4096, lengthComputable: true })
      return {
        ...response(null),
        data: new Blob([JSON.stringify({ code: 500, msg: '导出失败' })], { type: 'application/json' }),
      }
    })
  await expect(excel('test', {}, false, progress)).rejects.toThrow('导出失败')
  expect(progress.mock.calls.flat()).toEqual([
    '正在获取导出凭证…',
    '正在生成 Excel 文件…',
    '已接收 2 KB',
    '正在下载 50%',
  ])
  expect(click).not.toHaveBeenCalled()
})

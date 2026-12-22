import axios from 'axios'
import { JSEncrypt } from 'jsencrypt'
import CryptoJS from 'crypto-js'
import { parse, parseNumberAndBigInt } from 'lossless-json'
import { useSession, session, notify, sessionSignal } from '@opsli/core'
import { clean, type Row, type Result, type User, type Menu } from '@opsli/shared'

export const base = import.meta.env.VITE_API_BASE || '/opsli-boot'
export const api = '/api/v1/'
export const sys = api + 'system/'
export const account = sys + 'user/'
export const gen = api + 'generator/'
export const decode = (s: string) =>
  parse(
    s,
    (_, v) => (typeof v === 'bigint' ? (Number.isSafeInteger(Number(v)) ? Number(v) : String(v)) : v),
    parseNumberAndBigInt,
  )
export class BusinessError extends Error {
  constructor(
    public code: number,
    text: string,
  ) {
    super(text)
  }
}
export function unwrap<T>(res: Result<T>, redirectOnDenied = true) {
  if (res && [0, 200].includes(res.code)) return res.data
  const code = res?.code
  // The security entry point reports invalid credentials as a business 401 in HTTP 200.
  const { token, user } = useSession.getState()
  if (token && [401, 402, 100208, 100209].includes(code)) {
    session('')
    const message = '登录已失效，请重新登录'
    notify(message, true)
    throw new BusinessError(code, message)
  }
  if (redirectOnDenied && user && [403, 100210].includes(code)) location.hash = '/401'
  throw new BusinessError(code, res?.msg || '接口返回异常，请重试')
}
export function report(e: unknown) {
  if (axios.isCancel(e)) return
  if (e instanceof DOMException && e.name === 'AbortError') return
  if (e instanceof BusinessError && e.code === 10100) {
    notify((e.message || '数据暂时锁定') + '，请核对后重试，已保留当前输入', true, true)
    return
  }
  const conflict = e instanceof BusinessError && e.code === 10107
  notify(
    conflict
      ? '数据已被修改或删除，本次未保存。已保留当前输入。'
      : e instanceof Error
        ? e.message
        : '操作失败',
    true,
    conflict,
  )
}
export type Method = 'get' | 'post' | 'params' | 'secure' | 'file' | 'postFile'
export function attachment(header: string) {
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header)
  const plain = /filename\s*=\s*(?:"([^"]+)"|([^;]+))/i.exec(header)
  let name = plain?.[1] || plain?.[2] || ''
  try {
    if (encoded) name = decodeURIComponent(encoded[1])
    else if (/^[\x00-\xff]+$/.test(name))
      name = new TextDecoder('utf8', { fatal: true }).decode(Uint8Array.from(name, (c) => c.charCodeAt(0)))
  } catch {
    return ''
  }
  return /\.(xlsx?|zip)$/i.test(name) ? name.split(/[\\/]/).pop() || '' : ''
}
export async function saveResponse(blob: Blob, header: string, signal = sessionSignal()) {
  if (!/^attachment\b/i.test(header) || !blob.size || /json|html/.test(blob.type)) {
    let value
    try {
      value = decode(await blob.text())
    } catch {
      throw Error('未收到有效文件')
    }
    signal.throwIfAborted()
    unwrap(value as Result<unknown>)
    throw Error('文件为空')
  }
  saveBlob(blob, attachment(header) || 'OPSLI')
}
export function saveBlob(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
export function seal(value: Row, pem: string) {
  const rsa = new JSEncrypt()
  rsa.setPublicKey(pem)
  const probe = rsa.encrypt(' ')
  if (!probe) throw Error('公钥无效')
  const limit = atob(probe).length - 11
  let chunk = '',
    len = 0,
    cipher = ''
  function flush() {
    const part = rsa.encrypt(chunk)
    if (!part) throw Error('数据加密失败')
    cipher += atob(part)
    chunk = ''
    len = 0
  }
  for (const c of JSON.stringify(value).replace(
    /[\ud800-\udfff]/g,
    (x) => '\\u' + x.charCodeAt(0).toString(16),
  )) {
    const size = new TextEncoder().encode(c).length
    if (len + size > limit) flush()
    chunk += c
    len += size
  }
  flush()
  return { encryptData: btoa(cipher) }
}
export function decrypt(text: string, key: string) {
  return decode(
    CryptoJS.DES.decrypt(text, CryptoJS.enc.Base64.parse(key), {
      mode: CryptoJS.mode.ECB,
      padding: CryptoJS.pad.Pkcs7,
    }).toString(CryptoJS.enc.Utf8),
  ) as Row
}
const publicKey = () => call<string>(api + 'common/public-key')
type DownloadProgress = (loaded: number, total?: number) => void
export async function call<T = Row>(
  url: string,
  method: Method = 'get',
  args: Row = {},
  download?: DownloadProgress,
  signal?: AbortSignal,
): Promise<T> {
  if (!/^\/(api\/v1\/|system\/)[\w/-]+$/.test(url)) throw Error('无效接口地址')
  const { epoch, token } = useSession.getState()
  const body = method === 'secure' ? seal(args, await publicKey()) : args
  const isFile = method === 'file' || method === 'postFile'
  const query = ['get', 'params', 'file'].includes(method)
  if (epoch !== useSession.getState().epoch) throw new DOMException('会话已切换', 'AbortError')
  const params = query ? clean(args) : undefined
  if (params && args.orgIdGroup === '') params.orgIdGroup = ''
  if (params) delete params['T-Authorization']
  const res = await axios.request({
    baseURL: base,
    signal: signal ? AbortSignal.any([sessionSignal(), signal]) : sessionSignal(),
    url,
    method: method === 'get' || method === 'file' ? 'get' : 'post',
    headers: token ? { 'T-Authorization': token } : {},
    params,
    paramsSerializer: { indexes: null },
    data: query ? undefined : body,
    onDownloadProgress: download ? ({ loaded, total }) => download(loaded, total) : undefined,
    responseType: isFile ? 'blob' : 'text',
    timeout: isFile || body instanceof FormData ? 180000 : 25000,
    transformResponse: (v) => v,
    validateStatus: () => true,
  })
  if (epoch !== useSession.getState().epoch) throw new DOMException('会话已切换', 'AbortError')
  // AI 筛选与分析是列表内的可选操作，权限拒绝由弹窗提示，保留当前查询和输入。
  const redirectOnDenied =
    url !== api + 'ai/filter/capabilities' &&
    url !== api + 'ai/filter/parse' &&
    url !== api + 'ai/filter/ask' &&
    url !== api + 'ai/filter/analysis'
  if (res.status === 401 || res.status === 403) {
    return unwrap<T>(
      {
        code: res.status,
        msg: res.status === 401 ? '认证失败，请重新登录' : '暂无访问权限',
        data: null as T,
      },
      redirectOnDenied,
    )
  }
  if (isFile && res.status === 200) {
    await saveResponse(res.data, res.headers['content-disposition'] || '')
    return undefined as T
  }
  let result
  try {
    result = decode(res.data instanceof Blob ? await res.data.text() : res.data)
  } catch {
    throw Error('服务异常 HTTP ' + res.status)
  }
  if (epoch !== useSession.getState().epoch) throw new DOMException('会话已切换', 'AbortError')
  return unwrap(result as Result<T>, redirectOnDenied)
}
export async function login(data: Row, code: boolean) {
  const key = await publicKey()
  const response = await call<string | Row>(
    code ? '/system/login-by-code' : '/system/login',
    'post',
    seal({ ...data, loginFrom: '0' }, key),
  )
  const user = typeof response === 'string' ? decrypt(response, key) : response
  if (!user?.accessToken) throw Error('登录凭证无效')
  session(user.accessToken)
}
export async function bootstrap() {
  const epoch = useSession.getState().epoch
  const user = await call<User>(account + 'getInfo')
  const menus = await call<Menu[]>(sys + 'menu/findMenuTree', 'params', { messageMenu: true })
  if (epoch !== useSession.getState().epoch) throw new DOMException('会话已切换', 'AbortError')
  useSession.setState({ user, menus })
  return user
}
export const sendCode = (type: string, principal: string, purpose = '0') =>
  call(api + 'common/' + type + '/create-code', 'secure', { [type]: principal, type: purpose })
export async function excel(
  path: string,
  params: Row,
  template = false,
  progress?: (text: string) => void,
) {
  progress?.('正在获取导出凭证…')
  const cert = await call<string>(
    api + path + '/excel/auth/' + (template ? 'import-template-export' : 'export'),
    'get',
    params,
  )
  if (!cert) throw Error('未获得下载凭证')
  progress?.('正在生成 Excel 文件…')
  await call(
    api + path + '/excel/export/' + cert,
    'file',
    params,
    progress
      ? (loaded, total) => {
          progress(
            total
              ? '正在下载 ' + Math.min(100, Math.floor((loaded / total) * 100)) + '%'
              : '已接收 ' + Math.ceil(loaded / 1024) + ' KB',
          )
        }
      : undefined,
  )
}
export async function upload(url: string, file: File) {
  const form = new FormData()
  form.append('file', file)
  return call(url, 'post', form)
}

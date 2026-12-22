// HTTP 仅用于后端本机，最终以服务端对完整地址的授权结果为准。
export const isLocalHttp = (address: string) =>
  /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/[^\s?#@]*)?$/i.test(address.trim())

export const isModelAddress = (address: string) =>
  /^https:\/\/[^\s?#@]+$/i.test(address.trim()) || isLocalHttp(address)

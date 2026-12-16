import { decode } from '@opsli/api'

export function clientName(raw: string) {
  const browser =
    raw.match(/(Edg(?:iOS|A)?|Edge|MicroMessenger|OPR|Firefox|FxiOS)\/(\d+)/i) ??
    raw.match(/(Chrome|CriOS)\/(\d+)/i) ??
    raw.match(/(Version)\/(\d+).*Safari/i)
  if (!browser) return raw
  const names: Record<string, string> = {
    edg: 'Edge',
    edga: 'Edge',
    edgios: 'Edge',
    micromessenger: '微信',
    opr: 'Opera',
    fxios: 'Firefox',
    crios: 'Chrome',
    version: 'Safari',
  }
  const platform = [
    ['iPhone|iPad|iPod', 'iOS'],
    ['Android', 'Android'],
    ['Windows', 'Windows'],
    ['Macintosh', 'macOS'],
    ['Linux', 'Linux'],
  ].find(([pattern]) => new RegExp(pattern, 'i').test(raw))?.[1]
  return [(names[browser[1].toLowerCase()] ?? browser[1]) + ' ' + browser[2], platform]
    .filter(Boolean)
    .join(' · ')
}

export function logText(value: unknown) {
  if (typeof value !== 'string') return JSON.stringify(value, null, 2) ?? '—'
  if (/^\s*[[{]/.test(value)) {
    try {
      return JSON.stringify(decode(value), null, 2)
    } catch {
      return value
    }
  }
  return value
}

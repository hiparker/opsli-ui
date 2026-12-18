export type Source = { path: string; content: string }
export type Preview = { stamp: string; fingerprint: string; files: Source[] }
export type Comparison = { status: '新增' | '相同' | '变更' | '重名' | '无法读取'; original?: string }
export type Line = { kind: 'same' | 'add' | 'remove'; text: string; before?: number; after?: number }

const normalize = (s: string) => s.replace(/\r\n?/g, '\n')

// 仅在浏览器里读取同名候选。重名或超限时保留原文件，绝不自动选中。
export async function compareFiles(sources: Source[], local: File[]): Promise<Comparison[]> {
  const byName = new Map<string, File[]>()
  for (const file of local) {
    const name = file.name.toLowerCase()
    const group = byName.get(name) ?? []
    group.push(file)
    byName.set(name, group)
  }
  const comparisons: Comparison[] = []
  let remaining = 8 * 1024 * 1024
  for (const source of sources) {
    const path = source.path.toLowerCase()
    const candidates = byName.get(path.split('/').pop()!) ?? []
    if (!candidates.length) {
      comparisons.push({ status: '新增' })
      continue
    }
    const exact = candidates.filter((f) =>
      ('/' + (f.webkitRelativePath || f.name).toLowerCase()).endsWith('/' + path),
    )
    const match = exact.length === 1 ? exact[0] : candidates.length === 1 ? candidates[0] : undefined
    if (!match) {
      comparisons.push({ status: '重名' })
      continue
    }
    try {
      if (match.size > Math.min(1024 * 1024, remaining)) throw Error()
      remaining -= match.size
      const original = normalize(await match.text())
      if (original.split('\n', 10001).length > 10000) throw Error()
      comparisons.push({ status: original === normalize(source.content) ? '相同' : '变更', original })
    } catch {
      comparisons.push({ status: '无法读取' })
    }
  }
  return comparisons
}

// 略过相同的首尾行。大段改写直接展示整段替换，限制最长公共子序列的内存开销。
export function lineDiff(before: string, after: string): Line[] {
  const a = before ? normalize(before).split('\n') : []
  const b = after ? normalize(after).split('\n') : []
  const lines: Line[] = []
  let i = 0,
    j = 0,
    m = a.length,
    n = b.length
  const same = () => lines.push({ kind: 'same', text: a[i], before: ++i, after: ++j })
  while (i < m && j < n && a[i] === b[j]) same()
  while (m > i && n > j && a[m - 1] === b[n - 1]) {
    m--
    n--
  }
  const start = i,
    width = n - j + 1
  const index = (x: number, y: number) => (x - start) * width + y - start
  const size = (m - start + 1) * width
  const lcs = size <= 1_000_000 ? new Uint32Array(size) : null
  if (lcs) {
    for (let x = m - 1; x >= start; x--) {
      for (let y = n - 1; y >= start; y--) {
        lcs[index(x, y)] =
          a[x] === b[y]
            ? 1 + lcs[index(x + 1, y + 1)]
            : Math.max(lcs[index(x + 1, y)], lcs[index(x, y + 1)])
      }
    }
  }
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) same()
    else if (i < m && (j === n || !lcs || lcs[index(i + 1, j)] >= lcs[index(i, j + 1)]))
      lines.push({ kind: 'remove', text: a[i], before: ++i })
    else lines.push({ kind: 'add', text: b[j], after: ++j })
  }
  while (i < a.length) same()
  return lines
}

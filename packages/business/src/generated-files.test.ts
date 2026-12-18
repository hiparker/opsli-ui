import { expect, it } from 'vitest'
import { compareFiles, lineDiff } from './generated-files'

function local(path: string, content: string, size = content.length) {
  return {
    webkitRelativePath: path,
    name: path.split('/').pop(),
    size,
    text: async () => content,
  } as File
}
const page = { path: '前端/src/page.ts', content: 'a\nb' }

it('同名候选优先比较完整路径，忽略换行符差异', async () => {
  const result = await compareFiles(
    [page, { path: 'new.ts', content: '' }],
    [local('old/page.ts', 'different'), local('archive/前端/src/page.ts', 'a\r\nb')],
  )
  expect(result).toEqual([{ status: '相同', original: page.content }, { status: '新增' }])
})
it('单个同名文件可跨目录比较，多个同名候选不猜测', async () => {
  const first = local('a/Page.ts', 'handwritten')
  expect(await compareFiles([page], [first])).toEqual([{ status: '变更', original: 'handwritten' }])
  expect(await compareFiles([page], [first, local('b/page.ts', '')])).toEqual([{ status: '重名' }])
})
it('超限文件不作为新增处理', async () => {
  for (const file of [local(page.path, '', 1048577), local(page.path, '\n'.repeat(10000))])
    expect(await compareFiles([page], [file])).toEqual([{ status: '无法读取' }])
})
it('逐行保留公共行和原始行号', () => {
  expect(lineDiff('a\r\nb\nc\nd', 'a\nx\nc\ny\nd')).toEqual([
    { kind: 'same', before: 1, after: 1, text: 'a' },
    { kind: 'remove', before: 2, text: 'b' },
    { kind: 'add', after: 2, text: 'x' },
    { kind: 'same', before: 3, after: 3, text: 'c' },
    { kind: 'add', after: 4, text: 'y' },
    { kind: 'same', before: 4, after: 5, text: 'd' },
  ])
  expect(lineDiff('', 'a')).toEqual([{ kind: 'add', after: 1, text: 'a' }])
  expect(lineDiff('b', '')).toEqual([{ kind: 'remove', before: 1, text: 'b' }])
})
it('大范围改写时保留所有增删行', () => {
  const lines = lineDiff('a\n'.repeat(1000), 'b\n'.repeat(1000))
  expect(lines.filter((line) => line.kind === 'remove')).toHaveLength(1000)
  expect(lines.filter((line) => line.kind === 'add')).toHaveLength(1000)
  expect(lines.at(-1)?.kind).toBe('same')
})

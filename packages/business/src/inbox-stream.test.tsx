import { it, expect, vi } from 'vitest'
import { consumeEvents } from './inbox-stream'
function stream(...frames: string[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(new TextEncoder().encode(frame))
      controller.close()
    },
  })
}
it('分块读取 SSE，忽略心跳、未知事件和未结束的帧', async () => {
  const receive = vi.fn()
  await consumeEvents(
    stream(
      'eve',
      'nt:ready\r\ndata:1\r',
      '\n\r\nevent:heartbeat\n\nevent: changed\ndata:1\n\nevent:other\n\nevent:cha',
      'nged\n',
    ),
    receive,
  )
  expect(receive.mock.calls).toEqual([['ready'], ['changed']])
})
it('拒绝没有分隔符的过大帧', async () => {
  await expect(consumeEvents(stream('x'.repeat(4097)), vi.fn())).rejects.toThrow('无效')
})

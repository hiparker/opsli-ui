import { useEffect } from 'react'
import { base, sys } from '@opsli/api'
import { sessionSignal, useSession } from '@opsli/core'

// EventSource cannot attach the session header. Never put credentials in the URL.
export async function consumeEvents(body: ReadableStream<Uint8Array>, receive: (event: string) => void) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return
      const frames = (pending + decoder.decode(value, { stream: true })).split(/\r?\n\r?\n/)
      pending = frames.pop() || ''
      if (pending.length > 4096) throw Error('无效的消息事件')
      for (const frame of frames) {
        const event = /^event:\s*(ready|changed)\s*$/m.exec(frame)
        if (event) receive(event[1])
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

export function useInboxStream(refresh: () => Promise<unknown>) {
  const epoch = useSession((s) => s.epoch)
  useEffect(() => {
    const token = useSession.getState().token
    if (!token) return
    const stop = new AbortController()
    const signal = AbortSignal.any([sessionSignal(), stop.signal])
    let delay = 1000,
      reconnect: ReturnType<typeof setTimeout>,
      update: ReturnType<typeof setTimeout>
    async function connect() {
      if (signal.aborted) return
      try {
        const response = await fetch(base + sys + 'inbox/stream', {
          headers: { 'T-Authorization': token, Accept: 'text/event-stream' },
          signal,
          cache: 'no-store',
        })
        if (
          response.ok &&
          response.body &&
          response.headers.get('content-type')?.startsWith('text/event-stream')
        ) {
          await consumeEvents(response.body, () => {
            delay = 1000
            clearTimeout(update)
            update = setTimeout(() => {
              if (!signal.aborted) void refresh()
            }, 80)
          })
        } else {
          await response.body?.cancel()
        }
      } catch {
        // Polling stays active while the stream or proxy is unavailable.
      }
      if (!signal.aborted) {
        reconnect = setTimeout(connect, delay)
        delay = Math.min(delay * 2, 60000)
      }
    }
    void connect()
    return () => {
      stop.abort()
      clearTimeout(reconnect)
      clearTimeout(update)
    }
  }, [epoch, refresh])
}

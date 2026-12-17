import { useRef, useState } from 'react'
import { clampWidth } from './list-preferences'

export function ResizeHandle({
  label,
  width,
  commit,
}: {
  label: string
  width: number
  commit: (next?: number) => void
}) {
  const origin = useRef<{ x: number; width: number }>()
  const [delta, preview] = useState(0)
  return (
    <span
      className="column-grip"
      tabIndex={0}
      role="separator"
      aria-orientation="vertical"
      aria-label={'调整' + label + '列宽'}
      aria-valuemin={96}
      aria-valuemax={480}
      aria-valuenow={width}
      title="拖动或按左右方向键调宽，双击恢复"
      style={{ transform: 'translateX(' + delta + 'px)' }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home') {
          e.preventDefault()
          e.stopPropagation()
          commit(e.key === 'Home' ? undefined : clampWidth(width + (e.key === 'ArrowLeft' ? -16 : 16)))
        }
      }}
      onDoubleClick={() => commit()}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return
        e.stopPropagation()
        origin.current = { x: e.clientX, width }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const start = origin.current
        if (start && e.isPrimary) preview(clampWidth(start.width + e.clientX - start.x) - start.width)
      }}
      onPointerUp={(e) => {
        const start = origin.current
        if (!start || !e.isPrimary) return
        if (Math.abs(e.clientX - start.x) > 2) commit(clampWidth(start.width + e.clientX - start.x))
        origin.current = undefined
        preview(0)
      }}
      onLostPointerCapture={() => {
        origin.current = undefined
        preview(0)
      }}
    />
  )
}

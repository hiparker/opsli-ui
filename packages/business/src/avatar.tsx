import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { Area } from 'react-easy-crop'
import { RotateCcw, RotateCw, Plus, Minus, ImagePlus } from 'lucide-react'
import { account, api, call, upload, report } from '@opsli/api'
import { useSession } from '@opsli/core'
import { useTask, useUI } from './ui'

const Cropper = lazy(() => import('react-easy-crop'))
// react-easy-crop 给出的像素位置以旋转后的外接矩形为基准
function draw(target: HTMLCanvasElement, img: HTMLImageElement, rotation: number, area: Area) {
  const ctx = target.getContext('2d')
  if (!ctx || area.width < 1 || area.height < 1) throw Error('图片无法裁剪')
  const w = img.naturalWidth,
    h = img.naturalHeight,
    swap = rotation % 180 !== 0
  ctx.save()
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, target.width, target.height)
  ctx.scale(target.width / area.width, target.height / area.height)
  ctx.translate((swap ? h : w) / 2 - area.x, (swap ? w : h) / 2 - area.y)
  ctx.rotate((rotation * Math.PI) / 180)
  ctx.drawImage(img, -w / 2, -h / 2)
  ctx.restore()
}
export function Face({ small = false }: { small?: boolean }) {
  const user = useSession((s) => s.user)
  const [failed, set] = useState('')
  const url = user?.avatar
  return (
    <b className={'user-face' + (small ? ' tiny' : '')}>
      {url && failed !== url ? (
        <img src={url} alt="头像" onError={() => set(url)} />
      ) : (
        user?.realName?.[0] || 'O'
      )}
    </b>
  )
}
export default function Avatar({ close, done }: { close: () => void; done: () => Promise<void> }) {
  const current = useSession((s) => s.user?.avatar)
  const [file, pick] = useState<File>(),
    [img, load] = useState<HTMLImageElement>(),
    [error, fail] = useState(''),
    [crop, move] = useState({ x: 0, y: 0 }),
    [zoom, scale] = useState(1),
    [rotation, rotate] = useState(0),
    [area, setArea] = useState<Area>()
  const circle = useRef<HTMLCanvasElement>(null),
    square = useRef<HTMLCanvasElement>(null)
  const { busy, run } = useTask(),
    { Panel } = useUI()
  function reset() {
    move({ x: 0, y: 0 })
    scale(1)
    rotate(0)
  }
  useEffect(() => {
    if (!file && !current) return
    let stale = false
    const url = file ? URL.createObjectURL(file) : current
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.src = url
    fail('')
    load(undefined)
    setArea(undefined)
    reset()
    image
      .decode()
      .then(() => {
        if (stale) return
        if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > 32000000) throw Error()
        load(image)
      })
      .catch(() => {
        if (!stale)
          fail(file ? '图片损坏或超过 3200 万像素，请重新选择' : '原头像无法读取，请重新选择本地图片')
      })
    return () => {
      stale = true
      if (file) URL.revokeObjectURL(url)
    }
  }, [file, current])
  useEffect(() => {
    if (!img || !area) return
    const id = requestAnimationFrame(() => {
      for (const c of [circle.current, square.current]) if (c) draw(c, img, rotation, area)
    })
    return () => cancelAnimationFrame(id)
  }, [img, rotation, area])
  function select(f?: File) {
    if (!f || busy) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 5 * 1024 * 1024) {
      report(Error('请选择 5 MB 以内的 JPG、PNG 或 WebP 图片'))
      return
    }
    pick(f)
  }
  const save = () =>
    run(async () => {
      if (!img || !area) throw Error('请先选择图片并完成裁剪')
      const c = document.createElement('canvas')
      c.width = c.height = 360
      draw(c, img, rotation, area)
      const blob = await new Promise<Blob>((resolve, reject) =>
        c.toBlob((v) => (v ? resolve(v) : reject(Error('图片导出失败'))), 'image/jpeg', 0.92),
      )
      const result = await upload(
        api + 'tools/oss/upload',
        new File([blob], 'avatar.jpg', { type: blob.type }),
      )
      if (!result?.fileStoragePath) throw Error('没有收到头像地址，请重试')
      await call(account + 'updateAvatar', 'post', { imgUrl: result.fileStoragePath })
      await done()
    })
  function turn(n: number) {
    rotate((rotation + n + 360) % 360)
    move({ x: 0, y: 0 })
    setArea(undefined)
  }
  return (
    <Panel
      title="裁剪头像"
      size="large"
      close={close}
      dirty={!!file || !!rotation || zoom !== 1 || !!crop.x || !!crop.y}
      busy={busy}
      save={img && area ? save : undefined}
    >
      <div
        className="avatar-studio"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          select(e.dataTransfer.files[0])
        }}
      >
        <div className="crop-frame">
          {img ? (
            <Suspense fallback="图片加载中">
              <Cropper
                image={img.src}
                mediaProps={{ crossOrigin: 'anonymous' }}
                aspect={1}
                crop={crop}
                rotation={rotation}
                zoom={zoom}
                onCropChange={move}
                onZoomChange={scale}
                onCropAreaChange={(_, a) => setArea(a)}
              />
            </Suspense>
          ) : (
            <label htmlFor="portrait-file">
              <ImagePlus size={28} />
              {error || '点击或拖入图片'}
            </label>
          )}
        </div>
        <div className="previews">
          <strong>实时预览</strong>
          <canvas aria-label="圆形预览" width={192} height={192} ref={circle} />
          <canvas aria-label="方形预览" width={128} height={128} ref={square} />
        </div>
        <div className="crop-actions">
          <label className="file-pick">
            <input
              type="file"
              id="portrait-file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                select(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            {img ? '重新选择' : '选择图片'}
          </label>
          <button disabled={!img} title="缩小" onClick={() => scale(Math.max(1, zoom - 0.1))}>
            <Minus size={16} />
          </button>
          <input
            type="range"
            aria-label="缩放"
            disabled={!img}
            min="1"
            max="3"
            step=".01"
            value={zoom}
            onChange={(e) => scale(+e.target.value)}
          />
          <button disabled={!img} title="放大" onClick={() => scale(Math.min(3, zoom + 0.1))}>
            <Plus size={16} />
          </button>
          <button title="左转" disabled={!img} onClick={() => turn(-90)}>
            <RotateCcw size={16} />
          </button>
          <button title="右转" disabled={!img} onClick={() => turn(90)}>
            <RotateCw size={16} />
          </button>
          <button onClick={reset}>重置</button>
        </div>
      </div>
      <small className="muted">支持 JPG、PNG、WebP，最大 5 MB，保存为 360 × 360 像素</small>
    </Panel>
  )
}

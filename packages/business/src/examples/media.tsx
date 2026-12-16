import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, Upload, ImagePlus, Trash2, FileText, PlayCircle } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { notify } from '@opsli/core'
import { useUI, Segments } from '../ui'
import { useActive } from '../view'
import before from './comparison-before.svg'
import after from './comparison-after.svg'
import { DownloadButton, CopyButton } from './tools'

function useFile(file?: File) {
  const [url, set] = useState('')
  useEffect(() => {
    if (!file) {
      set('')
      return
    }
    const src = URL.createObjectURL(file)
    set(src)
    return () => URL.revokeObjectURL(src)
  }, [file])
  return url
}
function FileRow({ file, remove }: { file: File; remove: () => void }) {
  const url = useFile(file),
    { Button } = useUI()
  return (
    <div className="lab-file">
      {file.type.startsWith('image/') ? <img src={url} alt="" /> : <FileText />}
      <div>
        <strong>{file.name}</strong>
        <p className="muted">{(file.size / 1024).toFixed(1)} KB</p>
      </div>
      <a href={url} download={file.name}>
        下载
      </a>
      <Button danger onClick={remove}>
        <Trash2 size={14} />
        移除
      </Button>
    </div>
  )
}
export function UploadFiles() {
  const [files, set] = useState<File[]>([]),
    [over, toggle] = useState(false)
  function add(incoming: FileList | null) {
    const next = [...files],
      failed: string[] = []
    for (const file of Array.from(incoming || [])) {
      if (file.size > 10 * 1024 ** 2 || !file.size) failed.push('文件为空或大于 10 MB')
      else if (next.some((f) => f.name === file.name && f.size === file.size)) failed.push('已跳过重复文件')
      else if (next.length >= 8) failed.push('最多选择 8 个文件')
      else next.push(file)
    }
    set(next)
    if (failed.length) notify([...new Set(failed)].join('，'), true)
  }
  return (
    <>
      <label
        className={'lab-drop' + (over ? ' over' : '')}
        onDragOver={(e) => {
          e.preventDefault()
          toggle(true)
        }}
        onDragLeave={() => toggle(false)}
        onDrop={(e) => {
          e.preventDefault()
          toggle(false)
          add(e.dataTransfer.files)
        }}
      >
        <Upload size={32} />
        <b>点击选择，或拖动文件到此处</b>
        <span>最多 8 个文件，单个不超过 10 MB，仅在浏览器内预览</span>
        <input
          aria-label="选择文件"
          type="file"
          multiple
          onChange={(e) => {
            add(e.target.files)
            e.target.value = ''
          }}
        />
      </label>
      <div className="lab-bar">
        <h2>文件列表 · {files.length} / 8</h2>
        <button disabled={!files.length} className="lab-right query-more" onClick={() => set([])}>
          清空列表
        </button>
      </div>
      {files.map((f) => (
        <FileRow key={f.name + ':' + f.size} file={f} remove={() => set(files.filter((x) => x !== f))} />
      ))}
    </>
  )
}

export function Pictures({ compare }: { compare: boolean }) {
  const { Button } = useUI(),
    [files, set] = useState<(File | undefined)[]>([]),
    [pos, move] = useState(50),
    [zoom, scale] = useState(2),
    [origin, focus] = useState('50% 50%'),
    [over, enter] = useState(false)
  const a = useFile(files[0]) || before,
    b = useFile(files[1]) || after
  function pick(i: number) {
    return (
      <label className="lab-picker">
        <ImagePlus size={16} />
        {compare ? (i ? '替换右图' : '替换左图') : '选择图片'}
        <input
          aria-label={i ? '右图' : '左图'}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            if (!file.type.startsWith('image/') || file.size > 10 * 1024 ** 2)
              return notify('请选择 10 MB 以内的图片', true)
            const img = new Image(),
              url = URL.createObjectURL(file)
            img.src = url
            img
              .decode()
              .then(() =>
                set((prev) => {
                  const next = [...prev]
                  next[i] = file
                  return next
                }),
              )
              .catch(() => notify('图片无法读取', true))
              .finally(() => URL.revokeObjectURL(url))
          }}
        />
      </label>
    )
  }
  return (
    <div className="lab-media">
      <div className="lab-bar">
        {pick(0)}
        {compare && pick(1)}
        <Button
          onClick={() => {
            move(50)
            scale(2)
            focus('50% 50%')
          }}
        >
          居中
        </Button>
      </div>
      <div
        className="lab-photo"
        onPointerEnter={() => enter(true)}
        onPointerLeave={() => enter(false)}
        onPointerMove={(e) => {
          if (compare) return
          const r = e.currentTarget.getBoundingClientRect()
          focus(((e.clientX - r.x) / r.width) * 100 + '% ' + ((e.clientY - r.y) / r.height) * 100 + '%')
        }}
      >
        <img
          src={a}
          alt={compare ? '左侧原图' : '局部放大预览'}
          style={{ transform: !compare && over ? 'scale(' + zoom + ')' : 'none', transformOrigin: origin }}
        />
        {compare && (
          <>
            <img src={b} alt="右侧对照图" style={{ clipPath: 'inset(0 0 0 ' + pos + '%)' }} />
            <div className="lab-divider" style={{ left: pos + '%' }}>
              <ArrowLeftRight size={34} />
            </div>
            <input
              aria-label="比对"
              type="range"
              min={0}
              max={100}
              value={pos}
              onChange={(e) => move(+e.target.value)}
            />
          </>
        )}
      </div>
      {compare ? (
        <div className="between">
          <span>原图</span>
          <span className="muted">左右拖动分隔线 · {pos}%</span>
          <span>对照图</span>
        </div>
      ) : (
        <label className="flex">
          放大倍率{' '}
          <input
            type="range"
            min="1"
            max="5"
            step=".25"
            value={zoom}
            onChange={(e) => {
              scale(+e.target.value)
              enter(true)
            }}
            onBlur={() => enter(false)}
          />
          {zoom} 倍
        </label>
      )}
    </div>
  )
}
export function Video() {
  const { Button } = useUI(),
    [file, set] = useState<File>(),
    src = useFile(file),
    [speed, change] = useState(1),
    v = useRef<HTMLVideoElement>(null),
    active = useActive()
  useEffect(() => {
    if (!active) v.current?.pause()
  }, [active])
  return (
    <div className="lab-media">
      <div className="lab-bar">
        <label className="lab-picker">
          <PlayCircle size={16} />
          选择视频
          <input
            aria-label="选择视频"
            type="file"
            accept="video/*"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) set(f)
              e.target.value = ''
            }}
          />
        </label>
        <span className="muted">{file?.name || '选择本地视频后可播放、变速、全屏'}</span>
        {file && <Button onClick={() => set(undefined)}>关闭视频</Button>}
      </div>
      <video
        controls
        playsInline
        ref={v}
        poster={before}
        src={src || undefined}
        onLoadedMetadata={(e) => (e.currentTarget.playbackRate = speed)}
        onError={() => {
          if (src) notify('无法播放该文件，请更换浏览器支持的视频', true)
        }}
      />
      <div className="flex">
        播放速度
        <Segments
          items={['0.5 倍', '正常', '1.5 倍', '2 倍']}
          value={speed * 2 - 1}
          onChange={(i) => {
            change((i + 1) / 2)
            if (v.current) v.current.playbackRate = (i + 1) / 2
          }}
        />
      </div>
    </div>
  )
}
export function QR() {
  const [text, edit] = useState('https://www.opsli.com'),
    [color, paint] = useState('#102e58'),
    [size, resize] = useState(256),
    [level, set] = useState(1),
    [svg, save] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const qr = box.current?.querySelector('svg')
    save(qr ? new XMLSerializer().serializeToString(qr) : '')
  }, [text, size, color, level])
  return (
    <div className="lab-split">
      <section className="lab-stack">
        <label>
          文字或链接
          <textarea maxLength={350} value={text} rows={4} onChange={(e) => edit(e.target.value)} />
        </label>
        <div className="between">
          <label className="flex">
            前景色
            <input type="color" value={color} onChange={(e) => paint(e.target.value)} />
          </label>
          <span>{text.length} / 350</span>
        </div>
        <label>
          尺寸 · {size} px
          <input
            type="range"
            min="128"
            max="512"
            step="16"
            value={size}
            onChange={(e) => resize(+e.target.value)}
          />
        </label>
        <div>
          容错等级
          <Segments items={['低', '中', '较高', '高']} value={level} onChange={set} />
        </div>
        <div className="flex">
          <DownloadButton text={svg} name="opsli.svg" mime="image/svg+xml" />
          <CopyButton text={text} label="复制内容" />
        </div>
      </section>
      <section ref={box} className="lab-qr">
        {text.trim() ? (
          <QRCodeSVG
            value={text}
            role="img"
            aria-label="二维码预览"
            size={size}
            fgColor={color}
            marginSize={4}
            level={(['L', 'M', 'Q', 'H'] as const)[level]}
          />
        ) : (
          <p>输入内容后生成二维码</p>
        )}
      </section>
    </div>
  )
}

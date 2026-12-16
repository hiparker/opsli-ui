import { notify } from '@opsli/core'
import { useUI } from '../ui'
import { Copy, Download } from 'lucide-react'
export function CopyButton({ text, label = '复制' }: { text: string; label?: string }) {
  const { Button } = useUI()
  return (
    <Button
      disabled={!text}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          notify('已复制到剪贴板')
        } catch {
          notify('无法写入剪贴板，请选择内容后手动复制', true)
        }
      }}
    >
      <Copy size={15} />
      {label}
    </Button>
  )
}
export function DownloadButton({
  text,
  name,
  mime = 'text/plain',
}: {
  text: string
  name: string
  mime?: string
}) {
  const { Button } = useUI()
  return (
    <Button
      disabled={!text}
      onClick={() => {
        const url = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' })),
          link = document.createElement('a')
        link.download = name
        link.href = url
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      }}
    >
      <Download size={15} />
      下载 {name.slice(name.lastIndexOf('.') + 1).toUpperCase()}
    </Button>
  )
}

import { useMemo, type ComponentProps } from 'react'
import CodeMirror, { EditorView } from '@uiw/react-codemirror'
import { javascript } from '@codemirror/lang-javascript'

const baseExtensions = [javascript({ jsx: true, typescript: true })]
export default function TemplateEditor({
  lineWrap = false,
  ...props
}: ComponentProps<typeof CodeMirror> & { lineWrap?: boolean }) {
  const extensions = useMemo(
    () => (lineWrap ? [...baseExtensions, EditorView.lineWrapping] : baseExtensions),
    [lineWrap],
  )
  return <CodeMirror {...props} extensions={extensions} />
}

import { useEffect, useRef, useState, lazy, Suspense } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Check,
  ChevronRight,
  Copy,
  FileCode2,
  Folder,
  Maximize2,
  Minimize2,
  Plus,
  SlidersHorizontal,
  Trash2,
  WrapText,
} from 'lucide-react'
import { gen, call, BusinessError } from '@opsli/api'
import { cache, notify, allowed, useSession } from '@opsli/core'
import { list, choices, parseFields, validate, validateAll, type Field, type Row } from '@opsli/shared'
import { useUI, useTask, Fields, focusInvalid, Pick, State } from './ui'
import { compareFiles, type Comparison, type Preview } from './generated-files'
import { pairParameters, relationDefaults, relationTemplates, type SavedRelation } from './design-save'
import { GenerationHistory, RelationFields } from './generation-options'
import { BatchGenerator, StructureInspection, PresetBar } from './generation-tools'
import { InspectionHistory } from './structure-history'
import { SyncTables, exportSql, validPlan, type SyncPreview } from './structure-sync'
import { PlanLibrary } from './generation-plans'
import { ModuleGuide, MenuConfirmation } from './module-guide'
import { GenerationPreview } from './generation-preview'
import type { EditorProps } from './crud'
import { TableWizard, defaultColumns } from './table-wizard'
const ModelManager = lazy(() => import('./model-manager'))
const DesignAssistant = lazy(() => import('./design-assistant'))
const TemplateEditor = lazy(() => import('./template-editor'))

function compactDir(rawPath: string): string {
  const clean = rawPath.replace(/^\/+|\/+$/g, '')
  if (!clean) return '未分类'
  const parts = clean.split('/').filter(Boolean)
  if (parts.length <= 2) return clean
  return '…/' + parts.slice(-2).join('/')
}

function SyncTable({ row, close, done }: EditorProps) {
  const { Panel, Button } = useUI()
  const { busy, run } = useTask()
  const { data, error, refetch, isFetching } = useQuery({
    queryKey: ['syncPreview', row.id],
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const plan = await call<SyncPreview>(gen + 'table/syncPreview', 'params', { id: row.id })
      if (!validPlan(plan, row.tableName)) throw Error('无法核对表结构，请刷新列表并确认后端已升级')
      return plan
    },
  })
  if (!data || error || isFetching)
    return (
      <Panel title="同步预览" close={close}>
        <State loading={isFetching} error={error} retry={() => refetch()} />
      </Panel>
    )
  const save = () =>
    run(async () => {
      try {
        await call(gen + 'table/sync', 'params', { id: row.id, fingerprint: data.fingerprint })
        done()
      } catch (error) {
        if (error instanceof BusinessError && [50103, 50104].includes(error.code)) await refetch()
        throw error
      }
    })
  const summary = {
    create: '将新建表',
    add: '仅追加可空字段，保留已有数据',
    unchanged: '表结构一致，无需修改数据库',
  }
  return (
    <Panel
      title={'同步预览 · ' + data.tableName}
      close={close}
      busy={busy}
      action={data.operation === 'unchanged' ? '确认同步状态' : '确认同步'}
      save={save}
    >
      <p>{summary[data.operation]}</p>
      {data.operation !== 'unchanged' && (
        <Button
          disabled={busy}
          onClick={() =>
            run(async () => {
              try {
                await exportSql([{ id: row.id, tableName: data.tableName, fingerprint: data.fingerprint }])
              } catch (e) {
                if (e instanceof BusinessError && [50103, 50104].includes(e.code)) await refetch()
                throw e
              }
            })
          }
        >
          导出 SQL
        </Button>
      )}
      {data.columns.length > 0 && (
        <ol className="sync-columns">
          {data.columns.map((column) => (
            <li key={column}>
              <code>{column}</code>
            </li>
          ))}
        </ol>
      )}
      <p>已有字段、注释和索引保持不变。删除、改名或修改约束需另行迁移</p>
    </Panel>
  )
}

export default function Generator(p: EditorProps) {
  const [pair, setPair] = useState<SavedRelation>()
  const canPreview = useSession(s => allowed(s.user,'dev_generator_create'))
  const [restored, restore] = useState<Row>()
  const [moduleRow, openModule] = useState<Row | undefined>(p.name === '模块接入' ? p.row : undefined)
  const [task, start] = useState('')
  const [completed, mark] = useState('')
  if (moduleRow) {
    if (!task) return <ModuleGuide row={moduleRow} completed={completed} start={start} close={p.close} />
    const child = { ...p, row: moduleRow, name: task, close: () => start(''), done: () => {
      mark(task)
      start('')
      if (task === '同步') void cache.invalidateQueries({queryKey:['list',p.resource.path]})
    }}
    if (task === '同步') return <SyncTable {...child} />
    if (task === '生成菜单') return <MenuConfirmation {...child} />
    return <GeneratorEditor {...child} guided />
  }
  if (p.name === '生成菜单') return <MenuConfirmation {...p} />
  if (p.name === '模型管理') return <ModelManager close={p.close} />
  if (p.name === 'AI 业务设计') {
    if (pair) return <PairPreview {...p} pair={pair} />
    if (!restored) return (
      <DesignAssistant
        close={p.close}
        apply={restore}
        saved={(result) => {
          void cache.invalidateQueries({ queryKey: ['list', p.resource.path] })
          if (canPreview) setPair(result)
          else {
            notify('主子表及关联已保存，预览需要生成代码权限')
            p.close()
          }
        }}
      />
    )
    return <GeneratorEditor {...p} name="新增" restored={restored} saved={(row) => {
      void cache.invalidateQueries({queryKey:['list',p.resource.path]})
      mark('新增')
      openModule(row)
    }} />
  }
  if (p.name === '生成方案') {
    if (!restored) return <PlanLibrary close={p.close} load={restore} />
    const { tableType, tables } = restored.config
    return (
      <BatchGenerator
        {...p}
        row={{ plan: restored, tables: tables.map((t: Row) => ({ ...t, tableType })) }}
      />
    )
  }
  if (p.name === '检测历史') return <InspectionHistory {...p} />
  if (p.name === '批量同步') return <SyncTables {...p} />
  if (p.name === '结构检测' || p.name === '批量检测') return <StructureInspection {...p} />
  if (p.name === '批量生成') return <BatchGenerator {...p} />
  if (p.name === '生成历史') {
    if (!restored) return <GenerationHistory row={p.row} close={p.close} restore={restore} />
    return <GeneratorEditor {...p} name="生成代码" restored={restored} />
  }
  return p.name === '同步' ? <SyncTable {...p} /> : <GeneratorEditor {...p} />
}

async function requestPreview(params: Row) {
  const result = await call<Preview>(gen + 'logs/preview', 'params', params)
  if (!result?.fingerprint || !result.stamp || !Array.isArray(result.files) || !result.files.length)
    throw Error('未获取到生成文件，请确认后端已升级')
  return result
}

// 保存已提交。预览失败只回到生成配置，不能再次提交草稿。
function PairPreview({ pair, ...props }: EditorProps & { pair: SavedRelation }) {
  const { Panel, edition } = useUI()
  const values = pairParameters(pair, edition)
  const review = useQuery({
    queryKey: ['saved-pair-preview', pair.main.id, edition],
    queryFn: () => requestPreview(values),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  if (review.isPending) return (
    <Panel title="生成代码" close={props.close}>
      <p role="status">主子表及关联已保存，正在预览代码…</p>
    </Panel>
  )
  return (
    <Editor
      {...props}
      name="生成代码"
      row={pair.main}
      initial={{
        values,
        templates: relationTemplates,
        preview: review.data,
        savedChild: pair.detail,
        previewError: review.error?.message,
      }}
      error={null}
      retry={() => void review.refetch()}
    />
  )
}

function GeneratorEditor(p: EditorProps & { restored?: Row; saved?: (row: Row) => void; guided?: boolean }) {
  const { edition } = useUI()
  const { row, name, resource: r } = p
  const q = useQuery({
    queryKey: ['editor', name, r.path, row.id, p.guided],
    gcTime: 0,
    queryFn: async () => {
      if (name === '导入表') return { tables: list(await call(gen + 'table/getTables')) }
      if (name === '生成代码') {
        const [values, templates, link] = await Promise.all([
          call<Row>(gen + 'logs/getByTableId', 'get', { tableId: row.id }),
          call(gen + 'template/findPage', 'get', { tableType_EQ: row.tableType, pageSize: 200, pageNo: 1 }),
          p.restored ? null : call<Row | null>(gen + 'design/relation/get', 'get', { tableId: row.id }),
        ])
        return {
          values: {
            packageName: 'org.opsli.modulars',
            codeTitle: row.comments,
            codeTitleBrief: row.comments,
            ...(p.guided && row.tableName === 'biz_customer' ? { moduleName:'crm',subModuleName:'customer' } : {}),
            ...values,
            ...(p.guided && !values?.templateId ? {templateId:list(templates).find(t=>t.tempName===(edition==='arco'?'ReactArcoDesign':'ReactAntDesign'))?.id} : {}),
            ...(link?.childTableId && link.foreignKey ? {
              ...(!values?.id ? relationDefaults({ tableName: row.tableName, comments: row.comments || row.tableName }, edition) : {}),
              childTableId: link.childTableId,
              foreignKey: link.foreignKey,
            } : {}),
            ...p.restored,
            tableId: row.id,
            tableType: row.tableType,
          },
          templates: list(templates),
        }
      }
      if (name === '复制') return { values: { id: row.id, tempName: row.tempName + '副本' } }
      if (r.path === 'generator/table') {
        const [values, types, safeTypes] = await Promise.all([
          row.id
            ? call(gen + 'table/get', 'get', { id: row.id })
            : { ...r.defaults, columnList: defaultColumns },
          call<string[]>(gen + 'table/getFieldTypes'),
          call<Record<string, string[]>>(gen + 'table/getJavaFieldTypesBySafety'),
        ])
        return { values, types, safeTypes }
      }
      return {
        values: {
          ...r.defaults,
          ...row,
          detailList: row.id
            ? list(await call(gen + 'template/detail/findListByParentId', 'get', { parentId: row.id }))
            : [],
        },
      }
    },
  })
  if (r.path === 'generator/table' && ['编辑', '新增'].includes(name))
    return <TableWizard {...p} seed={p.restored} initial={q.data} error={q.error} retry={() => q.refetch()} />
  return <Editor {...p} initial={q.data} error={q.error} retry={() => q.refetch()} />
}

const fileFields = parseFields('type!:类型 fileName!:文件名 path!:路径前缀 ignoreFileName:自动文件名:bool').map((f) =>
  f.key === 'type'
    ? {
        ...f,
        choices: [
          { label: '后端', value: '0' },
          { label: '前端', value: '1' },
        ],
      }
    : f,
)

function Editor({
  name,
  row,
  resource: r,
  close,
  done,
  initial,
  error,
  retry,
}: EditorProps & { initial?: Row; error: Error | null; retry: () => void }) {
  const [term, search] = useState(''),
    [full, fullscreen] = useState(false),
    [review, preview] = useState<Preview | undefined>(initial?.preview),
    [relation, configure] = useState(false),
    [selected, select] = useState<number[]>(() => initial?.preview?.files.map((_: unknown, i: number) => i) ?? []),
    [local, setLocal] = useState<Comparison[]>(),
    directory = useRef<File[]>(),
    excluded = useRef(new Set<string>()),
    [showProps, toggleProps] = useState(true),
    [wrap, setWrap] = useState(false),
    [copied, setCopied] = useState(false),
    [foldedDirs, setFoldedDirs] = useState<Record<string, boolean>>({})
  const { Panel, confirm, Steps } = useUI(),
    { run, busy } = useTask()
  const [pos, choose] = useState(0),
    [draft, set] = useState<Row>(),
    [errors, mark] = useState<Record<string, string>>({}),
    fieldsBox = useRef<HTMLDivElement>(null),
    saveRef = useRef<() => void>(() => {}),
    copyTimer = useRef<number>()
  const data: Row = draft ?? initial?.values ?? {}
  const linked = useQuery({
    queryKey: ['relation-fields', data.childTableId],
    enabled: name === '生成代码' && !!data.childTableId && !relation,
    queryFn: () => call<Row>(gen + 'table/get', 'get', { id: data.childTableId }),
    staleTime: 30000,
  })
  const childName = linked.data?.tableName ||
    (initial?.savedChild?.id === data.childTableId && initial?.savedChild?.tableName) || data.childTableId
  const edit = ['编辑', '新增'].includes(name)
  const key = 'detailList',
    items = list(data[key]),
    item = items[pos]
  useEffect(() => {
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current)
    }
  }, [])
  useEffect(() => {
    if (!edit || !initial) return
    const onSaveKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (!busy) saveRef.current()
      }
    }
    window.addEventListener('keydown', onSaveKey)
    return () => window.removeEventListener('keydown', onSaveKey)
  }, [edit, initial, busy])
  useEffect(() => {
    if (!full) return
    const exit = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault()
        fullscreen(false)
      }
    }
    document.addEventListener('keydown', exit)
    return () => document.removeEventListener('keydown', exit)
  }, [full])
  const drawer = edit ? 'wide' : undefined
  const title = edit ? name + r.title : name
  const size = name === '生成代码' ? 'large' : 'normal'
  if (!initial)
    return (
      <Panel drawer={drawer} title={title} size={size} close={close}>
        <State loading={!error} error={error} retry={retry} />
      </Panel>
    )

  type DirGroup = { key: string; isBackend: boolean; rawPath: string; shortDir: string; indexes: number[] }
  const directories = new Map<string, DirGroup>()
  if (edit)
    items.forEach((file, i) => {
      const isBackend = String(file.type) === '0'
      const rawPath = String(file.path || '未分类')
      const dirKey = (isBackend ? '0:' : '1:') + rawPath
      if (!((isBackend ? '后端/' : '前端/') + rawPath + '/' + file.fileName).toLowerCase().includes(term.toLowerCase()))
        return
      const existing = directories.get(dirKey)
      if (existing) existing.indexes.push(i)
      else
        directories.set(dirKey, {
          key: dirKey,
          isBackend,
          rawPath,
          shortDir: compactDir(rawPath),
          indexes: [i],
        })
    })
  const write = (values: Row[], n = pos) => {
    set({ ...data, [key]: values })
    choose(Math.max(0, Math.min(values.length - 1, n)))
  }
  const update = (v: Row) => {
    write(items.map((x, i) => (i === pos ? v : x)))
  }
  const fields: Field[] = edit
    ? r.fields.map((f) => (f.key === 'remark' ? { ...f, kind: 'text' } : f))
    : name === '复制'
      ? parseFields('tempName!:新模板名称').map((f) => ({ ...f, rule: 'name' }))
      : name === '生成代码'
        ? [
            ...parseFields(
              'codeTitle!:代码标题 codeTitleBrief!:标题简介 packageName!:包路径 moduleName!:模块名 subModuleName:子模块名 authorName!:作者',
            ).map((f) => {
              const ruleMap: Record<string, Field['rule']> = {
                codeTitle: 'name',
                codeTitleBrief: 'name',
                authorName: 'name',
                packageName: 'package',
                moduleName: 'letter',
                subModuleName: 'letter',
              }
              return { ...f, rule: ruleMap[f.key] }
            }),
            {
              key: 'templateId',
              label: '代码模板',
              choices: choices(initial.templates, 'tempName'),
              required: true,
            },
          ]
        : []
  const matchDirectory = async (result: Preview, files?: File[]) => {
    const matches = files && (await compareFiles(result.files, files))
    directory.current = files
    setLocal(matches)
    select(
      result.files.flatMap(({ path }, i) =>
        !excluded.current.has(path) && (!matches || matches[i].status === '新增') ? [i] : [],
      ),
    )
    return matches
  }
  const save = () => {
    if (relation) {
      if (
        !data.childTableId ||
        !data.foreignKey ||
        !linked.data?.columnList?.some((c: Row) => c.fieldName === data.foreignKey)
      ) {
        notify('请选择子表及其关联字段')
        return
      }
      configure(false)
      return
    }
    const error = validate(fields, data)
    if (error) {
      mark(validateAll(fields, data))
      focusInvalid(fieldsBox.current)
      return
    }
    void run(async () => {
      if (name === '导入表') {
        if (!data.tableNames) throw Error('请选择表')
        await call(gen + 'table/importTables', 'params', { tableNames: data.tableNames })
      } else if (name === '生成代码') {
        const params = Object.fromEntries(
          [
            'id',
            'version',
            'tableId',
            'tableType',
            'childTableId',
            'foreignKey',
            ...fields.map((f) => f.key),
          ].map((k) => [k, data[k]]),
        )
        if (!review) {
          const result = await requestPreview(params)
          await matchDirectory(result, directory.current)
          set(data)
          preview(result)
          return
        }
        if (!selected.length) throw Error('请至少选择一个文件')
        await call(gen + 'logs/create', 'file', {
          ...params,
          stamp: review.stamp,
          fingerprint: review.fingerprint,
          selected: selected.join(','),
        })
      } else if (!edit) await call(gen + 'template/copy', 'post', data)
      else {
        if (!items.length) throw Error('请添加模板文件')
        if (
          items.some(
            (x) =>
              !x.fileName || !x.fileContent || !x.path || x.path.includes('..') || /[\\/]/.test(x.fileName),
          )
        )
          throw Error('请检查模板文件名、目录和内容')
        const seen = new Set<string>()
        for (const x of items) {
          const key = `${x.type}:${String(x.path).trim()}/${String(x.fileName).trim()}`
          if (seen.has(key)) throw Error('同一目录下模板文件名重复：' + x.fileName)
          seen.add(key)
        }
        await call(gen + 'template/' + (data.id ? 'update' : 'insert') + 'AndDetail', 'post', data)
      }
      done()
    })
  }
  saveRef.current = save
  return (
    <Panel
      title={title}
      drawer={drawer}
      back={
        review
          ? () => {
              excluded.current = new Set(
                review.files.filter((_, i) => !selected.includes(i)).map((f) => f.path),
              )
              preview(undefined)
            }
          : undefined
      }
      wide={!!review}
      dirty={(edit || name === '生成代码') && data !== initial.values}
      size={size}
      close={close}
      busy={busy}
      action={relation ? '确认关联' : edit ? '保存' : name === '生成代码' && !review ? '下一步' : name}
      save={save}
    >
      {name === '生成代码' && (
        <div className="wizard-steps">
          <Steps current={review ? 1 : 0} items={['配置生成参数', '预览与下载']} />
        </div>
      )}
      {initial.savedChild && (
        <p role="status" className="gen-note">
          主子表及关联已保存，未创建业务表
          {initial.previewError && !review && !draft && '。预览失败，请核对参数后重试。' + initial.previewError}
        </p>
      )}
      {relation ? (
        <>
          <RelationFields row={row} value={data} set={set} />
          <div className="gen-row">
            <button
              type="button"
              className="query-more"
              onClick={() => {
                set({ ...data, childTableId: undefined, foreignKey: undefined })
                configure(false)
              }}
            >
              改为单表
            </button>
          </div>
        </>
      ) : review ? (
        <GenerationPreview
          preview={review}
          selected={selected}
          select={select}
          busy={busy}
          local={local}
          compare={(input, show) =>
            run(async () => {
              const result = await matchDirectory(review, input)
              if (result) show(result)
            })
          }
        >
          <dl className="generate-review">
            <div>
              <dt>数据表</dt>
              <dd>{row.tableName}</dd>
            </div>
            <div>
              <dt>代码模板</dt>
              <dd>
                {initial.templates.find((t: Row) => String(t.id) === String(data.templateId))?.tempName ??
                  data.templateId}
              </dd>
            </div>
            {data.childTableId && (
              <div>
                <dt>关联明细</dt>
                <dd>
                  {row.tableName}.id → {childName}.{data.foreignKey}
                </dd>
              </div>
            )}
            {fields
              .filter((f) => f.key !== 'templateId')
              .map((f) => (
                <div key={f.key}>
                  <dt>{f.label}</dt>
                  <dd>{data[f.key] || '—'}</dd>
                </div>
              ))}
          </dl>
        </GenerationPreview>
      ) : edit ? (
        <div className="tpl-meta-bar" ref={fieldsBox}>
          <Fields
            fields={fields}
            errors={errors}
            row={data}
            set={(next) => {
              mark(Object.fromEntries(Object.entries(errors).filter(([k]) => data[k] === next[k])))
              set(next)
            }}
          />
        </div>
      ) : (
        <div ref={fieldsBox}>
          {name === '生成代码' && (
            <PresetBar
              value={data}
              templates={initial.templates}
              apply={(next) => {
                mark({})
                set(next)
              }}
            />
          )}
          <Fields
            fields={fields}
            errors={errors}
            row={data}
            set={(next) => {
              mark(Object.fromEntries(Object.entries(errors).filter(([k]) => data[k] === next[k])))
              set(next)
            }}
          />
          {name === '生成代码' && (
            <div className="gen-row">
              <button className="query-more" type="button" disabled={busy} onClick={() => configure(true)}>
                {data.childTableId ? '修改关联' : '配置主子表'}
              </button>
              <span className="gen-note">
                {data.childTableId
                  ? row.tableName + '.id → ' + childName + '.' + data.foreignKey
                  : '单表生成，可按需关联明细'}
              </span>
            </div>
          )}
        </div>
      )}
      {name === '导入表' && (
        <Pick
          multi
          label="选择数据库表"
          items={initial.tables.map((v: Row) => ({
            value: v.tableName,
            label: v.tableName + ' ' + (v.tableComments || ''),
          }))}
          value={data.tableNames}
          onChange={(tableNames) => set({ tableNames })}
        />
      )}
      {edit && (
        <div className={'tpl-ide editor-layout' + (full ? ' full-editor' : '')}>
          <aside className="tpl-sidebar">
            <div className="tpl-side-head">
              <input
                className="native"
                type="search"
                placeholder="搜索文件或目录"
                value={term}
                onChange={(e) => search(e.target.value)}
              />
              <button
                type="button"
                className="tpl-add-btn"
                title="新增文件"
                aria-label="新增文件"
                onClick={() =>
                  write(
                    [
                      ...items,
                      {
                        type: '1',
                        ignoreFileName: '0',
                        path: 'src/views',
                        fileName: 'index.tsx',
                        fileContent: '',
                      },
                    ],
                    items.length,
                  )
                }
              >
                <Plus size={15} />
              </button>
            </div>
            <div className="tpl-tree">
              {[...directories.values()].map((group) => {
                const isOpen = !!term || (foldedDirs[group.key] ?? group.indexes.includes(pos))
                return (
                  <div className="tpl-dir" key={group.key}>
                    <button
                      type="button"
                      className="tpl-dir-btn"
                      aria-expanded={isOpen}
                      title={(group.isBackend ? '后端 / ' : '前端 / ') + group.rawPath}
                      onClick={() => setFoldedDirs((prev) => ({ ...prev, [group.key]: !isOpen }))}
                    >
                      <ChevronRight size={13} className="tpl-chevron" />
                      <Folder size={13} className="tpl-folder" />
                      <span className={group.isBackend ? 'tpl-side-tag back' : 'tpl-side-tag front'}>
                        {group.isBackend ? '后端' : '前端'}
                      </span>
                      <span className="tpl-dir-path">{group.shortDir}</span>
                    </button>
                    {isOpen && (
                      <div className="tpl-dir-files">
                        {group.indexes.map((i) => (
                          <button
                            type="button"
                            key={i}
                            className={pos === i ? 'tpl-file-btn selected' : 'tpl-file-btn'}
                            title={items[i].fileName || '新文件'}
                            onClick={() => choose(i)}
                          >
                            <FileCode2 size={13} />
                            <span>{items[i].fileName || '新文件'}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
              {!directories.size && <p className="tpl-empty-tree">{term ? '无匹配模板文件' : '暂无模板文件'}</p>}
            </div>
          </aside>
          <div className="tpl-main">
            {item ? (
              <div className="code-pane">
                <div className="tpl-toolbar">
                  <div className="tpl-path-bar" title={item.path + '/' + item.fileName}>
                    <FileCode2 size={14} />
                    <code>
                      {item.path}/{item.fileName}
                    </code>
                  </div>
                  <div className="tpl-toolbar-actions">
                    <button
                      type="button"
                      className="tpl-tool-btn"
                      title="复制当前模板内容"
                      onClick={() =>
                        run(async () => {
                          await navigator.clipboard.writeText(String(item.fileContent || ''))
                          setCopied(true)
                          if (copyTimer.current) clearTimeout(copyTimer.current)
                          copyTimer.current = window.setTimeout(() => setCopied(false), 1500)
                          notify('已复制模板代码')
                        })
                      }
                    >
                      {copied ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copied ? '已复制' : '复制'}</span>
                    </button>
                    <button
                      type="button"
                      className="tpl-tool-btn"
                      aria-pressed={wrap}
                      onClick={() => setWrap((v) => !v)}
                    >
                      <WrapText size={13} />
                      <span>自动换行</span>
                    </button>
                    <button
                      type="button"
                      className="tpl-tool-btn"
                      aria-pressed={showProps}
                      onClick={() => toggleProps(!showProps)}
                    >
                      <SlidersHorizontal size={13} />
                      <span>{showProps ? '收起属性' : '文件属性'}</span>
                    </button>
                    <button type="button" className="tpl-tool-btn" onClick={() => fullscreen(!full)}>
                      {full ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                      <span>{full ? '退出全屏' : '全屏编辑'}</span>
                    </button>
                    <button
                      type="button"
                      className="tpl-tool-btn danger"
                      title="移除当前文件"
                      onClick={async () => {
                        if (await confirm('确认移除此项？')) write(items.filter((_, i) => i !== pos))
                      }}
                    >
                      <Trash2 size={13} />
                      <span>移除</span>
                    </button>
                  </div>
                </div>
                {showProps && (
                  <div className="tpl-file-props">
                    <Fields fields={fileFields} row={item} set={update} />
                  </div>
                )}
                <Suspense fallback={<State loading />}>
                  <TemplateEditor
                    key={pos}
                    lineWrap={wrap}
                    height={full ? 'calc(100dvh - ' + (showProps ? 124 : 54) + 'px)' : 'clamp(420px, 56vh, 720px)'}
                    value={item.fileContent}
                    theme="dark"
                    onChange={(fileContent) => update({ ...item, fileContent })}
                  />
                </Suspense>
              </div>
            ) : (
              <div className="empty">请从左侧选择或新增模板文件</div>
            )}
          </div>
        </div>
      )}
    </Panel>
  )
}

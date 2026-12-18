import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { call, gen } from '@opsli/api'
import { notify } from '@opsli/core'
import { State, useTask, useUI } from './ui'
import { StructureInspection } from './generation-tools'
import type { Plan } from './generation-batch'

export function PlanLibrary({ close, load }: { close: () => void; load: (plan: Plan) => void }) {
  const { Panel, Button, confirm } = useUI()
  const { busy, run } = useTask()
  const [inspecting, inspect] = useState<{ plan: Plan; trigger: Element | null }>()
  const [query, search] = useState('')
  const [page, turn] = useState(0)
  const plans = useQuery({
    queryKey: ['generation-plans'],
    gcTime: 0,
    queryFn: () => call<Plan[]>(gen + 'plans/list'),
  })
  const key = query.trim().toLowerCase()
  const items = (plans.data ?? []).filter(({ name, config }) =>
    [name, config.moduleName, ...config.tables.map((t) => t.tableName)].some((v) =>
      v.toLowerCase().includes(key),
    ),
  )
  const current = Math.max(0, Math.min(page, Math.ceil(items.length / 5) - 1))
  const remove = (plan: Plan) =>
    run(async () => {
      if (!(await confirm('删除生成方案「' + plan.name + '」？已生成的代码和历史将保留'))) return
      await call(gen + 'plans/delete', 'params', { id: plan.id, version: plan.version })
      await plans.refetch()
      notify('已删除生成方案')
    })
  return (
    <Panel drawer="standard" title="生成方案" close={close} busy={busy}>
      <p className="gen-note">仅自己可见。在批量生成的「逐表配置」中保存方案，载入后可编辑、更新或另存为</p>
      <div className="gen-row">
        <input
          type="search"
          className="native"
          aria-label="搜索生成方案"
          placeholder="搜索方案、模块或表名"
          value={query}
          onChange={(e) => {
            search(e.target.value)
            turn(0)
          }}
        />
        <Button busy={plans.isFetching} disabled={busy} onClick={() => void plans.refetch()}>
          刷新列表
        </Button>
      </div>
      {plans.isPending || plans.error ? (
        <State loading={plans.isPending} error={plans.error} retry={() => void plans.refetch()} />
      ) : !items.length ? (
        <p className="gen-note">{key ? '未找到匹配的方案' : '还没有保存的生成方案'}</p>
      ) : (
        items.slice(current * 5, current * 5 + 5).map((plan) => (
          <section className="gen-plan-item" key={plan.id}>
            <div className="flex">
              <strong>{plan.name}</strong>
              <span>{plan.config.tables.length} 张表</span>
              <Button
                link
                disabled={busy}
                onClick={() => inspect({ plan, trigger: document.activeElement })}
              >
                结构检测
              </Button>
              <Button link disabled={busy} onClick={() => load(plan)}>
                载入方案
              </Button>
              <Button danger link disabled={busy} onClick={() => remove(plan)}>
                删除方案
              </Button>
            </div>
            <div className="gen-note">
              {plan.config.packageName} · {plan.config.moduleName} · {plan.config.authorName}
            </div>
            <div>{plan.config.tables.map((t) => t.tableName).join('、')}</div>
          </section>
        ))
      )}
      {items.length > 5 && (
        <div className="gen-row">
          <Button disabled={!current} onClick={() => turn(current - 1)}>
            上一页
          </Button>
          {current + 1} / {Math.ceil(items.length / 5)}
          <Button disabled={(current + 1) * 5 >= items.length} onClick={() => turn(current + 1)}>
            下一页
          </Button>
        </div>
      )}
      {inspecting && (
        <StructureInspection
          row={{ tables: inspecting.plan.config.tables }}
          planName={inspecting.plan.name}
          close={() => {
            const { trigger } = inspecting
            inspect(undefined)
            // Arco 恢复外层抽屉的焦点锁后会先聚焦搜索框。
            requestAnimationFrame(() => {
              if (trigger instanceof HTMLElement && trigger.isConnected)
                trigger.focus({ preventScroll: true })
            })
          }}
        />
      )}
    </Panel>
  )
}

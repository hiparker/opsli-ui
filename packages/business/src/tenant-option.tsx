import { useUI } from './ui'
import './tenant-option.css'

export function TenantOption({
  enabled,
  locked,
  change,
  detail,
  existing,
}: {
  enabled: boolean
  locked?: boolean
  change: () => void
  detail?: boolean
  existing?: boolean
}) {
  const { Toggle } = useUI()
  return (
    <div className="tenant-option">
      {locked ? (
        <strong>已启用多租户</strong>
      ) : (
        <>
          <Toggle label="启用多租户" checked={enabled} change={change} />
          <strong>启用多租户</strong>
        </>
      )}
      <span>
        {enabled
          ? (detail ? '主表和子表' : '业务表') + '按登录租户隔离，tenant_id 由服务端填写'
          : '普通业务表，数据不按租户区分'}
        {existing && enabled && !locked && '。同步仅追加可空列，旧数据需先核对归属'}
      </span>
    </div>
  )
}

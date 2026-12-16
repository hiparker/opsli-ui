import { useState, useRef } from 'react'
import { CheckCircle, Minus, Plus, Search } from 'lucide-react'
import { Dismiss } from '../panel'
import { useUI, Segments } from '../ui'

const products = [
  ['运动手表', '全天候运动记录，轻量硅胶表带', 369, '可穿戴设备'],
  ['音乐播放器', '便携机身，支持无损音频播放', 229, '影音设备'],
  ['数码相机', '便携定焦镜头，支持高清拍摄', 899, '影音设备'],
] as const
function Product({ id }: { id: number }) {
  return (
    <div className={'product-visual product-' + id}>
      <svg viewBox="0 0 240 168" role="img" aria-label={products[id][0]}>
        <ellipse cx="120" cy="150" rx="65" ry="6" fill="#15254e" opacity=".09" />
        <g transform="rotate(-12 120 80)">
          {id === 0 ? (
            <>
              <rect x="95" y="11" rx="17" width="50" height="137" fill="#344d72" />
              <rect x="76" y="38" width="88" height="84" rx="25" fill="#a4b3c8" />
              <rect x="80" y="42" width="80" height="76" rx="22" fill="#132441" />
              <circle
                cx="120"
                cy="80"
                r="28"
                stroke="#56dec7"
                strokeWidth="6"
                strokeDasharray="138 50"
                fill="none"
              />
              <path d="M120 62V80L135 85" fill="none" stroke="white" strokeWidth="3" />
            </>
          ) : id === 1 ? (
            <>
              <rect x="82" y="21" width="83" height="122" rx="12" fill="#918dd4" />
              <rect x="78" y="17" width="83" height="122" rx="12" fill="#f7f8ff" />
              <rect x="85" y="23" width="69" height="52" rx="7" fill="#323657" />
              {[8, 14, 20, 32, 24, 14, 23, 32, 16, 7].map((v, i) => (
                <rect key={i} x={91 + i * 6} y={49 - v / 2} width="3" height={v} fill="#b9a2ff" />
              ))}
              <circle cx="119" cy="106" r="22" fill="#cbc9eb" />
              <circle cx="119" cy="106" r="10" fill="white" />
            </>
          ) : (
            <>
              <rect x="70" y="37" width="37" height="19" rx="6" fill="#565352" />
              <rect x="42" y="46" width="156" height="83" rx="14" fill="#38404c" />
              <path d="M42 73V58Q42 46 56 46H184Q198 46 198 58V73Z" fill="#f8f3e9" />
              <rect x="56" y="54" width="21" height="10" rx="3" fill="#666" />
              <circle cx="132" cy="86" r="41" fill="#151d2b" stroke="#cebea2" strokeWidth="6" />
              <circle cx="132" cy="86" r="26" fill="#334959" />
              <circle cx="141" cy="76" r="10" fill="#779290" />
            </>
          )}
        </g>
      </svg>
    </div>
  )
}
export default function Mall({ name }: { name: string }) {
  const dismiss = useRef<null | (() => void)>(null)
  const { Button, Steps, Panel } = useUI(),
    [step, go] = useState(name.includes('pay') ? 2 : name.includes('Detail') ? 1 : 0),
    [id, select] = useState(0),
    [qty, set] = useState(1),
    [q, query] = useState(''),
    [group, filter] = useState(0),
    [variant, choose] = useState(0),
    [method, pay] = useState(0),
    [order, finish] = useState('')
  const [title, note, price] = products[id]
  const list = products
    .map(([label, desc, cost, type], index) => ({ label, desc, cost, type, index }))
    .filter(
      (g) => g.label.includes(q.trim()) && (!group || g.type === ['', '可穿戴设备', '影音设备'][group]),
    )
  const variants = ['标准版', '礼盒版'],
    total = (price + variant * 30) * qty
  function reset() {
    go(0)
    set(1)
    choose(0)
    pay(0)
  }
  return (
    <>
      <div className="lab-bar">
        <label className="lab-search">
          <Search size={16} />
          <input placeholder="搜索商品" value={q} onChange={(e) => query(e.target.value)} />
        </label>
        <Segments value={group} items={['全部', '可穿戴设备', '影音设备']} onChange={filter} />
      </div>
      {!list.length && (
        <div className="empty">
          没有匹配的商品
          <Button
            onClick={() => {
              query('')
              filter(0)
            }}
          >
            清空筛选
          </Button>
        </div>
      )}
      <div className="lab-cards">
        {list.map((g) => (
          <article key={g.label}>
            <Product id={g.index} />
            <h2>{g.label}</h2>
            <p>{g.desc}</p>
            <div className="between">
              <strong>¥{g.cost}</strong>
              <Button
                primary
                onClick={() => {
                  select(g.index)
                  go(1)
                }}
              >
                查看详情
              </Button>
            </div>
          </article>
        ))}
      </div>
      {step > 0 && (
        <Dismiss.Provider value={dismiss}>
          <Panel size="detail" title={['', '商品详情', '确认订单', '支付结果'][step]} close={reset}>
            <div className="lab-shop lab-body">
              <Steps current={step - 1} items={['选择商品', '确认订单', '支付结果']} />
              {step === 3 ? (
                <div className="empty">
                  <CheckCircle size={40} color="#0b9870" />
                  <h2>模拟支付成功</h2>
                  <p>
                    {title} · {variants[variant]} × {qty}　¥{total}
                  </p>
                  <span>演示订单 {order}</span>
                  <Button onClick={() => dismiss.current?.()}>返回列表</Button>
                </div>
              ) : (
                <div className="lab-split">
                  <section>
                    <Product id={id} />
                  </section>
                  <section className="lab-stack">
                    <h2>{title}</h2>
                    <p className="muted">{note}</p>
                    {step === 1 ? (
                      <>
                        <Segments items={['标准版', '礼盒版 +¥30']} value={variant} onChange={choose} />
                        <div className="flex">
                          数量
                          <Button disabled={qty === 1} title="减少" onClick={() => set(qty - 1)}>
                            <Minus size={14} />
                          </Button>
                          <input
                            className="native"
                            aria-label="数量"
                            type="number"
                            min={1}
                            max={99}
                            value={qty}
                            onChange={(e) => set(Math.min(99, Math.max(1, Math.trunc(+e.target.value))))}
                          />
                          <Button title="增加" disabled={qty === 99} onClick={() => set(qty + 1)}>
                            <Plus size={14} />
                          </Button>
                        </div>
                      </>
                    ) : (
                      <>
                        <p>
                          {variants[variant]} · {qty} 件
                        </p>
                        <Segments items={['模拟余额', '模拟扫码']} value={method} onChange={pay} />
                        <p className="muted">
                          {method ? '模拟扫码确认，不会唤起支付应用' : '仅模拟余额扣款，不涉及真实资金'}
                        </p>
                      </>
                    )}
                    <div className="option">
                      合计<strong>¥{total}</strong>
                    </div>
                    <div className="flex">
                      <Button onClick={() => (step === 1 ? dismiss.current?.() : go(1))}>
                        {step === 1 ? '返回列表' : '修改订单'}
                      </Button>
                      <Button
                        primary
                        onClick={() => {
                          if (step === 2) finish('DEMO-' + Date.now())
                          go(step + 1)
                        }}
                      >
                        {step === 1 ? '立即购买' : '模拟支付'}
                      </Button>
                    </div>
                  </section>
                </div>
              )}
            </div>
          </Panel>
        </Dismiss.Provider>
      )}
    </>
  )
}

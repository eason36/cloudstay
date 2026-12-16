import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Coins,
  ExternalLink,
  House,
  LogOut,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import { houses } from '../houses.mjs'
import './office.css'

const sections = {
  today: ['今日总览', House],
  orders: ['预订管理', Calendar],
  calendar: ['房态日历', CalendarDays],
  prices: ['房源价格', Coins],
  messages: ['住客咨询', MessageCircle],
}
const labels = {
  pending: '待确认',
  confirmed: '已确认',
  cancelled: '已取消',
  blocked: '封房',
  free: '可订',
}
const houseName = (id) => houses.find((h) => h.id === id)?.zh || id
const money = (n) => 'NZD ' + n.toLocaleString('en-NZ')
const timeZone = 'Pacific/Auckland'
const localDay = () => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())
const stamp = (s) =>
  new Date(s).toLocaleString('zh-CN', { timeZone, dateStyle: 'medium', timeStyle: 'short' })
const offset = (ymd, d) => new Date(Date.parse(ymd) + d * 86400000).toISOString().slice(0, 10)
const dayText = (ymd, options = {}) =>
  new Date(ymd).toLocaleDateString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    ...options,
    timeZone: 'UTC',
  })
const weekday = (ymd) => '周' + '日一二三四五六'[new Date(ymd).getUTCDay()]
function monthShift(month, n) {
  const current = new Date(month + '-01')
  current.setUTCMonth(current.getUTCMonth() + n)
  return current.toISOString().slice(0, 7)
}
const failure = {
  401: '密钥无效，请重新登录。',
  403: '无权访问房东后台。',
  400: '请检查日期、价格和输入内容。',
  404: '未找到对应记录，请刷新后重试。',
  409: '日期已被占用或记录状态已改变，请刷新后重试。',
  429: '请求过于频繁，请稍后再试。',
  503: '后台暂不可用，请检查服务器上的 CLOUDSTAY_ADMIN_TOKEN 配置和数据库。',
}
async function request(token, action) {
  const res = await fetch('/api/admin', {
    method: action ? 'POST' : 'GET',
    cache: 'no-store',
    redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(action ? { 'Content-Type': 'application/json' } : {}),
    },
    body: action ? JSON.stringify(action) : undefined,
    signal: AbortSignal.timeout(20000),
  })
  if (!res.ok) throw Object.assign(new Error(), { status: res.status })
  return res.json()
}

function Brand() {
  return (
    <div className="ofs-brand">
      <img src="/mark.svg" alt="" />
      CLOUDSTAY<small>房东后台</small>
    </div>
  )
}
function Login({ submit, busy, error }) {
  return (
    <main className="ofs-login">
      <div>
        <Brand />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const input = e.currentTarget.querySelector('input')
          const secret = input.value.trim()
          if (!secret) return
          input.value = ''
          submit(secret)
        }}
        autoComplete="off"
      >
        <h1>房东登录</h1>
        <label>
          管理密钥
          <input id="office-token" type="password" required autoComplete="off" disabled={busy} />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="ofs-primary" disabled={busy}>
          {busy ? '验证中…' : '进入后台'}
          <ArrowRight />
        </button>
        <p>密钥仅在当前页面使用，刷新页面后需重新登录。</p>
        <a href="/">
          返回官网 <ExternalLink />
        </a>
      </form>
    </main>
  )
}
function Status({ value }) {
  return <span className={'ofs-flag ofs-' + value}>{labels[value]}</span>
}
function Rows({ items, open, summary = false }) {
  if (!items.length)
    return <p className="ofs-none">{summary ? '暂无待确认预订' : '没有符合条件的预订'}</p>
  return (
    <div className={'ofs-orders' + (summary ? ' ofs-summary' : '')}>
      <div className="ofs-row ofs-topline">
        <span>预订编号</span>
        <span>住客姓名</span>
        <span>房源</span>
        <span>入住日期</span>
        <span>退房日期</span>
        <span>预订金额</span>
        {!summary && <span>状态</span>}
      </div>
      {items.map((b) => (
        <button className="ofs-row" key={b.reference} onClick={() => open({ booking: b })}>
          <span>{b.reference}</span>
          <span>{b.name}</span>
          <span>{houseName(b.houseId)}</span>
          <span>{b.checkIn}</span>
          <span>{b.checkOut}</span>
          <span>{money(b.total)}</span>
          {!summary && <Status value={b.status} />}
          <ArrowRight />
        </button>
      ))}
    </div>
  )
}
function HouseOptions({ value, set, all = false }) {
  return (
    <select aria-label="房源" value={value} onChange={(e) => set(e.target.value)}>
      {all && <option value="">全部房源</option>}
      {houses.map((h) => (
        <option key={h.id} value={h.id}>
          {h.zh}
        </option>
      ))}
    </select>
  )
}
function Orders({ bookings, open, initial, today }) {
  const [search, query] = useState('')
  const [filter, choose] = useState(initial)
  const [id, set] = useState('')
  const items = bookings.filter((b) => {
    if (id && b.houseId !== id) return false
    if (filter === 'arrivals' || filter === 'departures') {
      if (b.status !== 'confirmed' || b[filter === 'arrivals' ? 'checkIn' : 'checkOut'] !== today)
        return false
    } else if (filter && b.status !== filter) return false
    return [b.reference, b.name, b.email, b.checkIn, b.checkOut].some((value) =>
      value.toLowerCase().includes(search.trim().toLowerCase()),
    )
  })
  return (
    <>
      <div className="ofs-controls">
        <div className="ofs-find">
          <Search />
          <input
            type="search"
            value={search}
            onChange={(e) => query(e.target.value)}
            placeholder="搜索编号、姓名、邮箱或日期"
            aria-label="搜索预订"
          />
        </div>
        <HouseOptions value={id} set={set} all />
        <select aria-label="订单筛选" value={filter} onChange={(e) => choose(e.target.value)}>
          <option value="">全部状态</option>
          <option value="pending">待确认</option>
          <option value="confirmed">已确认</option>
          <option value="cancelled">已取消</option>
          <option value="arrivals">今日入住</option>
          <option value="departures">今日退房</option>
        </select>
      </div>
      <Rows items={items} open={open} />
    </>
  )
}

// The last night precedes checkOut. Same-day turnover must remain bookable.
function Day({ houseId, date, data, open, today, compact = false }) {
  const includes = (b) => b.houseId === houseId && b.checkIn <= date && b.checkOut > date
  const booking = data.bookings.find((b) => b.status !== 'cancelled' && includes(b))
  const block = data.blocks.find(includes)
  const state = booking?.status || (block ? 'blocked' : 'free')
  const past = date < today && state === 'free'
  const text = past ? '已过' : labels[state]
  function show() {
    if (booking) open({ booking })
    else if (block) open({ block })
    else open({ newBlock: { houseId, date } })
  }
  return (
    <button
      className={'ofs-day ofs-' + state + (date === today && !compact ? ' ofs-current' : '')}
      onClick={show}
      aria-label={[houseName(houseId), date, text].join(' ')}
      disabled={past}
    >
      {!compact && <strong>{Number(date.slice(-2))}</strong>}
      <span>{text}</span>
    </button>
  )
}
function Overview({ today, data, open, go }) {
  const pending = data.bookings.filter((b) => b.status === 'pending')
  const count = (field) =>
    data.bookings.filter((b) => b.status === 'confirmed' && b[field] === today).length
  const stats = [
    ['待确认', pending.length, 'orders', 'pending'],
    ['今日入住', count('checkIn'), 'orders', 'arrivals'],
    ['今日退房', count('checkOut'), 'orders', 'departures'],
    ['未处理咨询', data.inquiries.filter((item) => !item.handled).length, 'messages', 'new'],
  ]
  const days = Array.from({ length: 7 }, (_, i) => offset(today, i))
  return (
    <>
      <div className="ofs-stats">
        {stats.map(([name, n, target, f]) => (
          <button key={name} onClick={() => go(target, f)}>
            {name}
            <b>{n}</b>
          </button>
        ))}
      </div>
      <div className="ofs-subhead">
        <h2>房态速览</h2>
        <button onClick={() => go('calendar')}>
          查看日历 <ArrowRight />
        </button>
      </div>
      <div className="ofs-week">
        <div className="ofs-strip">
          <span>房源</span>
          {days.map((day) => (
            <span key={day}>
              {dayText(day)}
              <small>{weekday(day)}</small>
            </span>
          ))}
        </div>
        {houses.map((h) => (
          <div className="ofs-strip" key={h.id}>
            <span>
              <img src={'/images/' + h.id + '.webp'} alt="" />
              {h.zh}
            </span>
            {days.map((day) => (
              <Day key={day} houseId={h.id} date={day} compact {...{ data, open, today }} />
            ))}
          </div>
        ))}
      </div>
      <div className="ofs-subhead">
        <h2>待确认预订</h2>
        <button onClick={() => go('orders', 'pending')}>
          查看全部 <ArrowRight />
        </button>
      </div>
      <Rows items={pending.slice(0, 5)} open={open} summary />
    </>
  )
}
function CalendarView({ data, open, today }) {
  const [month, setMonth] = useState(today.slice(0, 7))
  const [houseId, setHouse] = useState(houses[0].id)
  const first = month + '-01'
  const padding = (new Date(first).getUTCDay() + 6) % 7
  const last = Number(offset(monthShift(month, 1) + '-01', -1).slice(-2))
  const upcoming = data.blocks
    .filter((b) => b.houseId === houseId && b.checkOut > today)
    .sort((a, b) => a.checkIn.localeCompare(b.checkIn))
  return (
    <>
      <div className="ofs-controls">
        <HouseOptions value={houseId} set={setHouse} />
        <div className="ofs-month">
          <button aria-label="上个月" onClick={() => setMonth(monthShift(month, -1))}>
            <ChevronLeft />
          </button>
          <h2>
            {new Date(first).toLocaleDateString('zh-CN', {
              year: 'numeric',
              month: 'long',
              timeZone: 'UTC',
            })}
          </h2>
          <button aria-label="下个月" onClick={() => setMonth(monthShift(month, 1))}>
            <ChevronRight />
          </button>
          <button className="ofs-outline" onClick={() => setMonth(today.slice(0, 7))}>
            本月
          </button>
        </div>
        <button
          className="ofs-primary"
          onClick={() => open({ newBlock: { houseId, date: first > today ? first : today } })}
        >
          <Plus />
          新增封房
        </button>
      </div>
      <p className="ofs-tip">点选可订日期设置封房，点选已占用日期查看详情。退房日可再次预订。</p>
      <div className="ofs-grid">
        {[...'一二三四五六日'].map((day) => (
          <span key={day}>周{day}</span>
        ))}
        {Array.from({ length: padding }, (_, i) => (
          <div key={'gap' + i} />
        ))}
        {Array.from({ length: last }, (_, i) => (
          <Day key={i} date={offset(first, i)} {...{ data, open, today, houseId }} />
        ))}
      </div>
      <div className="ofs-subhead">
        <h2>当前及后续封房</h2>
      </div>
      {upcoming.map((block) => (
        <button className="ofs-line" key={block.id} onClick={() => open({ block })}>
          <div>
            <b>
              {block.checkIn} — {block.checkOut}
            </b>
            <p>{block.note || '未填写备注'}</p>
          </div>
          <span>
            查看详情 <ArrowRight />
          </span>
        </button>
      ))}
      {!upcoming.length && <p className="ofs-none">这套住宅暂无封房安排</p>}
    </>
  )
}
function Prices({ rates, open }) {
  return (
    <>
      <p className="ofs-tip">以新西兰元计价。调整后立即应用于新订单，已有订单的金额保持不变。</p>
      {houses.map((h) => (
        <div key={h.id} className="ofs-line ofs-price">
          <img src={'/images/' + h.id + '.webp'} alt="" />
          <div>
            <h2>{h.zh}</h2>
            <p>
              {h.en} · 可住 {h.capacity} 人
            </p>
          </div>
          <span>{money(rates[h.id])} / 晚</span>
          <button
            className="ofs-outline"
            onClick={() => open({ rate: { house: h, nightlyNZD: rates[h.id] } })}
          >
            修改价格
          </button>
        </div>
      ))}
    </>
  )
}
function Inbox({ inquiries, open, initial }) {
  const [filter, set] = useState(initial)
  const visible = inquiries.filter((m) => !filter || m.handled === (filter === 'done'))
  return (
    <>
      <div className="ofs-controls">
        <select aria-label="咨询筛选" value={filter} onChange={(e) => set(e.target.value)}>
          <option value="">全部咨询</option>
          <option value="new">未处理</option>
          <option value="done">已处理</option>
        </select>
      </div>
      {visible.map((m) => (
        <button className="ofs-line" key={m.id} onClick={() => open({ message: m })}>
          <div>
            <b>{m.name}</b>　<small>{stamp(m.createdAt)}</small>
            <p className="ofs-excerpt">{m.message}</p>
          </div>
          <span>
            {m.handled ? '已处理' : '未处理'}
            <ArrowRight />
          </span>
        </button>
      ))}
      {!visible.length && <p className="ofs-none">暂无相关咨询</p>}
    </>
  )
}

function Information({ pairs }) {
  return (
    <dl>
      {pairs.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
function Modal({ selection, busy, save, close, error, today }) {
  const { booking: b, block, newBlock, rate, message: m } = selection
  const ref = useRef()
  const [decision, decide] = useState('')
  const [from, setFrom] = useState(newBlock?.date || today)
  const [to, setTo] = useState(() => offset(from, 1))
  const [houseId, setHouse] = useState(newBlock?.houseId)
  useEffect(() => {
    const el = ref.current
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    el.showModal()
    return () => {
      document.body.style.overflow = overflow
      el.close()
    }
  }, [])
  const title = b
    ? '预订详情'
    : block
      ? '封房详情'
      : newBlock
        ? '新增封房'
        : rate
          ? '修改价格'
          : '咨询详情'
  const prompt =
    decision === 'cancel'
      ? '确定取消这笔预订吗？取消后会释放房态，此操作无法撤销。'
      : decision === 'unblock'
        ? '确定解除封房吗？这些夜晚将恢复为可预订。'
        : '确定接受这笔预订吗？请另行通知住客。'
  return (
    <dialog
      ref={ref}
      className="ofs-dialog"
      aria-labelledby="ofs-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="ofs-subhead">
        <h2 id="ofs-title">{title}</h2>
        <button onClick={close} disabled={busy} aria-label="关闭">
          <X />
        </button>
      </div>
      <fieldset disabled={busy}>
        {b && (
          <>
            <Information
              pairs={[
                ['预订编号', b.reference],
                ['状态', <Status value={b.status} />],
                ['住客', b.name],
                ['邮箱', b.email],
                ['房源', houseName(b.houseId)],
                ['入住', b.checkIn],
                ['退房', b.checkOut],
                ['入住人数', b.guests + ' 人'],
                ['总金额', money(b.total)],
                ['申请时间', stamp(b.createdAt)],
                ['备注', b.note || '无'],
              ]}
            />
            {!decision && b.status !== 'cancelled' && (
              <div className="ofs-buttons">
                <button className="ofs-danger" onClick={() => decide('cancel')}>
                  取消预订
                </button>
                {b.status === 'pending' && (
                  <button className="ofs-primary" onClick={() => decide('confirm')}>
                    确认预订
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {block && (
          <>
            <Information
              pairs={[
                ['房源', houseName(block.houseId)],
                ['开始日期', block.checkIn],
                ['恢复可订', block.checkOut],
                ['备注', block.note || '无'],
              ]}
            />
            {!decision && (
              <button className="ofs-danger" onClick={() => decide('unblock')}>
                解除封房
              </button>
            )}
          </>
        )}
        {decision && (
          <>
            <p className="ofs-prompt">{prompt}</p>
            <div className="ofs-buttons">
              <button className="ofs-outline" onClick={() => decide('')}>
                返回
              </button>
              <button
                className={decision === 'confirm' ? 'ofs-primary' : 'ofs-danger'}
                onClick={() =>
                  save(
                    b
                      ? { action: decision, reference: b.reference }
                      : { action: decision, id: block.id },
                  )
                }
              >
                {decision === 'confirm' ? '确定接受' : decision === 'cancel' ? '确定取消' : '确定解除'}
              </button>
            </div>
          </>
        )}
        {newBlock && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              save({
                action: 'block',
                houseId,
                checkIn: from,
                checkOut: to,
                note: e.currentTarget.elements.note.value.trim(),
              })
            }}
          >
            <label>
              房源
              <HouseOptions value={houseId} set={setHouse} />
            </label>
            <label>
              开始日期
              <input
                type="date"
                min={today}
                required
                value={from}
                max="9999-12-30"
                onChange={(e) => {
                  const d = e.target.value
                  if (d && d <= '9999-12-30' && d >= to) setTo(offset(d, 1))
                  setFrom(d)
                }}
              />
            </label>
            <label>
              恢复可订日期
              <input
                type="date"
                value={to}
                required
                min={from && from <= '9999-12-30' ? offset(from, 1) : today}
                max="9999-12-31"
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
            <label>
              备注（可选）
              <textarea rows="3" name="note" maxLength={1000} />
            </label>
            <button className="ofs-primary">确认封房</button>
          </form>
        )}
        {rate && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              save({
                action: 'rate',
                houseId: rate.house.id,
                nightlyNZD: Number(e.currentTarget.elements.rate.value),
              })
            }}
          >
            <label>
              {rate.house.zh} · 每晚价格（NZD）
              <input
                type="number"
                min="1"
                max="1000000"
                step="1"
                defaultValue={rate.nightlyNZD}
                required
                name="rate"
              />
            </label>
            <button className="ofs-primary">保存价格</button>
          </form>
        )}
        {m && (
          <>
            <Information
              pairs={[
                ['住客', m.name],
                ['邮箱', m.email],
                ['收到时间', stamp(m.createdAt)],
                ['咨询内容', m.message],
              ]}
            />
            <button
              className="ofs-primary"
              onClick={() => save({ action: 'handled', id: m.id, handled: !m.handled })}
            >
              标记为{m.handled ? '未处理' : '已处理'}
            </button>
          </>
        )}
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </dialog>
  )
}

export default function Office() {
  const token = useRef('')
  const [data, setData] = useState(null)
  const [page, setPage] = useState({ name: 'today', filter: '' })
  const [selection, open] = useState(null)
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, notify] = useState('')
  const today = localDay()
  const [revision, bump] = useState(0)
  useEffect(() => {
    document.title = 'Cloudstay · 房东后台'
    document.documentElement.lang = 'zh-CN'
    function leave() {
      logout()
    }
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => notify(''), 3500)
    return () => clearTimeout(timer)
  }, [notice, revision])
  function logout() {
    token.current = ''
    setData(null)
    open(null)
    setPage({ name: 'today', filter: '' })
    notify('')
    fail('')
  }
  function go(name, filter = '') {
    setPage({ name, filter })
    notify('')
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  async function sync(action, login) {
    if (busy) return
    if (login) token.current = login
    const key = token.current
    setBusy(true)
    fail('')
    notify('')
    let changed = false
    try {
      if (action) {
        await request(key, action)
        changed = true
        open(null)
      }
      const snapshot = await request(key)
      if (token.current !== key) return
      setData(snapshot)
      if (!login) notify(action ? '已保存更改' : '数据已刷新')
      bump((n) => n + 1)
    } catch (err) {
      if (key !== token.current) return
      if (err.status === 401 || err.status === 503 || login) logout()
      fail(
        changed
          ? '更改已保存，数据刷新失败。请手动刷新。'
          : failure[err.status] || '无法核实结果，请检查网络并刷新数据。',
      )
    } finally {
      setBusy(false)
    }
  }
  const shared = {
    data,
    today,
    open: (item) => {
      if (!busy) {
        fail('')
        open(item)
      }
    },
  }
  return (
    <div className="ofs" lang="zh-CN">
      {!data ? (
        <Login submit={(key) => sync(null, key)} {...{ busy, error }} />
      ) : (
        <div className="ofs-work">
          <aside>
            <Brand />
            <div className="ofs-menu" role="navigation" aria-label="房东后台">
              {Object.entries(sections).map(([key, [name, Icon]]) => (
                <button
                  key={key}
                  onClick={() => go(key)}
                  aria-current={page.name === key ? 'page' : undefined}
                >
                  <Icon />
                  {name}
                </button>
              ))}
            </div>
            <div className="ofs-end">
              <a href="/">
                <ExternalLink />
                访问官网
              </a>
              <button disabled={busy} onClick={logout}>
                <LogOut />
                退出登录
              </button>
            </div>
          </aside>
          <main>
            <div className="ofs-heading">
              <div>
                <h1>{sections[page.name][0]}</h1>
                <p>
                  {dayText(today, { year: 'numeric', month: 'long' })}（{weekday(today)}） ·
                  特卡波当地时间
                </p>
              </div>
              <button className="ofs-outline" onClick={() => sync()} disabled={busy}>
                <RefreshCw />
                {busy ? '同步中' : '刷新'}
              </button>
            </div>
            {!selection && error && <p role="alert">{error}</p>}
            {notice && (
              <div className="ofs-notice" role="status">
                {notice}
              </div>
            )}
            {page.name === 'today' && <Overview {...shared} go={go} />}
            {page.name === 'orders' && (
              <Orders bookings={data.bookings} {...shared} initial={page.filter} />
            )}
            {page.name === 'calendar' && <CalendarView {...shared} />}
            {page.name === 'prices' && <Prices rates={data.rates} open={shared.open} />}
            {page.name === 'messages' && (
              <Inbox inquiries={data.inquiries} initial={page.filter} open={shared.open} />
            )}
          </main>
          {selection && (
            <Modal
              {...{ selection, today, busy, error }}
              save={sync}
              close={() => {
                open(null)
                fail('')
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}

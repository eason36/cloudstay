import { useEffect, useState, useRef } from 'react'
import {
  CalendarDays,
  UsersRound,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  Copy,
  ArrowRight,
  X,
} from 'lucide-react'
import { Gallery } from './residence'
import { houses } from '../houses.mjs'
import { Drawer, useText, useHouses, useOutside, image } from './ui'

const oneDay = 86400000
const iso = (date) => date.toISOString().slice(0, 10)
const nextDay = (day) => iso(new Date(Date.parse(day) + oneDay))
function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(new Date())
}
function Calendar({ picker, stay, choose, close }) {
  const t = useText()
  const min = picker === 'checkOut' && stay.checkIn ? nextDay(stay.checkIn) : today()
  const [month, go] = useState(() => new Date((stay[picker] || min).slice(0, 7) + '-01'))
  const dateInMonth = (day, offset = 0) =>
    new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + offset, day))
  const last = dateInMonth(0, 1).getUTCDate()
  const pad = (month.getUTCDay() + 6) % 7
  const weekdays = t(
    ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
    ['一', '二', '三', '四', '五', '六', '日'],
  )
  return (
    <div className="popup calendar">
      <div className="popTitle">
        {picker === 'checkIn' ? t('Check in', '入住日期') : t('Check out', '退房日期')}{' '}
        <button onClick={close} aria-label={t('Close calendar', '关闭日历')}>
          <X size={19} />
        </button>
      </div>
      <div className="month">
        <button
          aria-label={t('Previous month', '上个月')}
          disabled={iso(dateInMonth(0)) < min}
          onClick={() => go(dateInMonth(1, -1))}
        >
          <ChevronLeft />
        </button>
        {month.toLocaleDateString(t('en-NZ', 'zh-CN'), {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        })}
        <button aria-label={t('Next month', '下个月')} onClick={() => go(dateInMonth(1, 1))}>
          <ChevronRight />
        </button>
      </div>
      <div className="days">
        {weekdays.map((d) => (
          <span key={d}>{d}</span>
        ))}
        {Array.from({ length: pad }, (_, i) => (
          <span key={i} />
        ))}
        {Array.from({ length: last }, (_, i) => {
          const d = iso(dateInMonth(i + 1))
          const active = d === stay.checkIn || d === stay.checkOut
          return (
            <button
              key={d}
              disabled={d < min}
              aria-label={d}
              aria-pressed={active}
              className={stay.checkIn && d > stay.checkIn && d < stay.checkOut ? 'between' : ''}
              onClick={() => choose(d)}
            >
              {i + 1}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function StayFields({ stay, setStay, picker, pick }) {
  const t = useText()
  const ref = useRef()
  useOutside(ref, () => pick(''))
  const date = (d) =>
    d
      ? t(
          new Date(d).toLocaleDateString(t('en-GB', 'zh-CN'), {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            timeZone: 'UTC',
          }),
          d.replaceAll('-', '/'),
        )
      : t('Select date', '选择日期')
  const count = (n) => t(n + (n === 1 ? ' guest' : ' guests'), n + ' 位住客')
  const options = [
    ['checkIn', t('Check in', '入住'), CalendarDays, date(stay.checkIn)],
    ['checkOut', t('Check out', '退房'), CalendarDays, date(stay.checkOut)],
    ['guests', t('Guests', '人数'), UsersRound, count(stay.guests)],
  ]
  function choose(value) {
    const updated = { ...stay, [picker]: value }
    if (picker === 'checkIn' && updated.checkOut <= value) updated.checkOut = ''
    if (picker === 'checkOut' && !updated.checkIn) return
    setStay(updated)
    pick(picker === 'checkIn' ? 'checkOut' : '')
  }
  return (
    <div className="fields" ref={ref}>
      {options.map(([key, label, Icon, value]) => (
        <div key={key} className={'field ' + key}>
          <button
            className="trigger"
            aria-expanded={picker === key}
            onClick={() =>
              pick(picker === key ? '' : key === 'checkOut' && !stay.checkIn ? 'checkIn' : key)
            }
          >
            <Icon />
            <span>
              <small className="label">{label}</small>
              {value}
            </span>
            <ChevronDown />
          </button>
          {picker === key &&
            (key === 'guests' ? (
              <div className="popup guestList">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <button key={n} aria-pressed={stay.guests === n} onClick={() => choose(n)}>
                    {count(n)} {stay.guests === n && <Check size={18} />}
                  </button>
                ))}
              </div>
            ) : (
              <Calendar {...{ stay, picker, choose }} close={() => pick('')} />
            ))}
        </div>
      ))}
    </div>
  )
}

function Reference({ value }) {
  const t = useText()
  const code = useRef()
  const [state, setState] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setState('copied')
    } catch {
      // Some social browsers and offline previews disallow clipboard access.
      if (!code.current) return
      const selection = window.getSelection()
      const range = document.createRange()
      range.selectNodeContents(code.current)
      selection?.removeAllRanges()
      selection?.addRange(range)
      setState('selected')
    }
  }
  return (
    <div className="reference">
      <span>{t('Reference', '预订编号')}</span>
      <strong ref={code}>{value}</strong>
      <button type="button" onClick={copy}>
        {state === 'copied' ? <Check size={17} /> : <Copy size={17} />}
        <span aria-live="polite">
          {state === 'copied'
            ? t('Copied', '已复制')
            : state === 'selected'
              ? t('Copy manually', '请手动复制')
              : t('Copy', '复制')}
        </span>
      </button>
    </div>
  )
}

export function Booking({ stay, setStay, initial, close, rates, setRates, manage }) {
  const t = useText()
  const copy = useHouses()
  const [selected, select] = useState(initial)
  const [picker, pick] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, finish] = useState(null)
  const [error, fail] = useState('')
  const [response, save] = useState(null)
  const [revision, refresh] = useState(0)
  const attempt = useRef(null)
  const issue = useRef(null)
  const receipt = useRef(null)
  useEffect(() => {
    if (error) issue.current?.scrollIntoView({ block: 'center', behavior: 'instant' })
    if (result) receipt.current?.closest('dialog')?.scrollTo({ top: 0, behavior: 'instant' })
  }, [error, result])
  const nights = (Date.parse(stay.checkOut) - Date.parse(stay.checkIn)) / oneDay
  const query = nights > 0 ? new URLSearchParams(stay).toString() : ''
  const availability = response?.query === query ? response : null
  const loading = query && !availability
  const quoteRates = availability?.rates || rates
  const available = houses
    .map((h) => ({ ...h, nightlyNZD: quoteRates[h.id] }))
    .filter((h) => (query ? availability?.available?.includes(h.id) : h.capacity >= stay.guests))
  const house = available.find((h) => h.id === selected)
  const guestCount = (n) => t('Up to ' + n + ' guests', '最多 ' + n + ' 人')
  const cost = (n) => (n ? 'NZD ' + n.toLocaleString('en-NZ') : t('Check rates', '查看价格'))
  const days = t(nights === 1 ? '1 night' : nights + ' nights', nights + ' 晚')
  useEffect(() => {
    if (!query || result) return
    const controller = new AbortController()
    fetch('/api/availability?' + query, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error()
        const { available, rates: updated } = await r.json()
        if (!controller.signal.aborted) {
          save({ query, available, rates: updated })
          setRates(updated)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) save({ query, failed: true })
      })
    return () => controller.abort()
  }, [query, revision, result, setRates])
  function retry() {
    save(null)
    refresh((n) => n + 1)
  }
  async function submit(event) {
    event.preventDefault()
    if (!house || !query || busy || !house.nightlyNZD) return
    fail('')
    const body = JSON.stringify({
      ...stay,
      houseId: house.id,
      expectedRate: house.nightlyNZD,
      ...Object.fromEntries(new FormData(event.target)),
    })
    // Keep the retry key only in this dialog. Never persist contact details on the device.
    if (attempt.current?.body !== body) {
      const bytes = crypto.getRandomValues(new Uint8Array(16))
      const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
      attempt.current = { key, body }
    }
    setBusy(true)
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 20000)
    try {
      const r = await fetch('/api/bookings', {
        method: 'POST',
        body,
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': attempt.current.key },
        signal: controller.signal,
      })
      if (r.status === 412) {
        fail(
          t(
            'The nightly rate has changed. Please review the updated total before submitting again.',
            '房价已变更，请先核对新的总价再提交。',
          ),
        )
        retry()
      } else if (r.status === 429) {
        fail(t('Please wait a minute before trying again.', '请稍等一分钟再试。'))
      } else if (r.status === 409) {
        select('')
        fail(
          t(
            'That home was just reserved. Choose another home or change your dates.',
            '这套住宅刚被预订，请换一套住宅或修改日期。',
          ),
        )
        retry()
      } else if (r.status === 400) {
        fail(t('Check your dates, name and email.', '请检查入住日期、姓名及邮箱。'))
      } else if (r.status === 422) {
        fail(
          t('The request details differ. Please check your booking.', '申请资料不同，请核对预订信息。'),
        )
      } else if (r.ok) {
        finish(await r.json())
        attempt.current = null
      } else throw Error()
    } catch {
      fail(
        t(
          'We could not verify your request. Reconnect and submit the same details to retrieve your reference.',
          '暂时无法核实申请状态。网络恢复后，请保持资料不变，再次提交以获取申请编号。',
        ),
      )
    } finally {
      clearTimeout(timeout)
      setBusy(false)
    }
  }

  return (
    <Drawer close={close} busy={busy}>
      {result ? (
        <div className="success" role="status" ref={receipt}>
          {result.status === 'cancelled' ? <X size={42} /> : <Check size={42} />}
          <h2 id="dialog-title">
            {result.status === 'cancelled'
              ? t('Request cancelled', '申请已取消')
              : t('Request received', '申请已收到')}
          </h2>
          <p>
            {result.status === 'pending'
              ? t(
                  'Test booking · Pending review. No payment has been taken.',
                  '测试预订 · 等待审核，未扣取任何款项。',
                )
              : result.status === 'confirmed'
                ? t('Test booking · Approved. No payment taken.', '测试预订 · 已审核通过，未扣款。')
                : t('Test booking · No payment taken.', '测试预订 · 未扣款。')}
          </p>
          <h3>{copy[selected][0]}</h3>
          <p>
            {stay.checkIn} — {stay.checkOut} · {days}
            <br />
            {cost(result.total)}
          </p>
          <Reference value={result.reference} />
          <p className="hint">
            {t(
              'Save this reference. You can use it with your email to check the booking status. No automatic email will be sent.',
              '请保存编号，之后可配合邮箱查询预订状态。系统不会自动发送邮件。',
            )}
          </p>
          <a className="link" {...manage(result.reference)}>
            {t('Manage booking', '管理预订')}
          </a>
          <button className="darkButton" onClick={close}>
            {t('Done', '完成')} <ArrowRight />
          </button>
        </div>
      ) : (
        <>
          <h2 id="dialog-title">{t('Plan your stay', '计划行程')}</h2>
          <p className="hint">
            {t(
              'Demo only. Use sample contact details. No payment or confirmed reservation.',
              '仅供演示，请用测试资料。不会扣款或生成真实订单。',
            )}
          </p>
          <fieldset disabled={busy}>
            <StayFields
              {...{ stay, picker, pick }}
              setStay={(s) => {
                fail('')
                setStay(s)
              }}
            />
            {loading ? (
              <p role="status">{t('Checking availability…', '查询中…')}</p>
            ) : availability?.failed ? (
              <p role="alert">
                {t('Availability unavailable.', '暂时无法查询。')}{' '}
                <button className="link" onClick={retry}>
                  {t('Retry', '重试')}
                </button>
              </p>
            ) : house ? (
              <div className="chosen">
                <div className="row">
                  <small className="label">{t('Residence', '所选住宅')}</small>
                  <button
                    className="link"
                    onClick={() => {
                      select('')
                      fail('')
                    }}
                  >
                    {t('Change', '更换')}
                  </button>
                </div>
                <div className="room">
                  <img className={house.id} src={image(house.id)} alt="" />
                  <div>
                    <h3>{copy[house.id][0]}</h3>
                    {guestCount(house.capacity)} · {cost(house.nightlyNZD)} / {t('night', '晚')}
                  </div>
                </div>
                <details className="quickTour" key={house.id}>
                  <summary>{t('View photos', '查看房源照片')}</summary>
                  <Gallery id={house.id} />
                  {query && <p>{copy[house.id][2]}</p>}
                </details>
                {!query && (
                  <>
                    <p>{copy[house.id][2]}</p>
                    <button
                      className="darkButton"
                      onClick={() => pick(stay.checkIn ? 'checkOut' : 'checkIn')}
                    >
                      {t('Select dates', '选择日期')}
                      <ArrowRight />
                    </button>
                  </>
                )}
                {query && (
                  <div className="row total">
                    <span>
                      {t('Total', '总计')} · {days}
                    </span>
                    {cost(house.nightlyNZD * nights)}
                  </div>
                )}
              </div>
            ) : (
              <>
                {selected && (
                  <p role="status">
                    {t(
                      'This residence is unavailable for your selection. Try different dates, fewer guests or another home.',
                      '所选日期或人数不适合这套住宅。请修改日期、人数或换一套住宅。',
                    )}
                  </p>
                )}
                <h3>
                  {query ? t('Available residences', '可预订住宅') : t('Choose a residence', '选择住宅')}
                </h3>
                {!available.length && (
                  <p>{t('No homes available. Please try different dates.', '暂无空房，请更换日期。')}</p>
                )}
                {available.map((h) => (
                  <button
                    key={h.id}
                    className="room option"
                    onClick={() => {
                      select(h.id)
                      fail('')
                    }}
                  >
                    <img src={image(h.id)} alt="" className={h.id} />
                    <span>
                      <strong>{copy[h.id][0]}</strong>
                      {guestCount(h.capacity)}
                      <br />
                      {query
                        ? cost(h.nightlyNZD * nights) + ' · ' + days
                        : cost(h.nightlyNZD) + ' / ' + t('night', '晚')}
                    </span>
                    <ArrowRight />
                  </button>
                ))}
              </>
            )}
            {error && (
              <p role="alert" ref={issue}>
                {error}
              </p>
            )}
            <form hidden={!query || !house} onSubmit={submit}>
              <div className="contact">
                <label>
                  {t('Full name', '姓名')} *
                  <input name="name" required maxLength={100} autoComplete="name" />
                </label>
                <label>
                  {t('Email address', '电子邮箱')} *
                  <input name="email" type="email" required maxLength={254} autoComplete="email" />
                </label>
              </div>
              <label>
                {t('Note (optional)', '备注（选填）')}
                <textarea name="note" rows={3} maxLength={1000} />
              </label>
              <p className="hint">
                {t(
                  'You can cancel online before your check-in date in New Zealand. No payment is taken.',
                  '新西兰当地入住日之前可以在线取消。提交申请不会扣款。',
                )}
              </p>
              <button className="darkButton" disabled={busy || !house?.nightlyNZD}>
                {busy ? t('Sending…', '提交中…') : t('Request booking', '提交预订申请')}
                <ArrowRight />
              </button>
            </form>
          </fieldset>
        </>
      )}
    </Drawer>
  )
}

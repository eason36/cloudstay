import { useState } from 'react'
import { ArrowRight, ArrowUpRight, Check, Plus, Printer, RotateCw } from 'lucide-react'
import { image, useHouses, useText } from './ui'
import { pages } from '../pages.mjs'

function usePost() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const t = useText()
  async function send(path, data, done) {
    if (busy) return
    setError('')
    setBusy(true)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    try {
      const response = await fetch('/api/' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        signal: controller.signal,
      })
      if (response.ok) done(await response.json())
      else if (response.status === 429)
        setError(t('Too many attempts. Please try again later.', '尝试次数较多，请稍后再试。'))
      else if (response.status === 404)
        setError(
          path === 'cancel'
            ? t(
                'This booking can no longer be cancelled online. Refresh its status or get in touch.',
                '此预订已无法在线取消，请刷新状态或联系我们。',
              )
            : t(
                'No matching booking. Check the reference and email address.',
                '未找到匹配的预订，请核对编号和邮箱。',
              ),
        )
      else if (response.status === 400)
        setError(t('Check the details and try again.', '请检查填写的内容，再试一次。'))
      else throw Error()
    } catch {
      setError(
        t(
          'We could not verify your request. Please check your connection.',
          '无法核实本次操作结果，请检查网络连接。',
        ),
      )
    } finally {
      clearTimeout(timer)
      setBusy(false)
    }
  }
  return { busy, error, send, clear: () => setError('') }
}

function Contact({ link }) {
  const t = useText()
  const { busy, error, send } = usePost()
  const [sent, setSent] = useState(false)
  if (sent)
    return (
      <div role="status">
        <Check size={38} />
        <h1>{t('Message received', '留言已收到')}</h1>
        <p>
          {t(
            'Your message is in our demo inbox. No email has been sent.',
            '留言已存入演示后台，系统不会发送邮件。',
          )}
        </p>
        <button className="textAction" onClick={() => setSent(false)}>
          {t('Write another message', '再写一条留言')} <ArrowRight />
        </button>
      </div>
    )
  return (
    <>
      <h1>{t('Contact us', '联系我们')}</h1>
      <p>
        {t(
          'Ask about a home, arrival plans or a stay you’ve requested.',
          '想了解房源、抵达路线或已有预订？请给我们留言。',
        )}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send('inquiries', Object.fromEntries(new FormData(e.currentTarget)), () => setSent(true))
        }}
      >
        <fieldset disabled={busy}>
          <div className="contact">
            <label>
              {t('Full name', '姓名')}
              <input name="name" required autoComplete="name" maxLength={100} />
            </label>
            <label>
              {t('Email address', '电子邮箱')}
              <input name="email" type="email" autoComplete="email" required maxLength={254} />
            </label>
          </div>
          <label>
            {t('Message', '留言')}
            <textarea name="message" rows="4" maxLength={2000} required />
          </label>
          <small>
            {t('Demo inbox. Use test information only.', '演示收件箱，请仅填写测试资料。')}{' '}
            <a className="link" {...link('/privacy')}>
              {t('Privacy', '隐私说明')}
            </a>
          </small>
          {error && <p role="alert">{error}</p>}
          <button className="darkButton">
            {busy ? t('Sending…', '提交中…') : t('Send message', '提交留言')} <ArrowRight />
          </button>
        </fieldset>
      </form>
      <div className="helpFoot">
        <a {...link('/faq')}>
          {t('Frequently asked questions', '常见问题')} <ArrowUpRight />
        </a>
      </div>
    </>
  )
}

function Stay({ link, reference }) {
  const t = useText()
  const copy = useHouses()
  const { busy, error, send, clear } = usePost()
  const [prefill, setPrefill] = useState(reference)
  const [identity, setIdentity] = useState(null)
  const [booking, setBooking] = useState(null)
  const [confirming, setConfirming] = useState(false)
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(new Date())
  function update(action) {
    send(action, identity, (result) => {
      setBooking(result)
      setConfirming(false)
    })
  }
  const status = {
    pending: t('Pending review', '待确认'),
    confirmed: t('Confirmed', '已确认'),
    cancelled: t('Cancelled', '已取消'),
  }
  const date = (d) =>
    new Date(d).toLocaleDateString(t('en-NZ', 'zh-CN'), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    })
  return (
    <>
      <h1>{t('Your stay', '我的预订')}</h1>
      {!booking ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const data = Object.fromEntries(new FormData(e.currentTarget))
            setIdentity(data)
            send('lookup', data, setBooking)
          }}
        >
          <p>
            {t(
              'Enter your booking reference and the email address you used to request your stay.',
              '请输入提交申请时使用的邮箱和预订编号，即可查询或取消预订。',
            )}
          </p>
          <fieldset disabled={busy}>
            <label>
              {t('Booking reference', '预订编号')}
              <input
                name="reference"
                defaultValue={prefill}
                required
                maxLength={32}
                placeholder="CS-XXXXXXXXXXXX"
                spellCheck="false"
                autoCapitalize="characters"
                autoComplete="off"
              />
            </label>
            <label>
              {t('Email address', '电子邮箱')}
              <input name="email" type="email" autoComplete="email" maxLength={254} required />
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="darkButton">
              {busy ? t('Checking…', '查询中…') : t('Find booking', '查询预订')} <ArrowRight />
            </button>
          </fieldset>
        </form>
      ) : (
        <div className="stayResult">
          <h2>{copy[booking.houseId][0]}</h2>
          <dl>
            <div>
              <dt>{t('Reference', '预订编号')}</dt>
              <dd>{booking.reference}</dd>
            </div>
            <div>
              <dt>{t('Status', '状态')}</dt>
              <dd role="status">{status[booking.status]}</dd>
            </div>
            <div>
              <dt>{t('Check in', '入住日期')}</dt>
              <dd>{date(booking.checkIn)}</dd>
            </div>
            <div>
              <dt>{t('Check out', '退房日期')}</dt>
              <dd>{date(booking.checkOut)}</dd>
            </div>
            <div>
              <dt>{t('Guests', '住客人数')}</dt>
              <dd>{booking.guests}</dd>
            </div>
            <div>
              <dt>{t('Total', '总价')}</dt>
              <dd>NZD {booking.total.toLocaleString('en-NZ')}</dd>
            </div>
          </dl>
          <small>
            {t(
              'Demo booking only. No payment taken. Dates are local to New Zealand.',
              '演示预订，未收款。日期以新西兰当地时间为准。',
            )}
          </small>
          {error && <p role="alert">{error}</p>}
          <fieldset disabled={busy}>
            <div className="resultActions">
              <button onClick={() => update('lookup')}>
                <RotateCw /> {t('Refresh', '刷新状态')}
              </button>
              <button onClick={() => window.print()}>
                <Printer /> {t('Print', '打印')}
              </button>
              <button
                onClick={() => {
                  clear()
                  setPrefill('')
                  setBooking(null)
                  setIdentity(null)
                  setConfirming(false)
                }}
              >
                {t('New lookup', '查询其他订单')}
              </button>
            </div>
            {booking.status !== 'cancelled' &&
              booking.checkIn > today &&
              (confirming ? (
                <div className="cancelPrompt">
                  <p>
                    {t(
                      'Cancel this stay? The dates will be released immediately. This cannot be undone.',
                      '确定取消本次预订？房源将立即释放，取消后无法恢复。',
                    )}
                  </p>
                  <button className="darkButton" onClick={() => update('cancel')}>
                    {t('Confirm cancellation', '确认取消预订')}
                  </button>
                  <button
                    className="link"
                    onClick={() => {
                      clear()
                      setConfirming(false)
                    }}
                  >
                    {t('Keep my stay', '保留预订')}
                  </button>
                </div>
              ) : (
                <button className="link" onClick={() => setConfirming(true)}>
                  {t('Cancel booking', '取消预订')}
                </button>
              ))}
          </fieldset>
        </div>
      )}
      <div className="helpFoot">
        <a {...link('/contact')}>
          {t('Need help? Contact us', '需要帮助？联系我们')} <ArrowUpRight />
        </a>
      </div>
    </>
  )
}

function useGuide(page) {
  const t = useText()
  return {
    '/faq': [
      [
        t('Which home should I choose?', '该选哪套住宅？'),
        t(
          'Pine Cabin sleeps two. Lake House has two bedrooms for up to four guests, and Ridge House has three bedrooms for up to six. Each booking is for the whole home.',
          '松林小屋适合两人同住。湖岸别墅有两间卧室，最多住四人。山脊别墅有三间卧室，最多住六人。每次预订均为整套住宅。',
        ),
      ],
      [
        t('How do I check availability?', '怎样查空房？'),
        t(
          'Enter your dates and total guest count. Only homes with enough space for every night will appear. Count everyone staying, including children.',
          '选择入住日、退房日和包含儿童在内的总人数。系统只显示整个行程都有空房、且能容纳所有住客的住宅。',
        ),
      ],
      [
        t('Is my booking confirmed straight away?', '提交后就订好了吗？'),
        t(
          'The host reviews each request. Save your reference and use Your stay with your email address to check the status. This preview does not take payments or send emails.',
          '预订需由房东确认。请保存申请编号，配合邮箱在「我的预订」查看进度。演示站不收款，也不会发送邮件。',
        ),
      ],
      [
        t('What currency are the rates in?', '价格使用什么货币？'),
        t(
          'All prices are in New Zealand dollars (NZD) for the entire home. You can see the total for all nights before submitting.',
          '房价以新西兰元（NZD）计，单位为整套每晚，提交前可查看全程总价。',
        ),
      ],
      [
        t('Can I change or cancel a stay?', '如何修改或取消预订？'),
        t(
          'You can cancel online before the check-in date in New Zealand. For a change of dates or a same-day request, use the contact form and include your reference.',
          '新西兰当地入住日之前，可在「我的预订」取消。修改日期或入住当天需要协助，请在留言中写明预订编号。',
        ),
      ],
      [
        t('Can I see the stars from Tekapo?', '在特卡波能看见星空吗？'),
        t(
          'Clear skies and a dim moon help. Cloud cover varies, so allow a spare evening if stargazing is a priority.',
          '晴朗少云、月光较弱的夜晚更适合观星。如果专程为星空而来，建议预留一晚备用。',
        ),
      ],
    ],
    '/terms': [
      [
        t('A preview of the booking process', '预订流程演示'),
        t(
          'The homes, pictures, facilities, rates and availability on this site are examples. A submission or approval here does not secure real accommodation. No funds are collected.',
          '本网站的房源、图片、设施、价格与房态均为示例。提交或确认演示订单不会产生真实住宿权益，网站不收取费用。',
        ),
      ],
      [
        t('Dates and rates', '日期与房价'),
        t(
          'Check-in and check-out follow the local date in Lake Tekapo, New Zealand. Rates are per home per night in NZD. The check-out date is not charged. The amount shown on a submitted request is retained if future rates change.',
          '入住和退房采用新西兰特卡波当地日期。每套住宅按晚以新西兰元计价，退房当天不计费。申请提交后，后续调价不影响该笔订单。',
        ),
      ],
      [
        t('Requests and cancellations', '申请及取消'),
        t(
          'Pending requests hold the home until reviewed or cancelled. Use the booking reference and email address to check the latest status. Guests can cancel before the local check-in date. A cancelled booking cannot be restored.',
          '待确认的申请会占用房态。可用申请编号与邮箱查询状态。住客可以在新西兰当地入住日之前在线取消，取消后无法恢复。',
        ),
      ],
      [
        t('Guest count', '入住人数'),
        t(
          'Include all guests when searching. Each residence has its own maximum capacity. If your group needs more than one home, contact us before submitting.',
          '查询时请计入所有住客。每套住宅有独立的入住人数上限，多套住宅的团体需求可先留言咨询。',
        ),
      ],
    ],
    '/privacy': [
      [
        t('Use sample information', '仅使用测试资料'),
        t(
          'This is a demonstration site. Use a fictional name and a test email address. Do not enter card numbers, identity documents or other sensitive information.',
          '这是一个演示网站。请使用虚构姓名及测试邮箱，不要输入银行卡号、证件或其他敏感信息。',
        ),
      ],
      [
        t('Booking and contact details', '预订与留言资料'),
        t(
          'The website records your dates, residence, guest count, name, email and optional note to process requests. Contact forms save your name, email and message for the host.',
          '网站记录日期、住宅、人数、姓名、邮箱及选填备注，用于处理预订申请。咨询表单会保存姓名、邮箱及留言供房东查阅。',
        ),
      ],
      [
        t('Access and storage', '访问与存储'),
        t(
          'On the server, these records are kept in the site database until removed by the operator. In the downloadable offline demo, records stay in the current page and clear on reload. Keep your booking reference private.',
          '服务器版记录保存在本站数据库，直至运营者删除。下载的离线版仅将记录保存在当前页面，刷新后清空。请妥善保管预订编号。',
        ),
      ],
      [
        t('Your choices', '管理个人资料'),
        t(
          'Where available, your browser remembers your language choice. You can clear this in browser settings. To request access to or removal of a record, contact the host with the relevant reference.',
          '如果浏览器允许，网站会记住你的语言偏好，可在浏览器设置中清除。查询或删除预订资料，可通过联系页面向房东提交编号。',
        ),
      ],
    ],
  }[page]
}

function Guide({ page, link }) {
  const t = useText()
  const rows = useGuide(page)
  const faq = page === '/faq'
  return (
    <>
      <h1>{faq ? t('Good to know', '常见问题') : t(pages[page].en, pages[page].zh)}</h1>
      <div className="questions">
        {rows.map(([title, body]) =>
          faq ? (
            <details key={title}>
              <summary>
                {title}
                <Plus />
              </summary>
              <p>{body}</p>
            </details>
          ) : (
            <section key={title}>
              <h2>{title}</h2>
              <p>{body}</p>
            </section>
          ),
        )}
      </div>
      <div className="helpFoot">
        <a {...link('/contact')}>
          {t('Contact us', '联系我们')} <ArrowUpRight />
        </a>
      </div>
    </>
  )
}

export function GuestPage({ page, link, reference }) {
  const t = useText()
  return (
    <div className="guestPage">
      <div className="guestPhoto">
        <img src={image(pages[page].image)} alt="" />
      </div>
      <div className="guestContent">
        {page === '/404' ? (
          <>
            <span className="label">404</span>
            <h1>{t('Page not found', '找不到此页面')}</h1>
            <p>
              {t(
                'The link may be out of date. Explore our homes or look up an existing stay.',
                '链接可能已过期。你可以返回首页查看住宅，或查询已有预订。',
              )}
            </p>
            <a className="textAction" {...link('/', '#residences')}>
              {t('Explore residences', '探索住宅')} <ArrowRight />
            </a>
            <div className="helpFoot">
              <a {...link('/stay')}>
                {t('Your stay', '我的预订')} <ArrowUpRight />
              </a>
            </div>
          </>
        ) : page === '/stay' ? (
          <Stay link={link} reference={reference} />
        ) : page === '/contact' ? (
          <Contact link={link} />
        ) : (
          <Guide {...{ page, link }} />
        )}
      </div>
    </div>
  )
}

import { createRoot, hydrateRoot } from 'react-dom/client'
import { useEffect, useState, useRef, useLayoutEffect, lazy, Suspense } from 'react'
import { ArrowUpRight, ArrowDown, ArrowRight, ChevronDown, Menu, X } from 'lucide-react'
import { Residence, SlideControls } from './residence'
import { HeroFilm } from './hero-film'
import { houses, residenceAt } from '../houses.mjs'
import { Locale, guestHref, useOutside, useHouses, image, useText } from './ui'
import { Booking, StayFields } from './booking'
import './site.css'
import './residence.css'
import './guest.css'
import { pages } from '../pages.mjs'
import { guestPathFor, localized, pageHead } from '../search.mjs'
import { GuestPage } from './guest'
import { EditorialPage } from './editorial'
const Office = lazy(() => import('./office'))

function Wordmark({ link }) {
  return (
    <a {...link} className="wordmark">
      <img src="/mark.svg" alt="" />
      Cloudstay
    </a>
  )
}

function Header({ open, zh, toggle, link, active }) {
  const t = useText()
  const [menu, setMenu] = useState('')
  const head = useRef()
  useOutside(head, () => setMenu(''))
  function show(name) {
    setMenu('')
    open(name)
  }
  return (
    <header ref={head}>
      <Wordmark link={link('/', '#top')} />
      <nav className={menu === 'nav' ? 'expanded' : ''}>
        <a {...link('/', '#residences', () => setMenu(''))}>{t('Residences', '精选住宅')}</a>
        {['/experiences', '/story', '/stay', '/faq', '/contact'].map((path) => {
          const label = pages[path]
          return (
            <a
              key={path}
              {...link(path, '', () => setMenu(''))}
              className={['/faq', '/contact'].includes(path) ? 'mobileOnly' : ''}
              aria-current={active === path ? 'page' : undefined}
            >
              {t(label.en, label.zh)}
            </a>
          )
        })}
      </nav>
      <div className="actions">
        <div className="language">
          <button
            aria-expanded={menu === 'lang'}
            aria-label={t('Language', '语言')}
            onClick={() => setMenu(menu === 'lang' ? '' : 'lang')}
          >
            {t('EN', '中文')} <ChevronDown size={16} />
          </button>
          {menu === 'lang' && (
            <div className="languages">
              {['English', '简体中文'].map((item, i) => (
                <button
                  key={item}
                  aria-pressed={zh === Boolean(i)}
                  onClick={() => {
                    toggle(Boolean(i))
                    setMenu('')
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
          )}
        </div>
        <button className="creamButton" onClick={() => show('booking')}>
          {t('Book a stay', '预订住宿')} <ArrowUpRight />
        </button>
        <button
          className="menu"
          aria-label={t('Menu', '菜单')}
          aria-expanded={menu === 'nav'}
          onClick={() => setMenu(menu === 'nav' ? '' : 'nav')}
        >
          {menu === 'nav' ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  )
}

function Footer({ link, book, year, path }) {
  const t = useText()
  return (
    <footer className="siteFooter">
      <div className="footerBrand">
        <Wordmark link={link('/', '#top')} />
        <span>Lake Tekapo　·　New Zealand</span>
      </div>
      <div>
        <h3>{t('Residences', '精选住宅')}</h3>
        {houses.map((h) => (
          <a key={h.id} {...link('/residences/' + h.id)}>
            {t(h.en, h.zh)}
          </a>
        ))}
      </div>
      <div>
        <h3>{t('Explore', '探索')}</h3>
        <a {...link('/story')}>{t('Our story', '关于我们')}</a>
        <a {...link('/experiences')}>{t('Experiences', '在地体验')}</a>
        <a {...link('/experiences', '#stargazing')}>{t('Stargazing', '观星指南')}</a>
      </div>
      <div>
        <h3>{t('Guest services', '住客服务')}</h3>
        <a href={guestHref(localized(path, t('zh', 'en')))} hrefLang={t('zh-Hans', 'en')}>
          {t('简体中文', 'English')}
        </a>
        <a {...link('/stay')}>{t('Manage booking', '我的预订')}</a>
        <a {...link('/faq')}>{t('FAQs', '常见问题')}</a>
        <a {...link('/contact')}>{t('Contact us', '联系我们')}</a>
      </div>
      <button onClick={book}>
        {t('Book a stay', '预订住宿')} <ArrowUpRight />
      </button>
      <div className="footerLegal">
        <span>© {year} Cloudstay</span>
        <a {...link('/terms')}>{t('Booking terms', '预订条款')}</a>
        <a {...link('/privacy')}>{t('Privacy', '隐私说明')}</a>
      </div>
    </footer>
  )
}

function useRates(path) {
  const [rates, setRates] = useState({})
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    async function load() {
      try {
        const res = await fetch('/api/rates', { signal: controller.signal })
        if (res.ok) setRates((await res.json()).rates)
      } catch {
        /* Search will fetch and confirm an up-to-date quote. */
      }
    }
    load()
    window.addEventListener('focus', load)
    return () => {
      controller.abort()
      window.removeEventListener('focus', load)
    }
  }, [path])
  return [rates, setRates]
}

function Home({ zh, toggle, initial, year }) {
  const covers = ['lake', 'ridge', 'pine']
  const [slide, setSlide] = useState(0)
  const [panel, setPanel] = useState('')
  const [route, setRoute] = useState(initial)
  const current = residenceAt(route.path)
  const guestPath = guestPathFor(route.path)
  const page = pages[guestPath]
  const [rates, setRates] = useRates(current || guestPath === '/' || panel === 'booking' ? guestPath : null)
  const lang = zh ? 'zh' : 'en'
  const goTo = (reference) => {
    setPanel('')
    pick('')
    setRoute({ path: guestPathFor(location.pathname), hash: location.hash, reference })
  }
  useEffect(() => {
    const onBack = () => {
      const language = new URLSearchParams(location.search).get('lang')
      toggle(language === 'zh')
      goTo()
    }
    window.addEventListener('popstate', onBack)
    return () => window.removeEventListener('popstate', onBack)
  }, [toggle])
  useLayoutEffect(() => {
    const root = document.getElementById('root')
    const { origin, search } = root.dataset
    if (root.dataset.page === localized(guestPath, lang)) return
    const meta = pageHead(guestPath, lang, origin, search)
    document.title = meta.title
    document.documentElement.lang = meta.locale
    if (!root.hasAttribute('data-page')) return
    document.head.querySelectorAll('[data-cloudstay]').forEach((node) => node.remove())
    document.head.insertAdjacentHTML('beforeend', meta.tags)
    root.dataset.page = meta.key
  }, [guestPath, lang])
  useLayoutEffect(() => {
    const target = route.hash ? document.getElementById(route.hash.slice(1)) : null
    if (target) target.scrollIntoView({ behavior: 'instant' })
    else window.scrollTo({ top: 0, behavior: 'instant' })
  }, [route])
  function link(path, hash = '', after, reference) {
    const href = localized(path, lang) + hash
    return {
      href: guestHref(href),
      onClick(event) {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
          return
        after?.()
        if (path === location.pathname && hash) {
          event.preventDefault()
          history.replaceState(null, '', href)
          document.getElementById(hash.slice(1))?.scrollIntoView()
          return
        }
        event.preventDefault()
        history.pushState(null, '', href)
        goTo(reference)
      },
    }
  }
  const [stay, setStay] = useState({ checkIn: '', checkOut: '', guests: 2 })
  const [picker, pick] = useState('')
  const t = useText()
  const copy = useHouses()
  function changeLanguage(nextZh) {
    if (nextZh === zh) return
    const href = localized(guestPath, nextZh ? 'zh' : 'en') + location.hash
    history.pushState(null, '', href)
    toggle(nextZh)
  }
  function open(name) {
    pick('')
    setPanel(name)
  }
  function search() {
    if (!stay.checkIn) return pick('checkIn')
    if (!stay.checkOut) return pick('checkOut')
    open('booking')
  }
  return (
    <>
      <main>
        {page ? (
          <div id="top" className="detailPage servicePage">
            <Header {...{ open, zh, toggle: changeLanguage, link, active: guestPath }} />
            {['/story', '/experiences'].includes(route.path) ? (
              <EditorialPage
                key={route.path}
                page={route.path}
                link={link}
                book={() => open('booking')}
              />
            ) : (
              <GuestPage
                key={guestPath + (route.reference || '')}
                page={guestPath}
                link={link}
                reference={route.reference}
              />
            )}
          </div>
        ) : current ? (
          <section id="top" className="detailPage">
            <Header {...{ open, zh, toggle: changeLanguage, link, active: guestPath }} />
            <Residence
              key={current.id}
              house={{ ...current, nightlyNZD: rates[current.id] }}
              back={link('/', '#residences')}
              book={() => open('booking')}
            />
          </section>
        ) : (
          <>
            <section className={'hero slide' + slide} id="top">
              {covers.map((id, i) => (
                <img
                  key={id}
                  className={'landscape ' + id + (i === slide ? ' active' : '')}
                  src={image(id)}
                  alt={copy[id][0]}
                  aria-hidden={i !== slide}
                  fetchPriority={i === 0 ? 'high' : 'low'}
                />
              ))}
              <Header {...{ open, zh, toggle: changeLanguage, link, active: guestPath }} />
              <div className="intro">
                <h1>
                  {t('Lake Tekapo ', '特卡波湖')}
                  <em>{t('Hideaways', '湖畔隐居')}</em>
                </h1>
                <p>
                  {t(
                    'Private lake retreats in New Zealand’s South Island.',
                    '新西兰南岛，私享一栋湖畔度假屋。',
                  )}
                </p>
                <a className="explore" href="#residences">
                  {t('Explore residences', '探索住宅')} <ArrowDown />
                </a>
              </div>
              <div className="heroBottom">
                <div className="heroControls">
                  <HeroFilm
                    id={covers[slide]}
                    suspended={panel === 'booking'}
                    onNext={() => setSlide((slide + 1) % covers.length)}
                  />
                  <SlideControls
                    index={slide}
                    setIndex={setSlide}
                    captions={covers.map((id) => copy[id][0])}
                  />
                </div>
                <div className="bar">
                  <StayFields {...{ stay, setStay, pick, picker }} />
                  <button className="creamButton search" onClick={search}>
                    {t('Check availability', '查询空房')}
                    <ArrowRight />
                  </button>
                </div>
              </div>
            </section>
            <section id="residences">
              <div className="resHeading">
                <h2>{t('The residences', '精选住宅')}</h2>
                <span className="label">
                  {t(
                    'Three private retreats   ·   Lake, ridge & forest',
                    '三处居所　·　湖岸、山脊与松林',
                  )}
                </span>
              </div>
              <div className="homes">
                {houses.map(({ id, capacity }) => (
                  <a className="home" key={id} {...link('/residences/' + id)}>
                    <img src={image(id)} alt="" loading="lazy" className={id} />
                    <span>
                      <strong>{copy[id][0]}</strong>
                      <small className="label">
                        {copy[id][1]}　·　
                        {t('Up to ' + capacity + ' guests', '最多 ' + capacity + ' 人')}
                      </small>
                    </span>
                    <ArrowRight />
                    <span className="rate">
                      {rates[id]
                        ? 'NZD ' + rates[id].toLocaleString('en-NZ') + ' / ' + t('night', '晚')
                        : t('Check rates', '查看房价')}
                    </span>
                  </a>
                ))}
              </div>
              <p className="compareHomes">
                <a {...link('/faq', '#choose-a-home')}>
                  {t('Compare bedrooms and guest capacity', '比较卧室数量与可住人数')}
                  <ArrowUpRight size={17} aria-hidden="true" />
                </a>
              </p>
              <p className="notice">
                {t(
                  'Concept preview. Images, homes and rates are illustrative. Requests are for testing only.',
                  '概念预览 · 图片、房源与价格均为示例，预订申请仅供测试。',
                )}
              </p>
            </section>
            <section className="night">
              <img src={image('stars')} loading="lazy" alt="" />
              <div>
                <h2>
                  {t('Under southern', '南半球的')} <em>{t('skies', '星夜')}</em>
                </h2>
                <p>
                  {t(
                    'When the last light leaves Lake Tekapo, the Milky Way comes into view.',
                    '湖面最后一抹霞光褪去，银河在群山上方渐渐浮现。',
                  )}
                </p>
                <a className="explore" {...link('/experiences', '#stargazing')}>
                  {t('Plan a night of stargazing', '准备一场观星之旅')}
                  <ArrowUpRight />
                </a>
              </div>
            </section>
          </>
        )}
      </main>
      <Footer link={link} year={year} path={guestPath} book={() => open('booking')} />
      {panel === 'booking' && (
        <Booking
          initial={current?.id || ''}
          {...{ stay, setStay, rates, setRates }}
          close={() => setPanel('')}
          manage={(reference) => link('/stay', '', null, reference)}
        />
      )}
    </>
  )
}

function App() {
  if (location.pathname === '/admin')
    return (
      <Suspense fallback={<p role="status">正在加载房东后台…</p>}>
        <Office />
      </Suspense>
    )
  return (
    <GuestApp
      initial={{ path: guestPathFor(location.pathname), hash: location.hash }}
      lang={new URLSearchParams(location.search).get('lang')}
      year={Number(document.getElementById('root').dataset.year) || new Date().getUTCFullYear()}
    />
  )
}
// The URL determines the language on initial render, shared links and history navigation.
export function GuestApp({ initial, lang, year }) {
  const [zh, toggle] = useState(lang === 'zh')
  return (
    <Locale.Provider value={zh}>
      <Home {...{ zh, toggle, initial, year }} />
    </Locale.Provider>
  )
}
if (!import.meta.env.SSR) {
  const root = document.getElementById('root')
  if (root.hasChildNodes()) hydrateRoot(root, <App />)
  else createRoot(root).render(<App />)
}

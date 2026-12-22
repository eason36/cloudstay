import { useEffect, useState, useRef } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Share2,
  BedDouble,
  UsersRound,
  Bath,
  Flame,
  CookingPot,
  Mountain,
  Fence,
  Trees,
  Telescope,
  Coffee,
  Utensils,
  Check,
} from 'lucide-react'
import { guestHref, image, useHouses, useText } from './ui'
import { localized } from '../search.mjs'

const pad = (n) => String(n).padStart(2, '0')

export function SlideControls({ index, setIndex, captions }) {
  const t = useText()
  const count = captions.length
  return (
    <div className="slides">
      <span aria-live="polite" aria-atomic="true">
        <span className="srOnly">{captions[index]} </span>
        {pad(index + 1)}
      </span>
      <span className="progress">
        <i style={{ left: (index * 100) / count + '%', width: 100 / count + '%' }} />
      </span>
      {pad(count)}
      <button
        aria-label={t('Previous image', '上一张')}
        onClick={() => setIndex((index + count - 1) % count)}
      >
        <ArrowLeft />
      </button>
      <button aria-label={t('Next image', '下一张')} onClick={() => setIndex((index + 1) % count)}>
        <ArrowRight />
      </button>
    </div>
  )
}

function Share({ name }) {
  const t = useText()
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState('')
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2400)
    return () => clearTimeout(timer)
  }, [copied])
  async function share() {
    const path = guestHref(localized(location.pathname, t('en', 'zh')))
    const url = new URL(path, new URL('./', window.location.href))
    if (navigator.share) {
      try {
        await navigator.share({ title: name + ' · Cloudstay', url: url.href })
        return
      } catch (e) {
        if (e.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url.href)
      setCopied(true)
    } catch {
      setManual(url.href)
    }
  }
  if (manual)
    return (
      <input
        className="manual"
        readOnly
        aria-label={t('Copy link', '复制链接')}
        value={manual}
        autoFocus
        onFocus={(e) => e.target.select()}
        onBlur={() => setManual('')}
      />
    )
  return (
    <button onClick={share} aria-live="polite">
      {copied ? (
        <>
          <Check />
          {t('Link copied', '链接已复制')}
        </>
      ) : (
        <>
          <Share2 />
          {t('Share', '分享')}
        </>
      )}
    </button>
  )
}

function useDetails(id) {
  const t = useText()
  const kitchen = [CookingPot, t('Kitchen', '厨房')]
  const lake = [Mountain, t('Lake view', '湖景')]
  const deck = [Fence, t('Deck', '露台')]
  return {
    lake: {
      captions: [
        t('Lakeside at dusk', '湖岸暮色'),
        t('Fireside in the living room', '壁炉旁的客厅'),
        t('The main bedroom', '主卧窗景'),
      ],
      amenities: [[Flame, t('Fireplace', '壁炉')], kitchen, lake, deck],
    },
    ridge: {
      captions: [
        t('Morning in the lounge', '晨光里的客厅'),
        t('Above the lake', '半山外观'),
        t('The kitchen and dining table', '开放式厨房与餐桌'),
      ],
      amenities: [lake, kitchen, [Utensils, t('Dining area', '用餐区')], deck],
    },
    pine: {
      captions: [
        t('Under the stars', '林间星夜'),
        t('A bedroom among the pines', '松林卧室'),
        t('The reading corner', '阅读角'),
      ],
      amenities: [
        [Trees, t('Forest view', '松林景观')],
        [Coffee, t('Coffee station', '咖啡角')],
        [Telescope, t('Stargazing', '庭外观星')],
        deck,
      ],
    },
  }[id]
}

export function Gallery({ id }) {
  const { captions } = useDetails(id)
  const [index, setIndex] = useState(0)
  const touch = useRef(null)
  const photos = [id, id + '-view', id + '-extra']
  function swipe(e) {
    if (!touch.current) return
    const dx = e.changedTouches[0].clientX - touch.current.clientX
    const dy = e.changedTouches[0].clientY - touch.current.clientY
    touch.current = null
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5)
      setIndex((index + (dx < 0 ? 1 : -1) + photos.length) % photos.length)
  }
  return (
    <div className="album">
      <div
        className="albumFrame"
        onTouchStart={(e) => {
          touch.current = e.touches.length === 1 ? e.touches[0] : null
        }}
        onTouchEnd={swipe}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setIndex((index + photos.length - 1) % photos.length)
          if (e.key === 'ArrowRight') setIndex((index + 1) % photos.length)
        }}
      >
        {photos.map((path, i) => (
          <img
            className={'landscape ' + path + (i === index ? ' active' : '')}
            src={image(path)}
            key={path}
            alt={captions[i]}
            aria-hidden={i !== index}
            fetchPriority={i === 0 ? 'high' : 'low'}
          />
        ))}
        <SlideControls {...{ index, setIndex, captions }} />
      </div>
      <div className="albumFoot">
        <span>{captions[index]}</span>
        <div className="thumbs">
          {photos.map((path, i) => (
            <button key={path} onClick={() => setIndex(i)} aria-pressed={index === i}>
              <img className={path} src={image(path)} alt={captions[i]} />
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export function Residence({ house, book, back }) {
  const { id, capacity, nightlyNZD, bedrooms, bathrooms } = house
  const t = useText()
  const [name, , description] = useHouses()[id]
  const { amenities } = useDetails(id)
  return (
    <>
      <div className="detailTools">
        <a {...back}>
          <ArrowLeft />
          {t('All residences', '全部住宅')}
        </a>
        <Share name={name} />
      </div>
      <div className="details">
        <Gallery id={id} />
        <div className="spec">
          <h1>{name}</h1>
          <div className="label">{t('Lake Tekapo · New Zealand', '新西兰 · 特卡波湖')}</div>
          <div className="facts">
            <span>
              <UsersRound />
              {t(capacity + ' guests', capacity + ' 位住客')}
            </span>
            <span>
              <BedDouble />
              {t(bedrooms === 1 ? '1 bedroom' : bedrooms + ' bedrooms', bedrooms + ' 间卧室')}
            </span>
            <span>
              <Bath />
              {t(bathrooms === 1 ? '1 bathroom' : bathrooms + ' bathrooms', bathrooms + ' 间卫浴')}
            </span>
          </div>
          <p>{description}</p>
          <h2>{t('Inside the house', '屋内与周边')}</h2>
          <div className="amenities">
            {amenities.map(([Icon, label]) => (
              <span key={label}>
                <Icon />
                {label}
              </span>
            ))}
          </div>
          <div className="reserve">
            <div>
              {nightlyNZD ? (
                <>
                  <b>NZD {nightlyNZD.toLocaleString('en-NZ')}</b> / {t('night', '晚')}
                </>
              ) : (
                t('View rates', '查看房价')
              )}
            </div>
            <button className="darkButton" onClick={book}>
              {t('Check availability', '查询空房')} <ArrowRight />
            </button>
          </div>
        </div>
      </div>
      <p className="notice">
        {t(
          'Concept residence. Photos, amenities and rates are examples only.',
          '概念住宅 · 图片、设施与价格均为示例。',
        )}
      </p>
    </>
  )
}

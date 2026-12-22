import { houses, residenceAt } from './houses.mjs'
import { pages } from './pages.mjs'
import { faq } from './faq.mjs'
import { reviewedOn, sources } from './guide.mjs'

// The same finite route list drives the build, the server and client navigation.
export const contentPaths = [
  '/', '/experiences', '/story', '/faq', '/privacy', '/terms',
  ...houses.map(({ id }) => '/residences/' + id),
]

export function guestPathFor(path) {
  if (path === '/' || path === '/index.html') return '/'
  return Object.hasOwn(pages, path) || residenceAt(path) ? path : '/404'
}

export const localized = (path, lang) => path + (lang === 'zh' ? '?lang=zh' : '')

export function publicOrigin(value) {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.username && !url.password &&
        url.pathname === '/' && !url.search && !url.hash) return url.origin
  } catch {
    // Unconfigured local previews must never infer a site address from the request.
  }
  return ''
}

// No environment switch can turn an illustrative listing into a real offer.
export function discoverable(path, origin, mode) {
  return mode === 'guide' && origin === 'https://cloudstay.co.nz' && path === '/experiences'
}

export function alternates(path, origin) {
  const en = origin + path
  return { en, 'zh-Hans': origin + localized(path, 'zh'), 'x-default': en }
}

function copy(path, lang) {
  const t = (en, zh) => lang === 'zh' ? zh : en
  const house = residenceAt(path)
  if (house) {
    const { bedrooms, bathrooms, capacity } = house
    const rooms = bedrooms + (bedrooms === 1 ? ' bedroom' : ' bedrooms')
    const baths = bathrooms + (bathrooms === 1 ? ' bathroom' : ' bathrooms')
    return [
      t(house.en + ' at Lake Tekapo | ' + rooms, '特卡波湖' + house.zh + '｜' + bedrooms + ' 卧室'),
      t(
        'Explore the ' + house.en + ' concept at Lake Tekapo, New Zealand. See photos, ' +
          rooms + ' and ' + baths + ' for up to ' + capacity + ' guests. Demo bookings only.',
        '查看新西兰特卡波湖' + house.zh + '的示例照片和设施。' + bedrooms + ' 间卧室、' +
          bathrooms + ' 间卫浴，最多容纳 ' + capacity + ' 人。仅供演示预订流程。',
      ),
    ]
  }
  return {
    '/': [
      t('Lake Tekapo Holiday Homes & Travel Guide', '新西兰特卡波湖度假屋与旅行指南'),
      t('Compare three example homes for two to six guests, then plan a walk around Lake Tekapo and a night under the stars. Bookings are for testing only.',
        '比较特卡波湖畔三套适合 2 至 6 人的示例度假屋，了解好牧羊人教堂、约翰山步道与夜间观星。房源仅供演示。'),
    ],
    '/experiences': [
      t('One day in Lake Tekapo | Walks & stargazing', '特卡波湖一日游｜好牧羊人教堂、约翰山徒步与观星'),
      t('Plan a day in Lake Tekapo, New Zealand. Check church visiting hours, compare Mount John walking routes and find out how to visit the observatory at night.',
        '新西兰特卡波湖一天怎么玩？查看好牧羊人教堂庭院开放时间，比较约翰山两条步道的时长和难度，了解观星条件与天文台夜间交通。'),
    ],
    '/story': [
      t('Our Lake Tekapo home collection', '特卡波湖畔住宅的故事'),
      t('Discover the idea behind Cloudstay’s whole-home retreat collection, from breakfast by the lake to evenings under the stars.',
        '从临湖餐桌到窗外星空，了解 Cloudstay 如何构想新西兰南岛特卡波湖畔的整栋度假屋体验。'),
    ],
    '/faq': [
      t('Lake Tekapo demo booking FAQs', '特卡波湖度假屋演示预订常见问题'),
      t('Compare sample home sizes and learn how the demo handles rates, booking requests, cancellations and test details.',
        '哪套示例房源适合六人？房费如何计算？了解演示预订的房态查询、申请确认、取消规则和测试资料保存方式。'),
    ],
    '/terms': [pages[path]?.[lang], t('Read the rules for sample booking requests, prices and cancellations.', '了解演示预订申请、价格、确认与取消规则。')],
    '/privacy': [pages[path]?.[lang], t('Learn which test details the demo stores and how to avoid sharing personal information.', '了解演示网站如何保存测试资料，以及哪些个人信息请勿提交。')],
    '/contact': [pages[path]?.[lang], t('Try the demo host inbox using fictional details only.', '用虚构资料体验给房东留言的流程。')],
    '/stay': [pages[path]?.[lang], t('Look up a demo request with your reference and test email address.', '用预订编号和测试邮箱查询演示申请。')],
    '/admin': ['房东后台', 'Cloudstay 演示站房东登录。'],
    '/404': [pages[path]?.[lang], t('This page could not be found.', '当前页面不存在。')],
  }[path]
}

function structuredData(path, lang, origin, url, locale, title, description, image) {
  const site = {
    '@type': 'WebSite', '@id': origin + '/#website',
    url: origin + '/', name: 'Cloudstay', inLanguage: ['en-NZ', 'zh-CN'],
  }
  const page = {
    '@type': path === '/story' ? 'AboutPage' : 'WebPage',
    '@id': url + '#page', url, name: title, description, inLanguage: locale,
    isPartOf: { '@id': site['@id'] }, image,
  }
  if (path === '/experiences') {
    page.lastReviewed = reviewedOn
    page.about = { '@type': 'Place', name: 'Lake Tekapo', containedInPlace: { '@type': 'Country', name: 'New Zealand' } }
    page.citation = sources.map(({ url }) => url)
    page.mainEntity = {
      '@type': 'Article', '@id': url + '#guide', mainEntityOfPage: { '@id': page['@id'] },
      headline: lang === 'zh' ? '特卡波湖一日游' : 'A day at Lake Tekapo',
      inLanguage: locale, image, description, citation: page.citation,
    }
  } else if (path === '/faq') {
    page['@type'] = 'FAQPage'
    page.mainEntity = faq.map((item) => ({
      '@type': 'Question', '@id': url + '#' + item.id, name: item[lang][0],
      acceptedAnswer: { '@type': 'Answer', text: item[lang][1] },
    }))
  } else if (path === '/') {
    page.mainEntity = {
      '@type': 'ItemList',
      itemListElement: houses.map((house, index) => ({
        '@type': 'ListItem', position: index + 1, name: house[lang],
        url: origin + localized('/residences/' + house.id, lang),
      })),
    }
  }
  return { '@context': 'https://schema.org', '@graph': [site, page] }
}

export function escapeHtml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

// Use one serializer on first load and after SPA navigation. Never accept raw query data.
export function pageHead(rawPath, language, base, mode) {
  const path = guestPathFor(rawPath)
  const lang = path === '/admin' || language === 'zh' ? 'zh' : 'en'
  const zh = lang === 'zh'
  const locale = zh ? 'zh-CN' : 'en-NZ'
  const origin = publicOrigin(base)
  const [heading, description] = copy(path, lang)
  const title = heading + ' · Cloudstay'
  const robots = discoverable(path, origin, mode) ? 'index,follow,max-image-preview:large' : 'noindex'
  const tags = []
  const meta = (name, text) => {
    const attr = name.startsWith('og:') ? 'property' : 'name'
    tags.push('<meta ' + attr + '="' + name + '" content="' + escapeHtml(text) + '" data-cloudstay>')
  }
  meta('description', description)
  meta('robots', robots)
  const imageId = residenceAt(path)?.id || (path === '/' ? 'lake' : pages[path]?.image)
  const cover = imageId && '/images/' + imageId + '.webp'
  if (cover) tags.push('<link rel="preload" href="' + cover + '" as="image" fetchpriority="high" data-cloudstay>')
  if (contentPaths.includes(path)) {
    meta('og:title', title)
    meta('og:description', description)
    meta('og:site_name', 'Cloudstay')
    meta('og:type', path === '/experiences' ? 'article' : 'website')
    meta('og:locale', zh ? 'zh_CN' : 'en_NZ')
    meta('og:locale:alternate', zh ? 'en_NZ' : 'zh_CN')
    meta('twitter:card', 'summary_large_image')
    meta('twitter:title', title)
    meta('twitter:description', description)
    if (origin) {
      const url = origin + localized(path, lang)
      const image = origin + cover
      tags.push('<link rel="canonical" href="' + escapeHtml(url) + '" data-cloudstay>')
      for (const [code, href] of Object.entries(alternates(path, origin))) {
        tags.push('<link rel="alternate" hreflang="' + code + '" href="' + escapeHtml(href) + '" data-cloudstay>')
      }
      meta('og:url', url)
      meta('og:image', image)
      meta('og:image:alt', heading)
      meta('twitter:image', image)
      meta('twitter:image:alt', heading)
      const graph = structuredData(path, lang, origin, url, locale, title, description, image)
      tags.push('<script type="application/ld+json" data-cloudstay>' +
        JSON.stringify(graph).replaceAll('<', '\\u003c') + '</script>')
    }
  }
  return { key: localized(path, lang), locale, title, robots, tags: tags.join('\n') }
}

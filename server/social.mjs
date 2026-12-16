import { pages } from '../pages.mjs'
import { residenceAt } from '../houses.mjs'

// Render the link card before JavaScript runs. Only use a configured public
// origin for absolute URLs, never the incoming Host or forwarded headers.
export function sharePage(html, path, query, origin = process.env.PUBLIC_ORIGIN) {
  const house = residenceAt(path)
  if (!house && !Object.hasOwn(pages, path)) path = '/'
  const zh = new URLSearchParams(query).get('lang') === 'zh'
  const lang = zh ? 'zh' : 'en'
  const entry = house || pages[path]
  const title = entry
    ? entry[lang] + ' · Cloudstay'
    : zh
      ? 'Cloudstay — 特卡波湖畔隐居'
      : 'Cloudstay — Lake Tekapo Hideaways'
  const description = house
    ? zh
      ? '新西兰特卡波湖 · ' +
        house.bedrooms +
        ' 间卧室，最多 ' +
        house.capacity +
        ' 位住客。查看照片和可订日期。'
      : 'Lake Tekapo, New Zealand · ' +
        house.bedrooms +
        (house.bedrooms === 1 ? ' bedroom' : ' bedrooms') +
        ' for up to ' +
        house.capacity +
        ' guests. Explore the house and check dates.'
    : zh
      ? '探索新西兰特卡波湖畔的独栋度假屋，查看窗景、房价及可订日期。'
      : 'Discover private holiday homes near Lake Tekapo on New Zealand’s South Island.'
  const cover = '/images/' + (house?.id || pages[path]?.image || 'lake') + '.webp'
  const tags = {
    'og:title': title,
    'og:description': description,
    'og:site_name': 'Cloudstay',
    'og:type': 'website',
    'og:locale': zh ? 'zh_CN' : 'en_NZ',
  }
  if (origin) {
    const url = new URL(origin)
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      tags['og:url'] = url.origin + path + '?lang=' + lang
      tags['og:image'] = url.origin + cover
    }
  }
  const meta = Object.entries(tags)
    .map(([key, value]) => '<meta property="' + key + '" content="' + value + '">')
    .join('\n')
  return html
    .replace('<html lang="en-NZ">', zh ? '<html lang="zh-CN">' : '<html lang="en-NZ">')
    .replace(/<title>[^<]+<\/title>/, '<title>' + title + '</title>')
    .replace(
      /<meta\s+name="description"[^>]*>/,
      '<meta name="description" content="' + description + '">',
    )
    .replace(/<link rel="preload" href="\/images\/lake\.webp" as="image"[^>]*>/, (tag) =>
      path === '/admin' ? '' : tag.replace('/images/lake.webp', cover),
    )
    .replace('</head>', meta + '\n</head>')
}

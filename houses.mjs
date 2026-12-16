export const houses = [
  {
    id: 'lake',
    capacity: 4,
    nightlyNZD: 680,
    bedrooms: 2,
    bathrooms: 1,
    en: 'Lake House',
    zh: '湖岸别墅',
  },
  {
    id: 'ridge',
    capacity: 6,
    nightlyNZD: 880,
    bedrooms: 3,
    bathrooms: 2,
    en: 'Ridge House',
    zh: '山脊别墅',
  },
  {
    id: 'pine',
    capacity: 2,
    nightlyNZD: 480,
    bedrooms: 1,
    bathrooms: 1,
    en: 'Pine Cabin',
    zh: '松林小屋',
  },
]

export function residenceAt(path) {
  return houses.find((h) => path === '/residences/' + h.id)
}

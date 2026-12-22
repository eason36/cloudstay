import { houses } from './houses.mjs'

const bySize = [...houses].sort((a, b) => a.capacity - b.capacity)

export const faq = [
  {
    id: 'demo-bookings',
    en: [
      'Can I book a real stay in Lake Tekapo through Cloudstay?',
      'No. Cloudstay is a booking demo. The homes, photos, prices and availability are examples. Even if the demo shows “Confirmed”, no accommodation is reserved and no payment is taken.',
    ],
    zh: [
      '在 Cloudstay 提交预订，能真的入住特卡波的度假屋吗？',
      '不能。Cloudstay 是预订演示网站，房源、图片、价格和房态均为示例。即使演示订单显示「已确认」，也不能凭此入住。网站不会收款。',
    ],
  },
  {
    id: 'choose-a-home',
    en: [
      'How many guests can each home accommodate?',
      bySize
        .map(({ en, bedrooms, capacity }) => {
          const rooms = bedrooms === 1 ? 'one bedroom' : bedrooms + ' bedrooms'
          return `${en} has ${rooms} and sleeps up to ${capacity}.`
        })
        .join(' ') + ' Each demo request is for the whole home.',
    ],
    zh: [
      '每套住宅有几间卧室，最多能住几人？',
      bySize
        .map(({ zh, bedrooms, capacity }) => `${zh}有 ${bedrooms} 间卧室，最多住 ${capacity} 人。`)
        .join('') + '演示预订按整套住宅计算。',
    ],
  },
  {
    id: 'availability',
    en: [
      'How do I check which homes are available?',
      'Choose check-in and check-out dates in Lake Tekapo local time. Count everyone staying, including children. The demo shows homes with enough space for your group and availability for every night.',
    ],
    zh: [
      '怎样查询整个行程都有空房的住宅？',
      '按特卡波当地时间选择入住日和退房日，再填写包括儿童在内的总人数。系统只会列出能住下所有人、且每晚都有空房的示例住宅。',
    ],
  },
  {
    id: 'rates',
    en: [
      'How is the total price calculated?',
      'Multiply the nightly rate for the whole home in New Zealand dollars (NZD) by the number of nights. Friday to Sunday counts as two nights. If the host changes the rate later, the total on your submitted demo request stays the same.',
    ],
    zh: [
      '房价按人还是按整套计算？',
      '按整套计算。演示总价等于房东设置的整套每晚房价乘以住宿晚数，以新西兰元（NZD）计。周五入住、周日退房算两晚。之后调价不影响已提交的订单。',
    ],
  },
  {
    id: 'booking-status',
    en: [
      'How do I check the status of a booking request?',
      'Save the reference shown after you submit. Open Your stay and enter that reference and the same test email address. Pending requests hold the dates in the demo while the host reviews them. No confirmation email is sent.',
    ],
    zh: [
      '提交后怎样查看预订状态？',
      '请保存提交后显示的预订编号。在「我的预订」输入编号和提交时使用的测试邮箱，即可查看状态。「待确认」的申请会在演示系统中占用相应日期，等待房东处理。系统不会发送确认邮件。',
    ],
  },
  {
    id: 'cancellation',
    en: [
      'Can I cancel or change my dates?',
      'Before the check-in date in New Zealand, you can cancel a pending or confirmed demo booking in Your stay. Cancellation releases the dates immediately and cannot be undone. To try different dates, submit a new request.',
    ],
    zh: [
      '可以取消预订或改期吗？',
      '在新西兰当地入住日之前，可在「我的预订」取消待确认或已确认的演示订单。取消后立即释放对应日期，订单无法恢复。如需改期，请另行提交申请。',
    ],
  },
  {
    id: 'test-data',
    en: [
      'What happens to my test details when I refresh the page?',
      'The server demo saves booking requests and messages across refreshes. The GitHub Pages and offline previews clear them on refresh. Use a fictional name and a test email address in every version.',
    ],
    zh: [
      '刷新页面后，测试资料还在吗？',
      '服务器版会保存预订申请和留言，刷新后仍可查询预订。GitHub Pages 静态演示版和离线版在刷新后清空记录。所有版本都请使用虚构姓名和测试邮箱。',
    ],
  },
  {
    id: 'tekapo-guide',
    en: [
      'What can I do in Lake Tekapo in one day?',
      'Walk the lakeshore in the morning, consider a Mount John walk in the afternoon and keep the evening free for stargazing. Check the weather and track notices before setting out.',
    ],
    zh: [
      '在特卡波湖玩一天，怎样安排行程？',
      '早上沿湖散步，午后视天气情况考虑去约翰山（Mount John）徒步，晚上若晴朗少云，可以安排观星。出发前先查看天气和步道公告。',
    ],
  },
]

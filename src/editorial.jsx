import { ArrowUpRight } from 'lucide-react'
import { church, reserve, reviewedOn, stargazing, summit, walkway } from '../guide.mjs'
import { image, useText } from './ui'
import './editorial.css'

function Reference({ source }) {
  const t = useText()
  return (
    <a className="journalReference" href={source.url} rel="external">
      {t(source.en, source.zh)} <ArrowUpRight size="1em" aria-hidden="true" />
    </a>
  )
}

function Experiences({ link }) {
  const t = useText()
  return (
    <>
      <div className="journalOpening">
        <div>
          <span className="label">{t('South Island · New Zealand', '新西兰南岛 · Lake Tekapo')}</span>
          <h1>
            {t('A day at ', '特卡波湖')}
            <em>{t('Lake Tekapo', '一日游')}</em>
          </h1>
        </div>
        <div className="journalPlan">
          <p>
            {t(
              'Walk from the village to the Church of the Good Shepherd in the morning. Allow three hours for the Mount John lakeshore loop. If the sky is clear, return to the lake for a stretch of stargazing before moonrise or after moonset.',
              '上午从小镇步行去好牧羊人教堂，午后留出约三小时走约翰山湖滨环线。若入夜后天晴，挑一段没有月光的时间，回到湖边看星星。',
            )}
          </p>
          <ol className="journalStops" aria-label={t('Itinerary', '行程导航')}>
            <li>
              <a {...link('/experiences', '#church')}>{t('Lakefront', '湖畔教堂')}</a>
            </li>
            <li>
              <a {...link('/experiences', '#mount-john')}>{t('Mount John', '约翰山')}</a>
            </li>
            <li>
              <a {...link('/experiences', '#stargazing')}>{t('Stargazing', '观星指南')}</a>
            </li>
          </ol>
        </div>
      </div>
      <section>
        <img
          className="journalShore"
          src={image('journal-shore')}
          fetchPriority="high"
          alt={t('A stone church on the shore of Lake Tekapo', '晨光里的特卡波湖与湖岸石砌教堂')}
        />
        <div className="journalMorning" id="church">
          <div>
            <span className="label">{t('Morning', '上午')}</span>
            <h2>{t('Church of the Good Shepherd', '湖畔的好牧羊人教堂')}</h2>
          </div>
          <div className="journalVisit">
            <p>
              {t(
                'Leave the car on the village side of the footbridge. Walk across the river to the stone church on Pioneer Drive. Halfway over the bridge, turn towards the lake to see the morning light on the mountains.',
                '把车停在人行桥靠小镇的一侧，过桥就能走到 Pioneer Drive 上的石砌教堂。走到桥中央时，朝湖面望一眼，看看晨光落在哪座山上。',
              )}
            </p>
            <p>
              {t(
                'The grounds open at 9 am and close at 8 pm during daylight saving or 5 pm the rest of the year. The church itself has limited opening hours. Photography inside is prohibited, and the fenced grounds are closed at night.',
                '教堂庭院每天上午 9 点开放，夏令时晚上 8 点关闭，其余季节下午 5 点关闭。教堂内部仅部分时段开放，室内禁止拍照，夜间请勿进入围栏内。',
              )}
            </p>
            <Reference source={church} />
          </div>
        </div>
      </section>
      <section className="journalSplit journalSummit" id="mount-john">
        <img
          src={image('journal-summit')}
          loading="lazy"
          alt={t('Golden tussock hills high above the turquoise lake', '从金色草坡俯看碧蓝的湖湾')}
        />
        <div>
          <span className="label">{t('Afternoon', '午后')}</span>
          <h2>{t('How long is the Mount John walk?', '约翰山要走多久？')}</h2>
          <p>
            {t(
              'The 8.9 km loop via the lakeshore takes about 3 hours. It’s a Grade 4 (advanced) walk. Start beside Tekapo Springs, follow the western shore, climb to the summit track and return through the trees.',
              '约翰山（Mount John）湖滨环线全长 8.9 公里，约需 3 小时，新西兰自然保护部将它列为 4 级进阶步道。从 Tekapo Springs 温泉旁出发，沿湖西岸前行，再上坡接入山顶步道，最后穿过树林返回起点。',
            )}
          </p>
          <p>
            {t(
              'Short on daylight? If the summit road is open, drive up and allow 30–45 minutes for the Summit Circuit Track from the top. Check the forecast and track notices before setting out. Leave time to get back before dark.',
              '白天时间有限？如果上山公路开放，可以先开车登顶，再走山顶小环线（Summit Circuit Track）。从山顶起步，步行约需 30 至 45 分钟。出发前查看天气和步道公告，留足天黑前下山的时间。',
            )}
          </p>
          <Reference source={walkway} />
        </div>
      </section>
      <section className="journalSplit journalStars" id="stargazing">
        <img
          src={image('stars')}
          loading="lazy"
          alt={t('The Milky Way over the Southern Alps', '南阿尔卑斯山上空的银河')}
        />
        <div>
          <span className="label">{t('After dark', '入夜')}</span>
          <h2>{t('Stargazing at Lake Tekapo', '在特卡波湖看银河')}</h2>
          <p>
            {t('Lake Tekapo lies within the ', '特卡波湖位于')}
            <a href={reserve.url} rel="external">
              {t(reserve.en, reserve.zh)}
            </a>
            {t(
              '. For a better chance of seeing the Milky Way, check the cloud forecast and local moonrise and moonset. Look for clear skies after twilight while the Moon is below the horizon.',
              '。想看银河，先查当晚的云量和当地月出、月落时间。挑一个晴夜，等天色完全暗下来、月亮还没升起或已经落下时再看。',
            )}
          </p>
          <p>
            {t(
              'In daylight, find a spot away from roads and bright lights where night access is allowed. Wrap up, put your phone away and give your eyes at least half an hour to adjust.',
              '趁天亮先选好允许夜间停留的安全地点，远离车道和强光。穿暖些，收起手机，给眼睛至少半小时适应黑暗。',
            )}
          </p>
          <Reference source={stargazing} />
          <h3>{t('Can I drive up Mount John at night?', '晚上能自驾上约翰山吗？')}</h3>
          <p>
            {t(
              'No. For an evening visit to Mount John Observatory, the Dark Sky Project Summit Experience includes a return coach from the village.',
              '不能。想夜访约翰山天文台，可以参加 Dark Sky Project 的 Summit Experience，行程包含从小镇出发的往返接驳车。',
            )}
          </p>
          <Reference source={summit} />
        </div>
      </section>
      <p className="journalReview">
        {t('Visitor information checked ', '信息核对日期　')}
        <time dateTime={reviewedOn}>
          {new Date(reviewedOn).toLocaleDateString(t('en-NZ', 'zh-CN'), {
            dateStyle: 'long',
            timeZone: 'UTC',
          })}
        </time>
        {t('. Images are AI illustrations.', '。配图为 AI 示意图。')}
      </p>
    </>
  )
}

function Story({ link }) {
  const t = useText()
  return (
    <>
      <div className="journalSplit journalStory">
        <div>
          <h1>
            {t('A home ', '在特卡波，')}<br />
            {t('in ', '')}<em>{t('Tekapo', '住下来')}</em>
          </h1>
          <p>
            {t(
              'Cloudstay imagines three private homes near Lake Tekapo on New Zealand’s South Island. Each of these sample homes began with the same question. What would the first morning feel like?',
              '我们在新西兰南岛的特卡波湖畔，构想了三栋不同的度假屋。设计每一套示例住宅时，都会想象在这里醒来的第一个早晨。',
            )}
          </p>
          <p>
            {t(
              'Where would we sit with a cup of coffee? Can we watch the mist lift from the hills while the toast browns? We look for the places where breakfast might last until lunch.',
              '端起刚煮好的咖啡，最想坐在哪儿？面包还在烤，能不能看见山间的雾一点点散开？我们喜欢这样的家，一顿早餐能慢慢吃到中午。',
            )}
          </p>
        </div>
        <img
          src={image('journal-table')}
          fetchPriority="high"
          alt={t('Coffee and fresh bread beside a window overlooking the lake', '湖景窗边的咖啡和面包')}
        />
      </div>
      <section className="journalSplit journalPrivacy">
        <img
          src={image('journal-drive')}
          loading="lazy"
          alt={t('A winding road through golden hills to a mountain lodge', '金色草坡间的小路通往山脚木屋')}
        />
        <div>
          <h2>{t('All to yourselves', '整栋房子，留给你们')}</h2>
          <p>
            {t(
              'Each Cloudstay demo booking is for a whole home. You decide when to set the table, who gets the window seat and how late to stay up looking for stars.',
              '在 Cloudstay 的预订演示里，每次选的都是一整栋。几点开饭，谁坐窗边，今晚等星星等到多晚，都由你们自己决定。',
            )}
          </p>
          <p>
            {t(
              'A long table for a family gathering or a quiet corner for two? Compare Ridge House with Pine Cabin and see how the same day might unfold in each.',
              '想找一张能坐下一家人的长桌，还是一个适合两个人安静看书的角落？看看山脊别墅和松林小屋，想象同样的一天，住在两处会有什么不同。',
            )}
          </p>
          <a className="journalLink" {...link('/faq', '#choose-a-home')}>
            {t('Compare the homes', '比较住宅')}
          </a>
        </div>
      </section>
    </>
  )
}

export function EditorialPage({ page, book, link }) {
  const t = useText()
  return (
    <div className="journalPage">
      <article id={page === '/experiences' ? 'guide' : undefined}>
        {page === '/story' ? <Story link={link} /> : <Experiences link={link} />}
      </article>
      <section className="journalCta">
        <h2>{t('Explore the sample homes', '看看示例度假屋')}</h2>
        <a className="journalLink" {...link('/', '#residences')}>
          {t('View residences', '查看住宅')}
        </a>
        <button className="darkButton" onClick={book}>
          {t('Try a booking', '体验预订')} <ArrowUpRight />
        </button>
      </section>
    </div>
  )
}

import { ArrowUpRight } from 'lucide-react'
import { image, useText } from './ui'
import './editorial.css'

function Experiences() {
  const t = useText()
  return (
    <>
      <div className="journalOpening">
        <h1>
          {t('A day in ', '特卡波的')}<em>{t('Tekapo', '一天')}</em>
        </h1>
        <p>
          {t(
            'Follow the shore, climb above the lake and look up after dark. These three self-guided stops fit into a day, or a few if you prefer to linger.',
            '从湖畔走到山顶，入夜再抬头看星星。这三段自助行程可以走上一整天，也可以分几天慢慢玩。',
          )}
        </p>
      </div>
      <section>
        <img
          className="journalShore"
          src={image('journal-shore')}
          fetchPriority="high"
          alt={t('A stone church on the shore of Lake Tekapo', '晨光里的特卡波湖与湖岸石砌教堂')}
        />
        <div className="journalMorning">
          <div>
            <span className="label">{t('Morning', '清晨')}</span>
            <h2>{t('Along the water', '沿着湖岸散步')}</h2>
          </div>
          <p>
            {t(
              'From the village, follow the lakefront path to the footbridge over the Tekapo River. Cross towards the Church of the Good Shepherd, then pause on the public path to look back across the bay. On a calm morning the mountains appear twice.',
              '从小镇沿湖边步道走到特卡波河上的人行桥。过桥后朝好牧羊人教堂走，在公共步道上停一停，回望来时的湖湾。风静的早晨，水里还能看见另一重雪山。',
            )}
          </p>
        </div>
      </section>
      <section className="journalSplit journalSummit">
        <img
          src={image('journal-summit')}
          loading="lazy"
          alt={t('Golden tussock hills high above the turquoise lake', '从金色草坡俯看碧蓝的湖湾')}
        />
        <div>
          <span className="label">{t('Afternoon', '午后')}</span>
          <h2>{t('Above the lake', '登高看湖')}</h2>
          <p>
            {t(
              'Start near Tekapo Springs and follow the signs for the Mount John Summit Track. The climb through the trees opens onto grassland, with the lake spread out below.',
              '从 Tekapo Springs 温泉附近出发，循着 Mount John Summit Track 的路标上山。穿过林间的坡道，眼前是开阔的草地，脚下的湖岸线也渐渐清晰。',
            )}
          </p>
          <p>
            {t(
              'Check track notices and the forecast first. Take water and a windproof layer, and leave time to walk back before dark. If the wind picks up, stay by the lake.',
              '出发前查看步道公告和天气，带上水与防风外套，留足天黑前下山的时间。遇到大风，就把散步留在湖边。',
            )}
          </p>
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
          <h2>{t('Southern skies', '仰望南天星河')}</h2>
          <p>
            {t(
              'Lake Tekapo is part of the Aoraki Mackenzie International Dark Sky Reserve. For a better chance of seeing the Milky Way, look for a clear night close to the new moon.',
              '特卡波湖地处奥拉基麦肯齐国际暗夜保护区。想看银河，可以选在新月前后出行，傍晚再确认当晚的云量预报。',
            )}
          </p>
          <p>
            {t(
              'Scout a safe spot in daylight, away from traffic and bright lights, where night access is allowed. Dress warmly, put your phone away and give your eyes at least 20 minutes to adjust.',
              '趁天亮选好允许夜间停留的安全地点，避开车流和灯光。穿暖些，收起手机，给双眼至少二十分钟适应黑暗。',
            )}
          </p>
        </div>
      </section>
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
              'Cloudstay brings together private homes near Lake Tekapo, on New Zealand’s South Island. When we look at a house, we imagine the first morning there.',
              'Cloudstay 汇集了新西兰南岛特卡波湖畔的独立住宅。每看一栋房子，我们都会想象在这里醒来的第一个早晨。',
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
              'Every Cloudstay booking is for a whole home. You decide when to set the table, who gets the window seat and how late to stay up looking for stars.',
              '在 Cloudstay，每次预订都是一整栋。几点开饭，谁坐窗边，今晚等星星等到多晚，都由你们自己决定。',
            )}
          </p>
          <p>
            {t(
              'A long table for a family gathering or a quiet corner for two? Tell us who’s coming and how you like to spend your days. We’ll help you choose a house.',
              '想找一张能坐下一家人的长桌，还是一个适合两个人安静看书的角落？告诉我们和谁同行、打算怎样度过这几天，我们会帮你选房。',
            )}
          </p>
          <a className="journalLink" {...link('/contact')}>{t('Contact us', '联系我们')}</a>
        </div>
      </section>
    </>
  )
}

export function EditorialPage({ page, book, link }) {
  const t = useText()
  return (
    <article className="journalPage">
      {page === '/story' ? <Story link={link} /> : <Experiences />}
      <section className="journalCta">
        <h2>{t('Find your retreat', '选一处湖畔居所')}</h2>
        <a className="journalLink" {...link('/', '#residences')}>
          {t('View residences', '查看住宅')}
        </a>
        <button className="darkButton" onClick={book}>
          {t('Book a stay', '预订住宿')} <ArrowUpRight />
        </button>
      </section>
    </article>
  )
}

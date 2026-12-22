# Cloudstay 搜索与 AI 引用设计

2026-12-22 · 演示版保留双语提示与全站禁止收录。仅指南模式用于本地验证。未提交站点地图、添加追踪代码或修改搜索平台账户。

## 先帮助旅行者做决定

第一篇可独立发布的内容是特卡波湖一日游。读者可以直接查到教堂庭院何时关闭、约翰山两条步道分别要走多久，以及夜间能否自行开车上山。房源仍是演示，所有住宿引导都放在攻略正文之外。

| 真实问题 | 页面和可引用位置 | 回答依据与下一步 |
| --- | --- | --- |
| 特卡波湖一天怎么玩？ One day in Lake Tekapo | `/experiences` 的 `#guide` | 先给出一日路线，再分上午、午后和入夜说明 |
| 好牧羊人教堂夜间开放吗？ Church of the Good Shepherd opening hours | `#church` | 分开写庭院与室内，链接[教堂参观说明](https://www.churchofthegoodshepherd.org.nz/visit) |
| 约翰山徒步要多久？ How long is the Mount John walk? | `#mount-john` | 区分湖滨环线与从山顶出发的短环线，链接[新西兰自然保护部](https://www.doc.govt.nz/parks-and-recreation/places-to-go/canterbury/places/lake-tekapo-area/things-to-do/tekapo-mt-john-walkway/) |
| 特卡波观星要避开什么？ Can I drive up Mount John at night? | `#stargazing` | 说明云量、月光和交通限制，链接[暗夜保护区](https://www.darkskyreserve.org.nz/the-reserve)、[NASA](https://science.nasa.gov/solar-system/skywatching/how-to-find-good-places-to-stargaze/) 和[运营方](https://www.darkskyproject.co.nz/plan/faqs/) |
| 六人怎么选房？ Which home sleeps six? | `/faq#choose-a-home` | 从 `houses.mjs` 生成容量与卧室信息，直达三处示例住宅。保持禁止收录 |
| 价格怎样算？提交后能入住吗？ | `/faq#rates`、`/faq#demo-bookings` | 解释计价和演示限制。价格与实时房态不进入搜索摘要或结构化报价 |

中文链接把 `?lang=zh` 放在锚点前，例如 `/experiences?lang=zh#mount-john`。英文使用无查询参数的路径。锚点供分享与定位，每种语言只保留一个规范页面。以上问题用于编辑和验证，没有假设搜索量或排名。

## 页面和抓取规则

- `npm run build` 用同一套 React 组件预渲染 9 条内容路径的中英文版本和两种错误页。Node 发送可阅读的 HTML，浏览器接管交互。查询、留言和管理表单不进预渲染文件。
- `search.mjs` 统一生成标题、摘要、规范网址、分享卡片和 JSON-LD。语言由 URL 决定，`?lang=en` 与营销参数不进入规范网址。语言互链包括 `en`、`zh-Hans`、`x-default`，遵循 [Google 多语言页面说明](https://developers.google.com/search/docs/specialty/international/localized-versions)。
- 旅行内容来自 `src/editorial.jsx`，来源和核对日期来自 `guide.mjs`。实际核对后才推进日期。问答页面和 FAQPage 共用 `faq.mjs`。每条答案也能在正文展开。结构化数据不包含示例报价、评分、客户评价、民宿坐标或订单资料。[Google 结构化数据政策](https://developers.google.com/search/docs/appearance/structured-data/sd-policies)
- 普通访客与搜索爬虫收到相同内容。`robots.txt` 留出读取 `noindex` 的通道，禁爬 API。后台鉴权继续由服务器执行。参见 [Google 的 noindex 说明](https://developers.google.com/search/docs/crawling-indexing/block-indexing)。
- AI 引用依靠能核验且可直接链接的回答。`llms.txt` 只是可选的指南目录。[Google 的 AI 搜索指南](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)说明该文件不会改善其排名。[OpenAI 爬虫文档](https://developers.openai.com/api/docs/bots)区分搜索和训练用途。本次未修改线上爬虫策略。

## 两种模式

| 项目 | 默认预览 | 仅指南，本地模拟 |
| --- | --- | --- |
| `CLOUDSTAY_SEARCH` | 留空或 `preview` | `guide`，同时要求 `PUBLIC_ORIGIN=https://cloudstay.co.nz` 和两种语言的完整构建 |
| 可收录页面 | 0 | 仅 `/experiences` 与 `/experiences?lang=zh` |
| `/sitemap.xml`、`/llms.txt` | 返回 404，避免发布空地图或示例链接 | 只列以上两个规范网址 |
| 后台、订单、API、演示住宅和示例媒体 | 禁止收录 | 禁止收录 |

GitHub Pages 和单文件版始终为演示。实际站点还有 Caddy 的全站 `X-Robots-Tag`。仅改 Node 配置无法解除网关限制。

## 验证与未来发布

在仓库根目录使用 Node.js 24.4+ 和锁定依赖。用 `npm test` 检查权限、订单与抓取边界。执行 `npm run build`、`npm run test:search`、`npm run test:browser`。最后一个命令需要 Python Playwright 和 Chromium。抓取测试仅连接本机，模拟爬虫请求，不能证明外部平台已经索引本站。

未来确认开放指南后再执行以下步骤。

1. 复核现场规则、图片使用范围和中英一致性。部署时完整带上 `dist/`（含隐藏文件 `.prerender.json`）、`server/`、`houses.mjs`、`pages.mjs`、`faq.mjs`、`guide.mjs` 及 `search.mjs`。不要把 `dist/*` 当作完整包。
2. 在预发布环境核对 HTML 与响应头。仅在获准的 Cloudstay 站点调整 Caddy 全站规则，用 Node 的逐页策略代替。核对两个公开网址均为 HTTPS 200 且没有残余 `noindex`，其余演示和私有入口继续禁止收录。检查主域跳转、地图和双语互链。发现误开放，恢复预览模式和网关禁止收录设置。
3. 确认公网结果后，再由已验证的站点账号提交地图、检查规范页与索引状态。以后接入真实住宿需另行核实真实名称、照片、地址披露权限、设施、库存、费用和取消条件。按 [Google 度假租赁接入条件](https://developers.google.com/search/docs/appearance/structured-data/vacation-rental)另行评估展示资格。

## 如何判断有效

- **搜索发现**。按语言分别记录已索引页、非品牌查询、展示、点击和点击率。将首次收录后的完整 28 天作为基线，随后与等长周期比较，注明南半球季节与假期。
- **AI 引用**。查看可用的 [Google 生成式 AI 报告](https://developers.google.com/search/blog/2026/06/gen-ai-performance-reports) 和 [Bing AI Performance](https://blogs.bing.com/webmaster/2026/2/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview/)。分开记录展示、引用和实际访问。按表中问题抽查中英文回答，记录平台、日期、引用 URL 和事实偏差。缺失数据标为未知。
- **体验与业务**。按移动端和桌面端分别跟踪真实访问第 75 百分位，目标为 LCP ≤ 2.5 秒、INP ≤ 200 毫秒、CLS ≤ 0.1，参见 [Web Vitals](https://web.dev/articles/vitals)。在真实房源且获准统计后再衡量攻略到住宅详情、查房及有效询盘的转化。排除演示请求，不采集邮箱、订单号、密钥或完整查询串。
- **选题**。优先根据实际查询和现场一手资料补充雨天路线、无车出行或家庭行程。只有能回答独立问题并有可靠出处时再拆页，避免按地名或关键词批量复制。

# Cloudstay · Lake Tekapo

新西兰特卡波湖民宿的中英文直订网站，附中文房东后台。此版本使用三套示例住宅、示例价格和 AI 概念图。请仅填写虚构资料。预订采用申请制，房东确认后可在站内查询，全程不收款，不发自动邮件，也不会占用第三方平台的库存。

![Cloudstay · Lake Tekapo Hideaways](design/preview/home.jpg)

## GitHub Pages 网页体验

`main` 包含网页源码、Node 服务端和数据库建表逻辑。`gh-pages` 仅保存可公开访问的静态演示网页、图片和短片。GitHub Pages 无法运行 Node 和 SQLite，预订、留言与后台操作均在访客自己的浏览器中模拟，刷新后清空。请勿填写真实信息。

- 可在 [Pages 设置](https://github.com/eason36/cloudstay/settings/pages) 中选择 Deploy from a branch，使用 `gh-pages` 分支的 `/ (root)`。私有仓库需支持私人仓库 Pages 的套餐。
- 启用并完成发布后，打开站点根地址即可浏览中文首页。英文入口可在根地址后加 `?lang=en`，房源详情可用 `#/residences/lake?lang=zh` 直达。
- 在 `main` 运行 `npm ci` 和 `npm run build:pages` 重新生成 `dist-pages/`。将输出目录内的文件（包括 .nojekyll）同步到 `gh-pages` 根目录，提交并推送即可更新。不要将数据库、密钥或服务器文件复制到网页分支。

## 首页影片

[中文版](https://eason36.github.io/cloudstay/) · [English](https://eason36.github.io/cloudstay/?lang=en)

首页按湖岸别墅、山脊别墅、松林小屋的顺序自动播放三段静音影片，每段 12 秒。每段播完后自动切换，第三段结束后回到第一段。影片以现有 AI 概念图为背景，加入水波、薄雾、火光或流星等动画，供演示使用。页面仅加载当前场景的影片。访客可用预订栏上方的圆形按钮暂停或播放，切换场景会保留手动暂停的选择。切换至后台标签页、滚出首屏或打开预订面板时影片暂停。

如果浏览器报告「减少动态效果」或节省流量偏好，默认显示封面，可手动播放。视频播放失败时仍能查看住宅及模拟预订。

替换素材时，使用对应的 `public/films/lake.mp4`、`ridge.mp4`、`pine.mp4` 和 `public/images/` 下的同名 WebP 封面。建议采用 H.264、yuv420p、无音轨、快速起播的 MP4，竖屏裁切时让房屋和湖面落在安全区域。重新运行 `npm run build:pages` 后将构建产物同步至发布分支。

## 离线体验

有单文件版时，下载 Cloudstay-demo.html 并在电脑浏览器中打开即可。它包含全部页面、字体、图片和影片，默认显示中文。顶部的「体验房东后台」可以切换身份，不需要管理密钥。订单、房态、价格和留言保存在当前页面内，刷新或关闭就会清空。此文件只用于试用，不能当作线上预订系统部署。

1. 在首页选择下个月 7 日至 9 日、两位住客，查询空房。初始状态下，湖岸别墅两晚合计 NZD 1,360。
2. 填写测试姓名和 `guest@example.org`，提交申请并复制以 CS- 开头的编号。点击「完成」关闭回执。
3. 切换到房东后台。在「今日总览」打开这笔待确认申请，核对金额和日期，确认预订。
4. 返回旅客端，在「我的预订」输入编号与邮箱，查看确认结果。可以打印，也可以在当地入住日之前取消。取消会释放日期。
5. 可继续体验后台的房态日历、封房、调整房源每晚价格及处理住客咨询。

## 本地服务器

使用 Node.js 24.4 或更高版本与 npm。服务端使用内置的 node:sqlite，客户端使用 React 和 Vite。

```sh
npm ci
npm test
npm run build
npm start
```

默认网址为 http://localhost:3000 。开发时可以改用 `npm run dev` 进行热更新，二者使用同一套 API。不要将开发服务器暴露到公网。自行生成离线文件可运行 `npm run demo`，或运行 `npm run demo -- /path/to/Cloudstay-demo.html` 指定输出位置。

| 路径 | 用途 |
| --- | --- |
| `/?lang=zh`、`/?lang=en` | 小红书中文入口、Instagram 英文入口。服务器版根据网址显示语言，无语言参数时显示英文 |
| `/residences/lake?lang=zh` | 湖岸别墅，可将 lake 换成 ridge 或 pine。房源独立链接只分享房源和语言，手机可滑动相册 |
| `/experiences`、`/story` | 在地体验、品牌故事。可用 `/experiences?lang=zh#stargazing` 直达观星指南 |
| `/stay` | 通过编号和邮箱查询、打印或取消预订 |
| `/contact`、`/faq` | 站内留言、常见问题 |
| `/terms`、`/privacy` | 示例预订规则、隐私说明 |
| `/admin` | 中文房东后台，仅在服务端配置管理密钥后开放数据访问 |

所有旅客页面都支持 `?lang=zh` 和 `?lang=en`。正式构建预渲染中英文正文，Node 根据规范网址生成标题、语言互链、结构化数据和分享卡片。站内切换房源保留日期和人数。浏览器不会把联系方式或预订编号加入分享 URL。早期风格提案归档在 `design/styles.html`，未打包到旅客站。提案中的 12 个参考官网链接尚未逐一联网核验。

## SEO 与 AI 搜索

[页面设计、开放条件和效果核验](design/SEO-GEO.md)记录旅行指南的资料来源和公开范围。当前演示默认禁止收录。`npm run build` 后执行 `npm run test:search`，在本地分别检查预览和仅指南模式的正文、链接、图片、站点地图与爬虫响应。测试不提交搜索平台。

## 服务器配置

以下为运行 Node 进程时的环境变量。请用服务端密钥管理或安全的本地环境注入，禁止将管理密钥写入代码、VITE_ 变量、链接或可下载文件。

| 变量 | 含义 |
| --- | --- |
| `CLOUDSTAY_ADMIN_TOKEN` | 至少 32 字符的独立随机密钥，未配置或过短会禁用后台 API。打开 /admin 后输入该密钥。客户端仅在当前页面内存中保留，刷新需要重新登录 |
| `CLOUDSTAY_DB` | 默认为 data/bookings.sqlite，首次 API 访问时建库。可设为其他持久化文件或仅供临时测试的 `:memory:` |
| `PUBLIC_ORIGIN` | 网站的 HTTPS 根地址。缺失或无效时不输出绝对链接或 JSON-LD，并保持禁止收录 |
| `CLOUDSTAY_SEARCH` | 默认 `preview`。仅在主域且两种语言的攻略均已构建时，`guide` 才允许收录旅行指南。没有开放示例房源的开关 |
| `PORT` | 服务端口，默认 3000 |
| `CLOUDSTAY_HOST` | 默认监听 `0.0.0.0`。在同一主机通过 HTTPS 网关反向代理时，设为 `127.0.0.1`，仅供本机访问 |

有本机权限的管理员还可运行下列命令。请替换测试编号，使用和服务相同的数据库文件。独立 CLI 无法访问内存模式数据库。

```sh
node server/manage.mjs list
node server/manage.mjs show CS-XXXXXXXXXXXX
node server/manage.mjs confirm CS-XXXXXXXXXXXX
node server/manage.mjs cancel CS-XXXXXXXXXXXX
```

list 只列待确认申请。show 包含姓名、邮箱和留言，请保护输出。cancel 会释放房态，取消后无法恢复。运营人员需要自行通知客人。

## 预订规则和测试

- 以 Pacific/Auckland 当地日期判断入住和取消条件，按日历夜计价。退房当日可再次入住。待确认和已确认订单都会占用库存，待确认订单不会自动过期。
- 服务端核对价格、容量和日期，使用 SQLite 事务避免重叠预订和封房冲突。调价只影响新申请，未提交的旧报价变动时需核对后再次提交。已提交申请保留原总价。
- 若提交时断网，请保留弹窗并在联网后原样重试。服务器会核对申请键，避免重复下单。关闭弹窗或刷新后会失去重试键，请先联系房东核实。
- `npm test` 在临时数据库中验证 API、订单状态、权限、并发、价格、封房、CLI 和页面分享信息。
- `npm run build` 后可运行 `npm run test:browser`。需要 Python 3、Playwright 和 Chromium。脚本启动独立服务，使用内存数据库和临时密钥。设置 `SCREENSHOTS` 指定截图目录，设置 `FLOW_ONLY=1` 只检查业务流程。

## 接入真实房源前

房源基础数据在 `houses.mjs`，图文和设施在 `src/ui.jsx`、`src/residence.jsx` 及 `public/images/`。将三套示例替换为完整的实际住宅清单，核对位置、照片、容量、设施和价格。当前后台支持每套房的统一每晚价格，未实现季节价、税费拆分或跨渠道房态同步。

正式接单前需要对接实际房态来源、收款退款和邮件通知，确定待确认订单的释放规则，核实当地条款、隐私和数据留存政策。配置 HTTPS、独立运营账号、权限和备份。当前限流基于单进程的连接来源地址，使用反向代理时应在可信网关设置适当的访客限流。完成真实域名、分享卡片和全流程验证后再移除 noindex 与演示提示。

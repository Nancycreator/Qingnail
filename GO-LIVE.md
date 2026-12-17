# Qing Nail 上线与交接

顾客页面为 https://qing-nail.nice-hippo-2646.chatgpt.site/ ，商家入口为 https://qing-nail.nice-hippo-2646.chatgpt.site/?merchant=1 。意大利语、简体中文和英语可手动选择，系统语言无法匹配时优先使用意大利语。

## 店主登录

1. 将本机的商家登录文件仅交给店主。店主通过登录邮箱和初始密码进入商家中心，首次登录需设置至少 12 个字符的新密码。店主可以通过后台顶部的“修改密码”再次更改，其他设备会被登出。请在更改后删除初始密码文件。登录邮箱与对外联系邮箱分开，旧激活码已停用。其他店通过“新商家注册”独立建店。外部站自 E-008 起支持一次性恢复码，邮件找回需单独配置，见 docs/EXTERNAL.md。
2. 核对 [店铺官网](https://www.qingnail.com/) 所列地址、电话、营业时间、Jessica、Giulia、Angela 三位员工。排班和除明确标注的按摩外的时长均为估算。可在员工排班中按项目改分钟数，留空采用默认值，0 表示不接此项。修改排班前请检查已有预约，变更不会自动改约。
3. 后台价目表包含 32 项。原有 8 项询价服务按最低价直接预约，顾客到店后、服务开始前与商家当面确认最终价格和加项。后台用“计价方式”选择固定价或起价，起价可填写高于最低价的区间上限。足部深度护理按原文“€25 + 3?”暂定 €25 起，不自动加收 €3，开放真实预约前请核实。另有一行只看到 €35 改 €38 而未看到项目名称，未录入。装饰 €1 起和卸半永久加护理后加普通甲油 €2 已做提示。若这两项变更，需同步修改页面提示。
4. 新价目表用正面、清晰、无反光照片，选择语言与栏数，旋转到文字朝上。识别后检查原文、行数、货币、小数点、分类和时长。可直接修正文本重新提取。导入为追加操作，避免重复导入初始 32 项。勾选确认后进入草稿，点“保存并发布”才会生效。AI 图片为示意图。
5. 补全商家法定名称、税号、邮箱、隐私声明，核实身份与退款流程。顾客私密查询码需要保存，凭码可查询和取消。试约记录不会占用正式名额，不保存顾客联系方式，会在后续请求中清理满 7 天的试约。

## 先申请、后付定金

1. 顾客在确认页同意条款并提交申请，状态为「等待商家审批」，此时保留时段，不扣款。试约时请使用自己的试约店，不输入真实联系方式。在另一个窗口打开商家中心，按预约号、时间和员工核对。
2. 商家进入「预约管理」，待审批订单优先显示。选择「同意申请」或「拒绝申请」后再确认。在「店铺设置 → 预约审批」可以更改默认 12 小时的时限（1–72 整小时）或开启自动通过。只影响新申请。
3. 同意后，顾客在「我的预约」查看状态和付款截止时间。试约只提供「模拟支付定金」。最迟在同意后 2 小时或预约开始前付款，取较早时间。临近到店的实际审批期限也会缩短，正式模式为 Checkout 留出至少 31 分钟。审批拒绝、顾客撤销未付申请或任一阶段超时即释放名额。
4. 付款后双方看到预约确认。商家完成服务时核对到店尾款，起价单输入当面商定的最终总价。系统只记录结算总价、抵扣定金并显示尾款，不会在线扣尾款。例如 €53 × 25% = €13.25，定金 €15。最终总价若为 €53，现场收 €38，若为 €60 则收 €45。

## 正式邮件与超时通知（试约关闭）

- 服务器配置 RESEND_API_KEY、QING_MAIL_FROM、QING_PUBLIC_ORIGIN（HTTPS 域名，不带结尾斜杠）、独立的 QING_LINK_SECRET 与 QING_JOB_SECRET（各自至少 32 个随机字符）。确认发件域名、商家登录邮箱及测试收件箱，禁止跟踪审批链接或记录查询参数。未配置时无法在商家端启用真实预约。
- 正式模式向商家登录邮箱发送限时签名链接，打开仅显示确认页，提交后单次生效。批准后发送 Checkout 链接。拒绝、超时也通知顾客。付款确认后，顾客和未连接 Google 的商家收到 .ics 附件及 Google 日历添加链接。已连接的商家改收预约详情，避免重复导入。日历不自动带手机、邮箱或操作凭据，顾客备注将显示在事件中。顾客手动添加的日历不会自动更新。
- 正式环境须由受信任的定时任务每分钟 POST /api/jobs，在 Authorization 请求头中传递 Bearer 加空格和 QING_JOB_SECRET。任务登记超时并重试待发邮件，每批最多 12 单，需监控邮件积压和投递结果。时段释放和过期保护直接按服务端时钟判断，不依赖任务运行。试约站未接外部调度或真实发信。
- 上线前以测试账户验证真实集成、失败重试与对账。当前仅本地模拟 Stripe 和 Resend。若用户在已打开的支付页与取消同时操作，系统尝试关闭支付页，迟到款按退款流程处理。

## Google 日历自动同步（C-002）

### 店铺操作

1. 在「商家中心 → 店铺设置 → Google Calendar」连接商家的 Google 账号。使用该账号的主日历，授权后自动补同步未来已付定金的正式订单。试约、申请待审、未付订单和迟到退款不会创建事件。
2. 顾客付定金且 Stripe 签名回调核验成功后，系统创建私密事件。内容有店名、美甲师、罗马时间、地点、服务、总价、已付定金、备注和需商家登录的详情链接。不会填写顾客电话、邮箱或订单操作码。请勿在备注中记录敏感信息。
3. 在「预约管理」打开未开始的已确认预约，点「改期」，与顾客确认新时间后提交。系统复核原美甲师的当日排班、服务能力、休假、提前量和冲突，再更新原预约和原事件。已付金额不变。顾客刷新「我的预约」即可看到新时间。商家取消并退款、顾客取消或撤回都会移除商家日历中的事件，即使退款仍在处理。
4. 同步仅从预约系统到商家主日历。请在预约系统中操作。手动修改 Google 事件不会反向改约，Google 其他事件也不会封锁店铺空档。已有手动导入的副本仍需自行核对。
5. 日历不可用时订单仍有效。店铺设置会显示待同步数量，可点「立即同步」。授权失效后请重新连接原 Google 账号。断开后服务器移除授权令牌，已有事件保留，重连后继续同步。撤销失败时请到 Google 账号设置核查第三方授权。

### 部署配置

1. 为部署环境开通 Google Calendar API，并创建 Web 服务器 OAuth 客户端，配置授权屏幕和测试用户。请求 openid 以识别重连账号，并使用 calendar.events.owned 维护商家拥有的日历事件。本应用只操作 primary 下带本店订单标记的事件。参见 [Google 授权流程](https://developers.google.com/identity/protocols/oauth2/web-server) 和 [Calendar 权限](https://developers.google.com/workspace/calendar/api/auth)。
2. 重定向 URI 必须等于 QING_PUBLIC_ORIGIN 后接 /api/google/callback。当前试约域名对应 https://qing-nail.nice-hippo-2646.chatgpt.site/api/google/callback 。正式域名请另设客户端与回调地址，按 Google 要求确认域名及授权审核。不要在访问日志记录回调查询参数。
3. 仅在服务器配置 GOOGLE_CLIENT_ID、GOOGLE_CLIENT_SECRET、QING_PUBLIC_ORIGIN 和 QING_CALENDAR_KEY。后者为独立的 32 字节安全随机数的 Base64 编码。它保护数据库中的刷新令牌，应独立备份。切换密钥前先完成重加密或安排断开重连。配置后重新部署。不要将密钥、令牌、真实授权链接写入 GitHub 或公开工单。
4. 付款、改期、取消立即尝试同步。为失败重试配置上一节的 QING_JOB_SECRET 和定时 POST /api/jobs，每分钟运行一次，每次至多处理 6 个日历变更。同步失败时按 1–60 分钟间隔退避，授权失效会暂停。即使连接未配置，试约站仍可演示改期。上线前用独立测试商家和测试日历验证真实回调、断网恢复、事件权限及撤销。
5. 依序执行 0003_google_calendar.sql，新建 calendar_links 和 calendar_events，不更改原订单列。回退前暂停任务，断开授权并核对未同步预约。保留新增表及加密密钥以便恢复，旧版本不会继续自动同步。

## Stripe

在 Sites 服务器密钥设置中配置 STRIPE_SECRET_KEY 和 STRIPE_WEBHOOK_SECRET。Qing Nail 的 Stripe 事件目的地为 https://qing-nail.nice-hippo-2646.chatgpt.site/api/stripe?shop=qing-nail 。其他店使用自己后台列出的独立变量和 URL，不能共用店主的 Stripe 账户。切勿把密钥放到商家资料、浏览器代码或聊天中。更新服务器密钥后须重新部署。

1. 先用 Stripe 测试环境核对 Checkout 和退款。订阅 checkout.session.completed、checkout.session.expired、refund.updated。上线前停用测试，确认旧测试单全部处理完毕，再切换对应实际账户的两项密钥并通过后台启用。不要在公开环境用测试账户接真实预约。
2. 服务端以欧分计价，固定价加各项目最低价后按合计金额的 25% 向上取至 €5 的倍数，最高不超过合计。仅审批通过后创建限时付款页。经签名回调核对订单号、付款状态、币种和金额后才确认。超时后收到的付款进入退款。付款成功返回页会定时检查状态。
3. 取消时按 Europe/Rome 对应的实际时刻计算。提前至少 24 小时或适用的线上撤回进入原路退款。退款失败或挂起时，后台显示处理中，核实 Stripe 后可重试。逾期或爽约需人工审核。商家违约如需另付一倍定金，要另行安排。服务完成后及时在后台标记完成。
4. 上线前让意大利专业人士审核合同、撤回权、个人数据保留、支付和通知义务。页面提供回执和打印，试约模式不发邮件或短信。另行安排向客户提供合同、撤回确认和所需的持久介质通知。正式订单未配置自动删除，需根据审核后的保留期限制定清理流程。

[Stripe Checkout](https://docs.stripe.com/api/checkout/sessions/create) · [Webhook](https://docs.stripe.com/webhooks) · [退款](https://docs.stripe.com/api/refunds/create)

## 技术说明

应用使用 Vinext、Cloudflare Workers 和 D1。环境初始化见 README.md，数据库结构按 drizzle/meta/_journal.json 顺序迁移。开发预览启动后，可在独立的本地 D1 运行 node scripts/booking-test.mjs。新增迁移 0002_approval 仅为 bookings 添加两个可空字段 checkout 和 mail。该测试会生成模拟预约。生产环境切勿用本机测试身份。服务器首次配置通过私密环境变量 QING_INITIAL_LOGIN 提供登录邮箱与随机加盐的 scrypt 校验值。D1 的 merchants 表保存登录信息，merchant_sessions 存放有效期 12 小时的会话摘要。首次设置后不会覆盖密码。商家后台不依赖 ChatGPT 账号。

流程参考 [Booksy](https://support.booksy.com/hc/en-us/articles/21028092250258-How-do-I-customize-my-service-settings)、[Fresha](https://www.fresha.com/en-GB/help-center/knowledge-base/payments/101660-set-up-payment-policies) 和 [Easy!Appointments](https://github.com/alextselegidis/easyappointments)。本网站独立实现。浏览器内 OCR 使用 [Tesseract.js](https://github.com/naptha/tesseract.js) 的 LSTM 模型，字体采用 DM Sans 和 Cormorant Garamond。对应许可证放在 public 下。

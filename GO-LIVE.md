# Qing Nail 上线与交接

顾客页面为 https://qing-nail.nice-hippo-2646.chatgpt.site/ ，商家入口为 https://qing-nail.nice-hippo-2646.chatgpt.site/?merchant=1 。意大利语、简体中文和英语可手动选择，系统语言无法匹配时优先使用意大利语。

## 店主登录

1. 将本机的商家登录文件仅交给店主。店主通过登录邮箱和初始密码进入商家中心，首次登录需设置至少 12 个字符的新密码。店主可以通过后台顶部的“修改密码”再次更改，其他设备会被登出。请在更改后删除初始密码文件。登录邮箱与对外联系邮箱分开，旧激活码已停用。其他店通过“新商家注册”独立建店。当前未配置邮件找回服务。
2. 核对 [店铺官网](https://www.qingnail.com/) 所列地址、电话、营业时间、Jessica、Giulia、Angela 三位员工。排班和除明确标注的按摩外的时长均为估算。可在员工排班中按项目改分钟数，留空采用默认值，0 表示不接此项。修改排班前请检查已有预约，变更不会自动改约。
3. 后台价目表包含 32 项。原有 8 项询价服务按最低价直接预约，顾客到店后、服务开始前与商家当面确认最终价格和加项。后台用“计价方式”选择固定价或起价，起价可填写高于最低价的区间上限。足部深度护理按原文“€25 + 3?”暂定 €25 起，不自动加收 €3，开放真实预约前请核实。另有一行只看到 €35 改 €38 而未看到项目名称，未录入。装饰 €1 起和卸半永久加护理后加普通甲油 €2 已做提示。若这两项变更，需同步修改页面提示。
4. 新价目表用正面、清晰、无反光照片，选择语言与栏数，旋转到文字朝上。识别后检查原文、行数、货币、小数点、分类和时长。可直接修正文本重新提取。导入为追加操作，避免重复导入初始 32 项。勾选确认后进入草稿，点“保存并发布”才会生效。AI 图片为示意图。
5. 补全商家法定名称、税号、邮箱、隐私声明，核实身份与退款流程。顾客私密查询码需要保存，凭码可查询和取消。试约记录不会占用正式名额，不保存顾客联系方式，会在后续请求中清理满 7 天的试约。

## Stripe

在 Sites 服务器密钥设置中配置 STRIPE_SECRET_KEY 和 STRIPE_WEBHOOK_SECRET。Qing Nail 的 Stripe 事件目的地为 https://qing-nail.nice-hippo-2646.chatgpt.site/api/stripe?shop=qing-nail 。其他店使用自己后台列出的独立变量和 URL，不能共用店主的 Stripe 账户。切勿把密钥放到商家资料、浏览器代码或聊天中。更新服务器密钥后须重新部署。

1. 先用 Stripe 测试环境核对 Checkout 和退款。订阅 checkout.session.completed、checkout.session.expired、refund.updated。上线前停用测试，确认旧测试单全部处理完毕，再切换对应实际账户的两项密钥并通过后台启用。不要在公开环境用测试账户接真实预约。
2. 服务端以欧分计价，固定价加各项目最低价后按合计金额的 25% 计算定金，四舍五入到分。仅收卡，付款页约 31 分钟失效，名额最多保留 32 分钟。经签名回调核对订单号、付款状态、币种和金额后才确认。超时后收到的付款进入退款。付款成功返回页会定时检查状态。
3. 取消时按 Europe/Rome 对应的实际时刻计算。提前至少 24 小时或适用的线上撤回进入原路退款。退款失败或挂起时，后台显示处理中，核实 Stripe 后可重试。逾期或爽约需人工审核。商家违约如需另付一倍定金，要另行安排。服务完成后及时在后台标记完成。
4. 上线前让意大利专业人士审核合同、撤回权、个人数据保留、支付和通知义务。页面提供回执和打印，无自动邮件或短信。另行安排向客户提供合同、撤回确认和所需的持久介质通知。正式订单未配置自动删除，需根据审核后的保留期限制定清理流程。

[Stripe Checkout](https://docs.stripe.com/api/checkout/sessions/create) · [Webhook](https://docs.stripe.com/webhooks) · [退款](https://docs.stripe.com/api/refunds/create)

## 技术说明

应用使用 Vinext、Cloudflare Workers 和 D1。环境初始化见 README.md，数据库结构按 drizzle/meta/_journal.json 顺序迁移。开发预览启动后，可在独立的本地 D1 运行 node scripts/booking-test.mjs。该测试会生成模拟预约。生产环境切勿用本机测试身份。服务器首次配置通过私密环境变量 QING_INITIAL_LOGIN 提供登录邮箱与随机加盐的 scrypt 校验值。D1 的 merchants 表保存登录信息，merchant_sessions 存放有效期 12 小时的会话摘要。首次设置后不会覆盖密码。商家后台不依赖 ChatGPT 账号。

流程参考 [Booksy](https://support.booksy.com/hc/en-us/articles/21028092250258-How-do-I-customize-my-service-settings)、[Fresha](https://www.fresha.com/en-GB/help-center/knowledge-base/payments/101660-set-up-payment-policies) 和 [Easy!Appointments](https://github.com/alextselegidis/easyappointments)。本网站独立实现。浏览器内 OCR 使用 [Tesseract.js](https://github.com/naptha/tesseract.js) 的 LSTM 模型，字体采用 DM Sans 和 Cormorant Garamond。对应许可证放在 public 下。

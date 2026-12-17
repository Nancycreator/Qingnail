# E-001 独立 Cloudflare 试约站

本分支从审批和日历版本继续开发。外部站采用独立的 Worker、静态资源和 D1，顾客无需 OpenAI 账号。原 Sites、现有官网、DNS、商家账号及预约均不自动迁移。未连接支付与发信服务时保留试约。请勿复制生产数据库或初始密码到 GitHub。

## 顾客账号

- 顾客可在首页、我的预约或联系信息步骤进入登录和注册。邮箱会规范化为小写，密码 12–128 个字符，服务器存储独立随机盐和 scrypt 校验值。顾客与商家分开登录。登录凭据保存在 Secure、HttpOnly、SameSite=Lax 的独立 Cookie 中，14 天到期。退出后该会话立即撤销。
- 登录期间提交的新预约保存账号 ID。我的预约显示最近 100 笔记录，可跨设备查询、支付和取消。账号订单只能由对应账号操作，不在浏览器保存其查询码。游客保留原私密查询码，不能按邮箱自动认领旧订单。试约记录仍会按原规则清理。
- 未配置发信服务时邮箱是试约登录名，不校验邮箱归属，邮件找回不可用。试约单不保存真实联系方式，注册会保存账号邮箱。正式推广前应启用并实测验证和找回、隐私声明、账号删除与保留期，并评估防滥用措施。

## 隔离检查

在仓库根目录使用 Node 24 和锁定依赖。测试只在本机临时数据库中执行。

```sh
npm ci
npm run build
npm run test:isolated
node scripts/external.mjs check
node scripts/external.mjs preview
```

check 执行 Wrangler dry-run。preview 从编译产物启动独立本机预览，端口 5174，并按顺序对 .wrangler/external-preview 应用迁移。测试入口 scripts/customer.test.mjs 覆盖注册、重复邮箱、错误密码、跨会话查询、账号越权、商家隔离、游客兼容和退出。

## 独立环境发布

先在指定 Cloudflare 账号中核对已有 Worker 与数据库名称。以下示例仅用于全新的独立站。如果重名，请在新环境使用独立的 QING_WORKER_NAME 并相应调整数据库名，不覆盖现有服务。

```sh
npx wrangler login --scopes account:read user:read workers_scripts:write d1:write
npx wrangler whoami
npx wrangler d1 create qingnail-booking-eu --jurisdiction eu
# 将创建结果的 UUID 存入当前终端的 QING_D1_ID 后执行
node scripts/external.mjs migrate
node scripts/external.mjs deploy
```

- 使用 [D1 欧盟辖区](https://developers.cloudflare.com/d1/configuration/data-location/) 和 [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)，不接管现有域名。用部署返回地址验证 HTTPS、静态资源、访客浏览、顾客与商家入口。应在隔离环境按实际 [Workers 资源限额](https://developers.cloudflare.com/workers/platform/limits/) 验证 scrypt 的 CPU 用量，不自动升级付费套餐。
- 初始主店账号需由站点所有者单独配置 QING_INITIAL_LOGIN。普通商家注册只创建自己的店。不要复用原站的私钥、会话或数据库。初始排班取自 app/seed.ts，正式上线前核对。Stripe、Google、Resend 等需要按外部域名单独配置，见 GO-LIVE.md。
- 迁移 0004_customer_accounts 新建 customers、customer_sessions，并给 bookings 增加可空的 customer 和索引。回退前保留备份，暂停新账号及下单，优先向前修复。旧版本无法通过账号操作关联订单。勿删除已有表或将旧有 Sites 数据导入本库。

## E-003 顾客邮箱验证与密码找回

先应用 0005_customer_links。外部站没有发信配置时保留原试约登录，忘记密码入口说明暂未开通。启用时在该 Worker 的私有设置中配置 RESEND_API_KEY、QING_MAIL_FROM（已验证域名的发件地址）、QING_PUBLIC_ORIGIN（本网站 HTTPS 来源，不带路径或尾斜杠）。三者就绪后自动启用，独立于预约通知和支付。不要把密钥写入 GitHub。请先在隔离环境验证实际收件、发件域及链接，再切换公开站。启用后请勿移除配置以免恢复无验证注册。

- 新注册先验证邮箱，60 分钟内设置密码。旧试约账号仍保留原 ID 和关联预约，启用后须通过邮箱重新设置密码再登录。切换前请审查未验证的试约数据，不要导入真实顾客信息。
- 忘记密码链接有效 30 分钟。打开页面不会消耗链接，提交成功后撤销同一账号所有会话和所有未使用链接。限流按来源与邮箱执行，数据库只保存令牌摘要。找回请求返回统一提示，投递故障请核查 Resend 后台。
- 本次只覆盖顾客账号。商家登录不变。测试使用 Miniflare 模拟 Resend，不会向真实邮箱发信。回退保留新增列和表，回退应用版本会恢复试约注册，正式开启验证后不应直接回退。

## E-004 免费短网址

Pages 项目 booking-nail 直接上传一个入口包。现有 Worker 继续负责前端、接口和 D1，发布应用更新时仍只需更新原 Worker。没有复制数据库、密钥或凭证。新网址需要重新登录，原游客预约请在原浏览器的旧网址打开。启用真实邮件、第三方回调之前统一核对公开来源、Cookie 和回调地址。

仅当更换上游或更新入口时，设置本机环境变量 QING_WORKER_ORIGIN 为现有受信任的 HTTPS Worker 来源，无路径和尾斜杠。运行 node scripts/pages-entry.mjs，再把 .sites-runtime/qing-pages.zip 作为生产部署上传到该 Pages 项目。不要上传工作目录。入口支持可选的 SALON 服务绑定，默认向固定 Worker 转发并验证写入请求的来源。正式放量前核对跨站转发下的 IP 限流，优先使用原生服务绑定。异常时用原 Workers 网址，按需恢复上一 Worker 版本，无须回退 D1。

## E-008 商家密码找回

先应用 0006_merchant_recovery，再发布 Worker。新增 merchants.recovery_hash 和 merchant_links，无需迁移既有密码。邮件配置复用 E-003，正式使用前应核对发件人、上线域名和实际投递。启用该配置也会影响顾客邮箱验证。

注册商家、首登设密、修改或重置密码会显示一次新恢复码。仅交给账号本人保存。未设置恢复码的老账号可先登录后修改密码。已遗失密码且没有恢复码、发信也未启用时，须联系管理员核验身份。不得用公开店铺信息代替身份验证。未完成首登的账号使用私下交付的初始密码登录并换密。

回退应用时保留新表与字段。旧版修改密码不会更新恢复码，重新上线前应作废回退期间改密账号的旧码。不得在公开仓库、工单、聊天或测试日志中记录登录文件、恢复码或重置链接。

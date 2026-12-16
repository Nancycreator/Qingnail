# E-001 独立 Cloudflare 试约站

本分支从审批和日历版本继续开发。外部站采用独立的 Worker、静态资源和 D1，顾客无需 OpenAI 账号。原 Sites、现有官网、DNS、商家账号及预约均不自动迁移。未连接支付与发信服务时保留试约。请勿复制生产数据库或初始密码到 GitHub。

## 顾客账号

- 顾客可在首页、我的预约或联系信息步骤进入登录和注册。邮箱会规范化为小写，密码 12–128 个字符，服务器存储独立随机盐和 scrypt 校验值。顾客与商家分开登录。登录凭据保存在 Secure、HttpOnly、SameSite=Lax 的独立 Cookie 中，14 天到期。退出后该会话立即撤销。
- 登录期间提交的新预约保存账号 ID。我的预约显示最近 100 笔记录，可跨设备查询、支付和取消。账号订单只能由对应账号操作，不在浏览器保存其查询码。游客保留原私密查询码，不能按邮箱自动认领旧订单。试约记录仍会按原规则清理。
- 目前邮箱是登录名，未验证邮箱归属，暂不支持邮件找回密码。试约单不保存真实联系方式，注册会保存账号邮箱。正式推广前应配置验证和找回、隐私声明、账号删除与保留期，并评估防滥用措施。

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

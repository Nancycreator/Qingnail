# Qing Nail · 美甲预约系统

**[打开 Booking Nail 简版试约站](https://booking-nail.pages.dev/) · [商家中心](https://booking-nail.pages.dev/?merchant=1)**

**E-009 · [试用顾客档案](https://booking-nail.pages.dev/?merchant=1&preview=clients)**。登录后打开「顾客档案」，可按姓名或手机号查询，查看每次预约、已完成的消费和常选项目，再为顾客代约。示例可搜索 Sofia 或 7633，使用虚构数据，刷新清空。

顾客选服务和开放时段，勾选条款后直接付定金。试约站只模拟支付，不收款、不生成真实预约。正式模式仅在 Stripe 回调校验通过后确认。需要人工审批的商家可在「店铺设置 → 预约审批」关闭直付。已提交的申请沿用原流程。

E-008 · [商家登录](https://booking-nail.pages.dev/?merchant=1) 支持「忘记密码」。首次设置、修改和重置密码后请保存新的一次性恢复码。未启用发信时，使用登录邮箱和恢复码重置。既有商家可登录后修改密码领取恢复码。

商家登录后进入「预约管理 → 日历」，按日查看全店或按周查看单个美甲师。点击可用空档，选择到店或电话，填写称呼并选择服务。保存后直接确认，到店付款。手动预约不收线上定金。

[试用周视图与手动添加](https://booking-nail.pages.dev/?merchant=1&preview=calendar&view=week) · [试用日视图](https://booking-nail.pages.dev/?merchant=1&preview=calendar) · 示例仅含虚构预约，刷新清空。登录后的试约店铺可保存试约，请使用虚构称呼，不录入真实客户资料。

[下载本版源码 ZIP](https://github.com/Nancycreator/Qingnail/archive/refs/heads/codex/e009-clients-checkout.zip) · [本版交接记录](docs/HANDOFF.md#e-009-顾客档案和直接付定金)

[外部站部署与账号说明](docs/EXTERNAL.md) · 此分支新增独立 Cloudflare 部署配置。下面的链接指向原 Sites 第 6 版。

[顾客试约](https://qing-nail.nice-hippo-2646.chatgpt.site/) · [商家中心](https://qing-nail.nice-hippo-2646.chatgpt.site/?merchant=1) · [E-001 源码 ZIP](https://github.com/Nancycreator/Qingnail/archive/refs/heads/codex/e001-external-email.zip)

这是意大利 Rovigo 的美甲预约项目。第 5 版支持先提交申请占位，商家同意后由顾客模拟支付定金，再确认预约。€53 的订单定金为 €15，到店抵扣后还需支付 €38。顾客可按最低价直接预约起价与区间价项目，到店后当面确认最终价格，也可选员工和时间，商家可维护价目表和独立排班。第 6 版新增商家改期和 Google 主日历自动同步。线上试约不会真实扣款、发信或写入 Google 日历。连接配置与验收步骤见 [运维说明](GO-LIVE.md)。仓库是独立的协作副本，没有绑定线上数据库，也没有自动部署。

## Work Agent 从这里开始

|文件|用途|
|---|---|
|[总体交接报告](docs/HANDOFF.md)|已完成工作、实际架构、数据边界、B-001 证据和风险|
|[开发计划与验收标准](docs/PLAN.md)|正式站、审批、付款、通知和日历的任务拆分|
|[协作约定](AGENTS.md)|分工、共享文件、分支和 PR 规则|
|[试约站运维说明](GO-LIVE.md)|当前商家配置、价格核对和支付接口限制|
|[原模板说明](docs/SITES-STARTER.md)|Sites 环境、构建和本地 D1 参考，示例迁移名以本仓库为准|

建议把下面的任务交给已连接本仓库的 Work Agent。

> 阅读 Nancycreator/Qingnail 的 README.md、AGENTS.md、docs/HANDOFF.md 和 docs/PLAN.md。核对 main 及未合并 PR，检查 codex/e001-external-email 相对 codex/c002-google-calendar 的变更，运行全部隔离测试。审查顾客会话、跨账号预约权限、独立站配置与迁移回退，再安排 M-001 和正式集成验收。每项任务独立分支、附测试证据并提交草稿 PR。保留试约模式，不操作生产数据或真实付款。

## 本地启动

建议 Node.js 24 和 npm。克隆或解压后进入含 package.json 的根目录。无需商家密码、线上数据库或 Stripe 密钥。图片、字体、OCR 文件已附带，依赖由锁文件安装。

```sh
git clone -b codex/e001-external-email https://github.com/Nancycreator/Qingnail.git
cd Qingnail
npm ci
npm run build
npm run test:isolated
```

隔离测试在临时 D1 写入模拟商家和订单，使用随机本机端口。每次测试使用新库，避免重复运行触发限流。

如需交互开发，在新克隆中执行以下命令。五条迁移只对同一个空库执行一次。

```sh
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_oval_ricochet.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_brief_junta.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0002_approval.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0003_google_calendar.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0004_customer_accounts.sql
npm run dev -- --host 127.0.0.1
```

访问 http://127.0.0.1:5173/ 。在 /?merchant=1 注册本地测试商家，新增定价服务后从店铺分享链接试约。默认店铺读取 app/seed.ts，和线上保存的排班可能不同。复现 Giulia 的案例请看交接报告。

## 发布与许可

公开快照移除了原 Sites 项目标识，保留本地 D1 绑定。GitHub 的提交不会自动更改试约站。不要把本机登录文件、商家或顾客数据上传到仓库。公开可读与写权限分开，协作者需有 GitHub 授予的写权限。

项目所有者尚未指定整体开源许可证。第三方字体、OCR、样式和插件保留各自的许可证及声明。品牌、图片和经营资料的使用范围需另行确认。

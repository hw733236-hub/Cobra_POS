# 注意事项

- 每次改动完成后，都必须创建一个对应的 Git Commit，以便后续追踪和回滚。
- 每次改动后，都必须编写或更新相关测试，并在交付给用户前，确保所有测试和验证全部通过。

# 工程约定

- 仓库结构：`server/` 后端（NestJS + Prisma + MySQL8）；`web/` 前端（Vue3 + Vite + Vant4 + TS + Pinia + Vue Router + Axios）。
- 界面语言为英文；金额统一使用 MMK 最小货币单位（整数 fen），全程禁止浮点。
- 接口统一前缀 `/api`，统一返回 `{ code, message, data }`（`code=0` 表示成功）。
- 权限校验以服务端为准，前端仅做展示控制。
- 并发保障：订单号唯一 + 库存扣减走服务端事务与行锁；离线订单以 `client_order_no` 幂等去重。
- 部署环境：单门店、本地内网部署；PWA / 摄像头 / 蓝牙需内网 HTTPS。
- 离线能力：`vite-plugin-pwa` 生成 Service Worker（HTTPS 或 localhost 生效），IndexedDB 保存目录 / 收款渠道快照与 `pending_orders` 队列；前端单测 `cd web && npm test`（Vitest + fake-indexeddb）。
- 已知环境适配：本机 Windows Application Control 策略会拦截 Rollup 原生命令，`web` 暂以 `rollup` 的 WASM 别名（`npm:@rollup/wasm-node`）替代，普通环境亦可正常工作。
- Prisma 迁移：`server/prisma/migrations/0_init` 为初始迁移，`1_add_foreign_keys` 补齐 12 条外键（幂等，约束已存在时跳过）；本地库 `cobra_pos` 已执行迁移并灌入种子数据，新增迁移后执行 `npx prisma migrate deploy` 与 `npm run prisma:seed`。
- 本机 MySQL 端口冲突：WAMP MySQL 8.4.7（`D:\wamp64`）与 Laragon MySQL（`C:\laragon`）均配置 3306，`laragon.exe` 会自动拉起其 MySQL 抢占端口。当前 `cobra_pos` 位于 Laragon 实例（`C:/laragon/data/mysql-8`）；如需改回 WAMP，先停止 Laragon 的 MySQL 再启动 `wampmysqld64`（需管理员），并执行 `npx prisma migrate deploy`。

# 里程碑进度

| 优先级 | 里程碑 | 状态 |
| --- | --- | --- |
| P0-0 | 工程脚手架（前后端） | ✅ 已完成 |
| P0-1 | 数据模型 + 初始迁移 | ✅ 已完成 |
| P0-2 | 认证 / 登录当班 / 员工管理 | ✅ 已完成 |
| P0-3 | 商品与分类（含图片） | ✅ 已完成 |
| P0-4 | 收银台（浏览 / 加购 / 扫码） | ✅ 已完成 |
| P0-5 | 结算与收款（现金 + 收款码 + 凭证） | ✅ 已完成 |
| P0-6 | 订单列表 / 详情 / CSV 导出 | ✅ 已完成 |
| P0-7 | 设置 / 门店信息 / 交班对账 | ✅ 已完成 |
| P0-8 | 桌面端响应式布局 | ✅ 已完成 |
| P1-1 | 库存与进销存 | ✅ 已完成 |
| P1-2 | 采购与供应链 | ✅ 已完成 |
| P1-3 | PWA 离线与同步 | ✅ 已完成 |
| P1-4 | 蓝牙热敏打印 | ✅ 已完成（真机待验收） |
| P1-5 | 退款 | ✅ 已完成（支持部分退款与多次退款） |
| P2-1 | 财务三表（简化口径） | ✅ 已完成（简化口径） |
| P2-2 | Material 3 Expressive 全站改造 | ✅ 已完成（Web/PWA） |

# P1-4 完成情况（蓝牙热敏打印）

**已实现**

1. **ESC/POS 打印服务**：`web/src/printer/escpos.ts` 封装初始化 / 对齐 / 加粗 / 字号 / 走纸 / 切纸；`receipt.ts` 生成 58mm（32 字符）与 80mm（48 字符）小票，含店名 / 编号 / 电话 / 地址 / 单号 / 时间 / 收银员 / 明细 / 小计 / 优惠 / 合计 / 收款方式 / 现金找零 / 页脚。
2. **Web Bluetooth 传输**：`web/src/printer/bluetooth.ts` 设备选择（`acceptAllDevices`）、GATT 主服务枚举、自动挑选可写 characteristic、20 字节分块写入、断线事件与缓存 `deviceId` 重连；兼容 0xFF00 / 0xFFE0 / 0x18F0 / 0xFEE7 / Microchip 等常见服务，并在设置页显示实际 service / characteristic UUID 便于排查。
3. **设置与触发**：新增 `/settings/printer`（配对 / 重连 / 断开 / 测试打印 / 忘记设备 / 自动打印开关 / 58·80mm 切换 / 兼容性提示）；结算成功后自动打印（失败仅 toast，不阻塞下单）；订单详情支持蓝牙补打与浏览器打印 / PDF 回退；离线订单补传成功后按开关自动补打。
4. **降级**：`window.open` + 独立 HTML 小票，支持 `window.print()` / 另存 PDF；iOS Safari、微信内等无 Web Bluetooth 环境明确提示。

**验证**

- `cd web && npm test`：3 个文件 **23/23** 通过（新增小票排版 / ESC-POS 字节 / 同步返回订单 10 项）。
- `cd web && npm run build`：通过（`vue-tsc --noEmit` + PWA 58 项预缓存）。
- Playwright + 注入假 BLE 设备：配对 → 测试打印（296 字节，含 `PRINTER TEST`）→ 刷新后自动重连 → 断开，全部通过；另以 mock API 跑通「加购 → 现金结算 → 自动打印」整条链路（571 字节，含单号 / 店名 / 找零）。
- **真机未验收**：用户打印机（RPB 300）不在身边。若该机仅支持 Bluetooth Classic（SPP），Web Bluetooth 无法连接，需换 BLE 机型或使用浏览器打印；58 / 80mm 与 UUID 以设置页实测为准。

# P1-5 完成情况（退款）

**已实现**

1. **数据模型**：`Order` 保留 `refundedAt` / `refundReason` / `refundedBy` / `restocked` / `refundedFen` / `refundMethod`，新增 `OrderRefund` 明细表与 `OrderStatus.partially_refunded`；`Store` 新增 `refundWindowHours`（默认 24 小时，0 表示不限）；`StockLogType` 包含 `refund_in`；迁移 `2_add_order_refund_fields`、`6_add_refund_amount_method`、`7_partial_refunds`、`8_add_store_refund_window`、`9_refund_channels` 已应用。`RefundMethod` 已扩展为 `cash / kpay / wave / trusty`，`bank` 仅保留给历史退款记录。
2. **退款接口**：`POST /api/orders/:id/refund`，仅 `manager` 可调用；原因必填（1–255 字），`amountFen` 可选，`refundMethod` 可选且必须是 Settings 中已启用的收款渠道（Cash / Kpay / Wave / Trusty），未启用返回 400；未传时优先原收款渠道，原渠道关闭时退回首个启用渠道。支持同一订单多次部分退款，累计不得超过 `payableFen`，事务内 `FOR UPDATE` 锁订单行，重复退完返回 409。退款前按门店 `refundWindowHours` 校验 `order.createdAt + N 小时`，过期返回 403。部分退款强制不回补库存，退完剩余金额才按订单明细一次性回补并写 `refund_in` 流水（`refType=refund`、`refId=order.id`）。
3. **订单状态与班次**：部分退款置 `partially_refunded`，退完置 `refunded`；所有订单保留毛收款，退款按 `OrderRefund.method` 单独统计，只有 `cash` 退款抵减钱箱，`expectedCashFen = 现金收款 − 现金退款`。
4. **前端**：订单详情店长可见 `Refund order`；可选 `Full refund` / `Partial refund`，部分退款按订单总额填写百分比并实时显示退款金额与余额；退款渠道读取 Settings 的 Payment accounts 开关，按 Checkout 一致顺序渲染 Cash / Kpay / Wave / Trusty，默认原收款渠道或首个启用渠道，无启用渠道时显示提示并禁用提交；填写原因、二次确认后提交；详情展示累计退款 / 剩余 / 渠道与逐笔记录，订单列表显示 `Partially refunded`；库存流水新增 `Refund in` 标签。Settings 新增店长专用 `Refund policy`（`/settings/refund-policy`，小时输入与 1h / 6h / 12h / 24h / 48h / 72h / No limit），订单详情显示退款截止时间，过期隐藏 `Refund` 并显示红色过期提示。

**口径与限制**

- 本期已扩展为**支持部分退款与多次退款**：新增 `OrderStatus.partially_refunded` 与 `OrderRefund` 明细表，单笔退款可传 `amountFen`，累计不得超过 `payableFen`；退完剩余金额才回补库存，部分退款强制不回补。详见变更日志“部分退款与多次退款”。
- 退款时效从订单销售时间 `Order.createdAt` 起算，对全额与部分退款统一生效；`0` 表示不限时间，修改设置后立即作用于所有未退完订单，服务端为准。
- 三方渠道（Kpay / Wave / Trusty）不调用真实退款接口，由店长线下退款后在系统标记；只有 Cash 退款进入班次钱箱对账，其他渠道均视为钱箱外退款。
- 若订单所属班次已 `closed` 后再退款，已落库的闭班汇总不会回溯重写；订单详情保留退款审计，需按异常订单人工对账。

**验证**

- 后端 e2e **144/144**（10 套件）：覆盖整单 / 部分 / 多次退款、超额与零金额 400、部分退款禁止回补、退款渠道停用 400、店员 403、重复退完 409、班次毛收款与现金退款、财务按实际退款渠道归类、退款时效 403 与 `0` 不限时。
- 前端 `npm test` 62/62、`npm run build` 通过（PWA 74 项 2472.61 KiB）；Playwright 实测退款渠道随 Payment accounts 开关联动（Trusty 关闭时 3 项、开启后 4 项），退款渠道为图标胶囊按钮，部分退款输入 100% 时金额退满、余额归零，移动端退款弹层布局正常、控制台无错误。

# P2-1 完成情况（财务三表）

**已实现**

1. **后端财务模块**：新增 `server/src/finance/`（module / controller / service / 4 个 DTO），并在 `AppModule` 注册。5 个接口全部仅店长可用（`JwtAuthGuard` + `RolesGuard` + `@Roles(Role.manager)`）：`GET /api/finance/income-statement`、`GET /api/finance/balance-sheet`、`GET /api/finance/cash-flow`、`GET /api/finance/expenses`、`POST /api/finance/expenses`。
2. **利润表（按期间）**：毛销售收入按期间订单 `createdAt` 汇总；退款按 `OrderRefund.createdAt` 归属期间；净收入 = 毛销售 − 退款；成本按订单明细 `qty × 商品当前 costFen` 计算，仅对 `restocked=true` 的退款冲减成本；毛利 = 净收入 − 净成本；净利润 = 毛利 − 期间费用；响应含分渠道收入 / 退款、订单与退款笔数、费用明细。
3. **现金流量表（按期间）**：经营流入按期间订单收款分渠道汇总（含后续退款订单的原始收款）；退款流出按 `OrderRefund.createdAt`；采购流出取期间内 `status=done` 的采购单 `totalFen`（以采购单 `createdAt` 作为付款时点）；费用流出取期间 `FinanceExpense`；净现金流 = 流入 − 退款 − 采购 − 费用。
4. **资产负债表（按时间点）**：货币资金 = `asOf` 前订单收款 − `asOf` 前退款 − `asOf` 前已完成采购 − `asOf` 前费用；存货 = 按 `StockLog` 从当前库存回推时点库存 × 当前成本价（仅统计 `createdAt <= asOf` 的商品）；应付账款 = `asOf` 前 `pending / partial` 采购单金额；所有者权益 = 总资产 − 总负债。
5. **费用录入与校验**：仅店长；名称 1–80 字（空白名 400）、金额正整数、日期支持 `YYYY-MM-DD` / 完整 ISO、备注可选 ≤255；日期按服务器本地日边界解析，非法日期与起止倒置返回 400。
6. **前端报表页**：重写 `web/src/views/FinanceView.vue`（Income / Balance / Cash flow 三个 tab、日期范围、分渠道明细、费用列表、Add expense 浮层、店长权限提示），`SettingsView` 店长分组新增 `Finance` 入口；顶部 `Export` 按当前 tab 导出 UTF-8 BOM CSV；新增 `web/src/api/finance.ts`、`web/src/utils/csv.ts`、`web/src/utils/date.ts`。
7. **测试**：新增 `server/test/finance.e2e-spec.ts` 13 项（权限、费用校验、三表计算、日期范围、默认 `asOf`）；新增前端 CSV / 日期工具单测 5 项。

**口径与限制**

- 本模块为 PRD 4.17 的**简化口径**，非法定会计报表：不设期初余额、应收 / 预收、税费、折旧与资金账户细分；“货币资金”实际为各收款渠道累计净收款。
- 商品成本使用**当前** `costFen`，没有销售时点的历史成本快照；采购改价后回看历史期间会与原报表不一致。
- 采购没有独立付款状态字段：`done` 视为已付款，付款时点取采购单 `createdAt`；`pending / partial` 全额计入应付账款，不区分已收未付。
- 退款支持部分与多次；跨期退款按 `OrderRefund.createdAt` 计入退款期间，销售期间保留原始毛销售，不做追溯冲销。
- 存货按当前库存 + `StockLog` 回推，依赖库存流水完整；无批次 / 效期 / 多仓库。

**验证**

- `cd server && npm run test:e2e`：10 套件 **124/124** 通过（其中财务 13 项）。
- `cd web && npm test`：5 文件 **28/28** 通过。
- `cd server && npm run build`、`cd web && npm run build` 通过（PWA 59 项预缓存）。
- 已用本机 Chrome + Playwright 做浏览器手工验收（桌面 1280×900 / 移动 390×844）：三个 tab 切换、日期范围、费用录入、CSV 下载（UTF-8 BOM / 金额 / 日期）均正常，控制台无错误；验收后修正 Balance 页仅显示 `As of`（避免无关 From 干扰）、货币资金改称 `Cash & equivalents`，并补充成本与期初余额口径提示。

# P2-2 完成情况（Material 3 Expressive 全站改造）

**范围**

将 `web/` 全部 20 个页面改造为 Material 3 Expressive 视觉与交互，覆盖登录 / 改密、收银台 / 结算、订单 / 订单详情、商品列表 / 详情 / 编辑、设置 / 门店信息 / 收款账号 / 交班 / 打印机 / 离线订单、员工、库存、采购、供应商、财务三表。后端 NestJS、Prisma、权限、离线队列、蓝牙打印、退款与财务逻辑均未改动；交付仍为浏览器 / PWA 页面，不产出 Android 或 APK。

**设计系统**

1. `web/src/styles/global.css` 自建 M3 token：浅色 `--md-primary: #3556c9`、暗色 `#b8c3ff`，完整 primary / secondary / tertiary / error / surface / outline 角色，`color-scheme: light dark` 跟随系统；按钮 pill、卡片 20dp、弹层 28dp，弹簧曲线 `cubic-bezier(0.34,1.56,0.64,1)`。
2. 字体：本地 Roboto variable 与完整 Material Symbols Rounded woff2（375,344 bytes，4,425 glyphs）；旧裁剪子集替换为完整字体，解决后续新增图标缺失，同时单文件仍低于 Workbox 2MiB 上限。
3. 旧 token 全部 alias 到 M3 token，Vant 全局覆盖 nav-bar / button / cell / field / search / tabs / tabbar / popup / dialog / switch / uploader / stepper / action-sheet / calendar / toast；可复用 `.m3-appbar`、`.m3-card`、`.m3-btn`、`.m3-field`、`.m3-chip`、`.m3-tabs`、`.m3-navbar` 等。
4. `App.vue` 增加路由过渡；`TabBar.vue` 桌面固定 64dp topnav、移动 80dp M3 navigation bar，active 使用 64×32dp secondaryContainer pill。

**页面要点**

- 订单 / 商品 / 设置系列 / 员工 / 库存 / 采购 / 供应商 / 财务均改为自定义 64dp appbar、M3 tabs、chips、圆形图标卡、surfaceContainer 卡片与底部 sheet；保留原有筛选、分页、下拉刷新、导出、权限判断与二次确认。
- 库存：新增库存金额 / 低库存汇总卡、低库存 chip、库存卡、入库 / 出库 / 盘点 / 流水 M3 sheet，保留建议采购跳转。
- 采购：状态 tabs、供应商 chip、订单卡、详情 / 新建 / 收货 / 供应商 / 商品选择 sheet，保留 CSV 导出与行锁收货接口调用。
- 供应商：搜索、全部 / 启用 / 停用 tabs、供应商卡、新增 / 编辑 sheet，保留店长启停。
- 财务：日期范围卡、Income / Balance / Cash flow tabs、指标 hero、P&L / 资产 / 负债 / 现金流 / 分渠道卡片、费用录入 sheet，保留 CSV 导出与店长限制。

**验证**

- `cd web && npm run build`：通过，`vue-tsc --noEmit` + Vite，499 modules，PWA 62 项预缓存 2075.01 KiB。
- `cd web && npm test`：5 文件 **28/28** 通过。
- `cd server && npm run test:e2e`：10 套件 **124/124** 通过。
- Chrome + Playwright：浅色桌面 1280×900、浅色移动 390×844、深色移动 390×844 覆盖登录、Register、Payment、Orders、Products、Settings、Store info、Payment accounts、Shift close、Printer、Offline orders、Staff、Inventory、Purchases、Suppliers、Finance；控制台与 page error 为空；Roboto 与 Material Symbols Rounded 均加载成功。
- 验收修正：Products 桌面内容宽度由 shrink-to-fit 改为 `min(820px, 100% - 32px)`；库存低库存数字对比度改为 `--md-error`；采购移动端五个状态 tab 收窄内边距以完整显示。

**限制**

- Material 3 为自建 CSS 实现，不引入 Material Web 组件库；Vant 仍承担表单、日历、下拉刷新、Toast 等行为层。
- 本阶段未新增后端接口；财务仍为简化口径，蓝牙打印 RPB 300 真机仍未验收。

# 后续计划

P2-2 已完成现有 Web 全站 M3 Expressive 改造；后续阶段三扩展项（真实聚合支付 SDK、优惠券 / 折扣、会员与积分、云打印）尚未开始，待评估优先级。P1-4 真机 RPB 300 仍待打印机回到身边后验收。

# 本地手机 HTTPS 扫码

- 现代 Chrome / Safari 只在安全上下文暴露 `navigator.mediaDevices.getUserMedia`；用 `http://<局域网IP>:5173` 打开时手机浏览器不会弹出相机权限，页面会提示改用 HTTPS。部分 Android WebView 在 HTTP 下仍暴露该 API，前端会继续尝试请求权限，但无法保证所有 WebView 支持。
- 生成证书：`powershell -ExecutionPolicy Bypass -File scripts/generate-local-cert.ps1`。脚本自动识别局域网 IPv4，创建本地根 CA 与 `*.crt` / `*.key`，并生成手机可直接安装的 `web/public/cobra-local-ca.mobileconfig`。
- HTTPS 启动：`cd web && npm run dev:https`，监听 `5174`，`/api` 与 `/uploads` 仍由 Vite 代理到 `localhost:3000`。
- iPhone 安装：Safari 打开 `http://<局域网IP>:5173/cobra-local-ca.mobileconfig` → 安装描述文件 → `Settings > General > About > Certificate Trust Settings` 开启完全信任 → 打开 `https://<局域网IP>:5174` 并允许相机。
- Android 安装：浏览器打开 `http://<局域网IP>:5173/cobra-local-ca.crt` 下载 CA → `Settings > Security > Encryption & credentials > Install a certificate > CA certificate` 选择该文件 → Chrome 打开 `https://<局域网IP>:5174` 并允许相机。`.mobileconfig` 仅适用于 iPhone。
- 证书、私钥和导出的 CA/描述文件均在 `.gitignore`；更换 Wi-Fi 或 IP 后重跑脚本再重启 HTTPS dev server。

# 变更日志
- **收银台地址由 `/register` 改为 `/pos`**：路由 `path` 与 `name` 均为 `pos`（组件仍是 `RegisterView.vue`），旧 `/register` 保留为 `redirect: '/pos'`，书签、已装到主屏幕的快捷方式与外部链接不失效；根路径 `/`、兜底 `/:pathMatch(.*)*` 与「已登录访问登录页」的守卫改跳 `pos`（原 `register`）。同步 PWA manifest `start_url: '/pos'`（`scope` 仍为 `/`），并把 `App.vue` 的 `TAB_ROUTES`、`TabBar` 导航项与默认兜底、`SignInView` 登录后缺省跳转、`CheckoutView` 两处返回、`ChangePasswordView` 改密后跳转统一指向 `/pos`。验证：按用户要求「不用测试和检查」，未跑 `vue-tsc` / `npm test` / 构建 / 浏览器自检。

- **添加到主屏幕的图标改用 Logo 本体**：`web/scripts/build-icons.mjs` 改为先生成 `public/brand/cobra-logo.png`（墨底米字），再把该 Logo 图片本身渲染成整套 PWA / iOS 图标——`icon-512.png` / `icon-192.png` / `apple-touch-icon.png` 以 1:1 铺满方块（与 Logo 完全同图，`icon-512.png` 与 `cobra-logo.png` 字节一致），`icon-maskable-512.png` 按 0.78 缩放让字形落在系统安全圆内，`favicon-32` / `favicon-16` 同源；`icon.svg` 仍为矢量源。脚本新增 `renderLogo()` + 公共 `shoot()`，Logo 的一次改版即自动同步到桌面图标。验证：按用户要求「不用测试和检查」，仅执行 `node scripts/build-icons.mjs` 重新出图并核对文件尺寸（512 / 192 / 180 / 32 / 16），未跑 `vue-tsc` / 构建 / 浏览器自检。已装到桌面的旧图标需删除后重新添加。

- **角色体系升级：Super Admin + 模块权限收口**：`Role` 枚举新增 `super_admin`，`User.superAdminSlot`（可空、唯一）保证全库只有一位超级管理员；迁移 `11_super_admin_role` 把 `10000001` 的账号名改为 `Super Admin`、角色升为 `super_admin`、槽位写 `primary`，`prisma/seed.ts` 同步。权限口径：`server/src/common/permissions.ts` 新增 `isSuperAdmin` / `isManagerOrAbove` / `sanitizeStaffPermissions`，店员只接受 **Stock**（一次写满 inventory / purchases / suppliers）与 **Finance** 两项授权，`categories` / `staff` 改为经理级模块（`categories.controller` 与 `users.controller` 由 `@RequirePermission` 换成 `@Roles(Role.manager)`）；`RolesGuard` 让 `super_admin` 通过所有角色校验，`payment-accounts` PATCH 收紧为 `@Roles(Role.super_admin)`。会话接管：`POST /api/auth/login` 新增 `takeover`，冲突会话只有 `super_admin` 能接管并换发新的 session id（旧设备 token 立即 401），非超级管理员返回 403；登录页 409 弹窗提供 `Take over`，失败给出服务端提示。员工管理：`forceSignOut` 允许经理及以上释放任意账号（含经理），超级管理员账号只有超级管理员可改名 / 重置 / 强制退出，且不可停用；新增应急命令 `cd server && npm run session:reset -- <8 位账号或姓名>` 直接清空活动会话。前端：`StaffView` 模块区改为 Stock / Finance 两个勾选项 + Payment accounts（Super Admin only）、Categories、Staff management 三行锁定说明，角色徽标区分 Super Admin / Manager / Staff，经理可对经理账号执行 Force sign out 但看不到 Edit access；`SettingsView` 与 `PaymentAccountsView` 按 `isSuperAdmin` / `isManagerOrAbove` 收敛入口，路由新增 `meta.role` 守卫（payment-accounts 仅 super_admin，categories / staff / refund-policy / backup 经理级）。验证：按用户要求「不用帮我测试」，仅执行 `npx tsc --noEmit`（server）与 `npx vue-tsc --noEmit`（web）通过，`npx prisma migrate deploy` 已应用迁移并确认 `10000001` 为 `super_admin`；未跑 e2e / 单测 / 浏览器自检。

- **深色模式 Logo 反转为米底墨字**：新增 `web/src/components/BrandLogo.vue`，以 `<picture>` + `prefers-color-scheme: dark` 的 `<source>` 在浅色下用 `brand/cobra-logo.png`（墨底米字）、深色下换成 `brand/cobra-logo-cream.png`（米底墨字）；外层 `picture` 用 `display: contents`，内层 img 仍是真实盒子，各页面原有尺寸 / 圆角 / object-fit 样式不受影响。四处品牌露出全部替换为组件：`TabBar` 桌面侧栏 `.sidebar__logo`（32）、`RegisterView` 页头 `.register__logo`（32）、`SettingsView` 头像 `.settings__avatar`（40，保留 alt `Cobra logo`）、`SignInView` 登录页 `.signin__brand-mark`（48）。`scripts/build-icons.mjs` 增加 `public/brand` 两个品牌位输出，`cobra-logo.png` 也统一到 66% 字形，与图标同源同比例。验证：按用户要求「不用检查和测试」，未跑 `vue-tsc` / `npm test` / 浏览器自检。

- **手机端桌面图标重画（PWA / iOS 图标整套）**：图标改为按「内容安全区」重新排版的一套源文件，用 `web/scripts/build-icons.mjs`（Chrome headless 渲染，改品牌图形后重跑即可）从同一份 C 字形生成全部尺寸——`icon-512.png` / `icon-192.png` 字形高度由约 58% 提到 66%，桌面小尺寸不再显小、发虚；`icon-maskable-512.png` 单独按 maskable 安全区出图（字形 52%，对角线 378 < 410 安全圆，任何系统形状裁切都不会切到笔画）；`apple-touch-icon.png` 由 192 复用到独立 180 尺寸；新增 `favicon-32.png` / `favicon-16.png`（字形 80%，小尺寸仍可辨）与矢量 `icon.svg`。`index.html` 补齐 SVG / 32 / 16 favicon 与 180 apple-touch-icon 四行；`vite.config.ts` 的 `includeAssets` 与 manifest 图标列表同步，`icon-maskable-512` 声明 `purpose: 'maskable'`。安装体验顺带统一：manifest `background_color` / `theme_color` 由旧的 `#f5f7fa` / `#2563eb` 改为 M3 表面色 `#fbf8ff`（splash 与状态栏不再出现与界面无关的旧蓝），`index.html` 的 `theme-color` 拆成浅色 `#fbf8ff` / 深色 `#121318` 两条 media 版本。品牌源文件 `public/brand/cobra-logo.png`（墨黑底 + 米色 C）与 `cobra-logo-lockup.*` 一并入库。验证：`cd web && npm run build` 通过（PWA 122 项预缓存 2181.70 KiB），`dist/manifest.webmanifest` 四项图标与 `purpose` 正确；图标视觉效果以 512 / 180 / 32 三档目测确认。注意：已装到桌面的旧图标需在手机上删除重装（或用新 SW 版本刷新后重加），系统会缓存首次安装时的图标。

- **收银台移动端底部解除拥挤（unslop 间距 / 层级 pass）**：购物车条由通栏色块改为与悬浮导航同语言的浮动卡片——`left/right: 12px`、`bottom: calc(84px + safe)`、`border-radius: var(--md-shape-lg)`、1px 描边 + `0 8px 24px rgb(0 0 0 / 12%)` 投影，高度压到 64px（内边距 10/10、内容行 44），与导航胶囊之间固定 8px 间隙。内部按「一个主动作」重排：去掉多余的 40px 购物车图标与右箭头，左侧只留两行文字（件数 12px muted + 合计 17px/600、均 `tabular-nums`），右侧 `Hold` 44×44 图标与 `Checkout` 44px 主按钮，gap 8。商品网格让位呼吸：`gap` 8→12、`padding` 12/12/20 → 16/16/12，卡片正文 `gap` 4→8、内边距 7/7/8 → 10/10/12，标题字重 600→500（层级交给字号与颜色），价格行 gap 3→6；页面 `padding-bottom` 152→156 与新的 64+8+64 底部栈对齐，最后一行卡片不再被遮挡。验证：按用户要求「不用验证和测试」，未跑 `vue-tsc` / `npm test` / 浏览器自检。

- **收银台购物车条回到悬浮导航上方**：按用户要求还原排版——`.cartbar` 仍为 `position: fixed; bottom: calc(80px + var(--cobra-safe-bottom))`，位于底部悬浮导航之上，底色回到 `--md-surface-container-low` + 上发丝线 + 轻投影；同时删掉 `RegisterView` 第一段 scoped 样式里那份重复的旧 `.cartbar` / `.cartbar__count`（`--cobra-*` 旧 token），把 `position / z-index / display / gap / border-radius` 合并进 M3 那份规则，避免两份声明互相覆盖。`global.css` 的 `.m3-navbar` 恢复为 `bottom: calc(12px + var(--cobra-safe-bottom))`，不再引用临时位移变量。验证：按用户要求「不用检查，直接改」，仅确认 `git diff` 后视觉效果与改动前一致，未跑测试与浏览器自检。

- **盘点差异单（PRD 4.15）**：新增 `StockCheck` / `StockCheckItem` 两张表（迁移 `10_stock_check_sheet`），记录单号 `CHK+yyyyMMddHHmmss+3 位随机`、操作人、备注、盘点项数、差异项数、差异金额与逐项 `system / counted / diff / cost / variance`。`POST /api/inventory/check` 改为事务内逐项行锁比对，差异非 0 才调库存并写 `check` 流水，返回 `{ check, items, checked, adjusted }`；新增 `GET /api/inventory/checks`（分页）与 `GET /api/inventory/checks/:id`。前端盘点弹层新增备注与实时差异预览（`实盘 − 系统` × 成本价），按钮改 `Confirm & save sheet`，保存后直接弹出差异单（单号 / 时间 / 操作人 / 三项统计 / 明细行 `系统 → 实盘`），筛选区新增 `Stock checks` 历史列表入口。验证：`npx tsc --noEmit` 通过，后端 e2e **157/157**（inventory 19 项，含单号正则、差异项统计、明细回读、404 与清理）；前端 `npm test` 88/88、`vue-tsc`、`npm run build` 通过；内置浏览器实测 `/inventory` 盘点 Americano 118（预览 `-1 · MMK -2,000`）、改回 119 填备注 `Daily count` 确认后生成差异单 `CHK20261205134858431`，历史列表可回看明细。

- **报错与导出文件名统一为英文口径**：后端所有面向用户的异常与 DTO 校验文案由中文改为英文（auth / categories / finance / inventory / orders / payment-accounts / products / purchases / shifts / store / suppliers / uploads / users 共 41 个文件，约 110 条，含 `Exception('…')` 与 `class-validator message`），前端原本直接展示 `error.message`，不再出现中英混排；SQL 与代码注释仍保留中文。导出文件名按 PRD 4.5 带门店名：新增 `common/csv-filename.ts`（`slugifyFilePart` / `asciiFilename` / `contentDisposition`），订单与采购 CSV 改为 `orders_<store>_<from>_<to>.csv`、`purchases_<store>_<from>_<to>.csv`，非 ASCII 门店名的下载头同时下发 ASCII 回退与 `filename*=UTF-8''…`（RFC 5987）。验证：`npx tsc --noEmit` 通过，后端 e2e **156/156**（orders 用例新增文件名含门店名与 `filename*` 断言）。

- **挂单暂存与恢复（PRD 4.3）**：`stores/cart.ts` 新增 `held` 列表与 `holdSale()` / `resumeHeld()` / `discardHeld()`，快照写 `localStorage`（键 `cobra_pos_held_orders`，刷新、退出、离线都保留），恢复时先自动挂起当前购物车避免丢单；`utils/held.ts` 提供 `heldSummary` / `createHeldOrder` / `parseHeldOrders`（脏数据丢弃并重算数量金额）/ `heldTimeLabel`（当天 `Today HH:MM`，跨天 `DD Mon HH:MM`）。收银台桌面购物车头部新增 `Held · n` 胶囊与底部 `Hold` 按钮，移动端购物车条新增 `Hold sale` 图标按钮、有挂单时搜索栏下方常驻 `n held sale(s)` 提示条；挂单弹层（`v-sheet-drag` 下拽关闭）按时间倒序列出时间、件数、金额、商品名，支持 Resume 与二次确认 Delete。`CheckoutView` 的 `Hold` 由仅回退改为真正落一张挂单并提示件数。验证：`npm test` 17 文件 **88/88**（新增 `held.spec.ts` 4 项、`cart.spec.ts` 4 项：挂起持久化、恢复后可继续加购、恢复前自动挂起现有车、删除落盘），`vue-tsc --noEmit` 与 `npm run build` 通过（PWA 82 项 2127.97 KiB）；内置浏览器实测桌面加购→Hold→`Held · 1`→Resume 回到购物车、390×844 手机端购物车条挂单按钮与提示条、弹层 Resume/Delete 正常。

- **商品图片选图后先裁剪再上传**：新增 `web/src/components/ImageCropper.vue`（`van-popup` 底部弹层 + `v-sheet-drag`、1:1 方形视口、三分线辅助、pointer 拖拽 + `<input type="range">` 1–3 倍缩放、`OUTPUT_SIZE=1024`、`canvas.toBlob('image/jpeg', 0.9)` 导出 `product.jpg`），裁剪几何抽到 `web/src/utils/crop.ts`（`coverScale` / `displayedSize` / `clampOffsets` / `cropRect`），组件只做交互与绘制。`ProductEditView` 改为「选图 → 裁剪 → 上传」：`onAfterRead` 不再直接 `uploadImage`，改为打开裁剪器；取消或下滑关闭时 `watch(showCropper)` 把 `fileList` 回滚到已有图片，导出成功后标记 `cropAccepted` 再上传并提示 `Image uploaded`；support 文案改为 `Square image, up to 2 MB · crop after choosing.`。验证：`npm test` 15 文件 **80/80**（新增 `crop.spec.ts` 4 项：cover 缩放、横图居中偏移、拖拽 clamp、zoom 放大），`vue-tsc --noEmit` 与 `npm run build` 通过（PWA 82 项 2120.75 KiB）。

- **离线收款凭证先存本地、联网随单补传**：`PendingOrderRecord` 新增 `proofDataUrl`（压缩后 JPEG data URL，存 IndexedDB）；`CheckoutView` 在离线时不再禁用上传控件，选图后 `prepareImageForUpload` 压缩并用 `fileToDataUrl` 落本地，标签显示 `Saved on device`；`hasProof` = 在线 URL 或本地暂存任一存在，仅两者都没有的二维码收款才弹「No payment proof」二次确认；恢复网络提交时 `ensureProofUploaded()` 先把 data URL 换成服务器 URL 再建单。`sync.ts` 的 `SyncDependencies` 增加可选 `uploadProof`（默认 `uploadImage(dataUrlToFile(...))`），补传前先上传凭证再提交订单，上传遇网络中断保留 pending 等下一轮。`imageUpload.ts` 新增 `fileToDataUrl` / `dataUrlToFile`；`OfflineOrdersView` 对暂存凭证的订单显示 `Proof saved` 标签，缺凭证仍显示红色 `No proof`。验证：`npm test` 14 文件 **76/76**（新增 sync 两项：有凭证先上传再提交、上传网络失败保留 pending 且未提交；imageUpload 一项 data URL 往返），`vue-tsc --noEmit` 通过。

- **交班：合计口径改为扣除退款 + 缺凭证待处理提示**：`shifts.service.buildSummary` 增加 `grossFen`（收款合计）与 `missingProofCount` / `missingProofFen`（`payChannel != cash` 且 `proofUrl` 为空，按班次聚合），`totalFen` 由毛收款改为 **`grossFen − refundFen`**（PRD 4.20 口径），`expectedCashFen` 仍为现金收款 − 现金退款；交班落库的 `shift.total_fen` 同步为新口径（历史已闭班数据不回写）。`ShiftCloseView` 汇总卡改为「Collected / Total (collected − refund)」两行，新增红色提示卡「N order(s) without payment proof + 金额 + Kpay/Wave/Trusty 待确认」，可跳 Orders 复核；交班确认弹窗追加「N order(s) still have no payment proof」。`web/src/api/shifts.ts` 补 `grossFen` / `missingProofCount` / `missingProofFen`。验证：`test/shifts.e2e-spec.ts` **9/9**（新增缺凭证用例：无凭证 kpay 计 1 笔、带凭证不计入；退款用例断言 `grossFen=5×PRICE`、`totalFen=1×PRICE`），`npx tsc --noEmit` 与 `vue-tsc --noEmit` 通过。

- **数据库备份（Settings）**：新增 `server/src/backup/`（service / controller / module），`GET /api/backups` 返回 mysqldump 可用性、数据库名、备份目录、保留份数（默认 14）、每日定时（02:00）、最近备份时间与文件列表；`POST /api/backups` 立即全量 dump（`--single-transaction --routines --triggers --databases` + `--result-file`，失败删除半截文件）；`GET /api/backups/:name/download` 下载、`DELETE /api/backups/:name` 删除；全部仅店长，文件名走白名单正则防路径穿越。mysqldump 优先 `MYSQLDUMP_PATH`，其次自动探测 Laragon `mysql-8.4.3` / `mysql-8.0.30`、WAMP `mysql8.4.7`；找不到时启动只告警并禁用自动备份（`configured=false`）。`onModuleInit` 计算到下一个 02:00 的延迟并每日循环，`BACKUP_KEEP` 控制保留份数，目录 `BACKUP_DIR`（默认 `server/backups`，已加入 `.gitignore`）。前端新增 `web/src/views/BackupView.vue`（`/settings/backup`，Settings > Management 仅店长入口）：最近备份、定时说明、mysqldump 缺失告警、立即备份、文件列表（时间 / 大小 / 下载 / 删除二次确认）与「备份与数据库同机，需每周拷到外部存储」提示；`web/src/api/backup.ts` 提供状态 / 备份 / 下载（blob 保存）/ 删除与 `formatBytes`。验证：`npx jest --config ./test/jest-e2e.json test/backup.e2e-spec.ts` **7/7**（含真实 mysqldump 1.1s 生成、下载内容含 `CREATE TABLE`、删除后列表移除、非法名 400、不存在 404、店员 403），`npx tsc --noEmit` 通过；前端 `vue-tsc --noEmit` 与 `npm run build` 通过（PWA 83 项 2112.00 KiB）。

- **订单筛选修复**：`QueryOrdersDto` 新增 `minFen` / `maxFen`（非负整数，闭区间），`OrdersService.findAll` 将其落到 `payableFen` 过滤，下限大于上限返回 400；补上缺失的 `startOfDay()`，自定义 `fromDate` / `toDate` 不再抛 ReferenceError，`server npm run build` 恢复可编译。日期边界：起始日 00:00:00、结束日 23:59:59.999，起始晚于结束返回 400。验证：`test/orders.e2e-spec.ts` **36/36**（新增自定义日期区间含当天 / 区间外为空、起始晚于结束 400、金额下限大于上限 400），`npx tsc --noEmit` 通过。

- **POS 页头加 Logo + 收银员信息靠右**：`RegisterView` 页头拆成两段——`.register__appbar-brand`（32×32 Cobra Logo + `Cobra POS` 标题）与 `.register__appbar-meta`（收银员姓名、工号）。移动端品牌区在左、`.register__appbar-meta` 在右并纵向右对齐（姓名 12px、工号 12px 等宽），最多占 48% 宽度、超出省略；桌面媒体查询里 meta 改为横排 baseline 对齐并 `margin-left: auto`，字号沿用 14px / 13px。原 `.register__appbar-title` 及其 `span`、`.register__cashier-name` 的 `!important` 一并清理，改为 `.register__appbar-meta span` + 独立类规则。验证：仅 `npx vue-tsc --noEmit` 通过（用户要求不跑测试与浏览器自检）。

- **弹层下拽关闭 + 采购双弹层**：新增 `web/src/directives/sheetDrag.ts`（`v-sheet-drag`），在 `main.ts` 注册为全局指令；因为 Vant `Popup` 根节点是 Teleport / Fragment，指令挂在 `<van-popup>` 上不会执行，改为挂在弹层内容根元素（如 `.sheet` / `.filter`），由 `closest('.van-popup')` 找到外壳做位移。手势只从顶部 96px 标题区开始（`button / a / input / textarea / select / [role=button] / .van-field` 上不触发），随手指 `translate3d` 跟手，超过 96px 或速度 > 0.55px/ms 松手关闭，否则弹回；关闭时保留内联位移让 Vant 离场动画衔接，360ms 后清理内联样式。已应用到 25 个底部弹层（`BarcodeScanner` 的居中弹窗保留原样）。`PurchasesView` 修掉双 sheet 叠开：`openSupplierPicker()` 与 `openProductPicker()` 先关「新建采购单」再开选择器，选择器 `@closed="onChildSheetClosed"` 后自动回到草稿单，草稿内容不丢。新增 `src/directives/__tests__/sheetDrag.spec.ts` 4 项（标题区判定、距离阈值、快速轻扫、上滑不关）。验证：`npx vue-tsc --noEmit`、`npm test` 14 文件 **73/73**、`npm run build` 通过（PWA 81 项 2100.29 KiB）。

- **字号体系 rem 化**：`global.css` 与全部 `.vue` 组件的字号 / 行高由 px 改为 rem（`font-size` 432 处、`line-height` 91 处），图标类规则（选择器含 `icon` / `symbols`，共 83 处）保持 px，避免放大文字撑坏 48px 图标按钮；`html` 新增 `font-size: 100%` 与 `-webkit-text-size-adjust / text-size-adjust: 100%`，防止 iOS 自动放大与 rem 重复放大。默认 16px 根字号下渲染与改动前完全一致，用户调大浏览器 / 系统字号时正文与按钮文字跟随缩放。验证：`npx vue-tsc --noEmit` 与 `npm run build` 通过（PWA 81 项 2097.54 KiB）。限制：容器高度、内边距仍为 px，极端放大（>125%）时固定高度区域可能夹字。

- **H5 收尾：dvh、chips、小字号**：`#app` / `.page` / `.categories` 的 `min-height: 100vh` 补 `100dvh` 兜底，`RegisterView` 桌面柜台布局的 `height: 100vh` 同步补 `100dvh`，iOS 地址栏收起不再多出一屏空白。`.m3-chip` 由 32px 高改为 36px、内边距 14px，新增 `::after { inset: -4px 0 }` 把触控区补到 44px，并补 `:hover` / `:active`（含选中态 hover）；`InventoryView` 34px、`ShiftCloseView` 32px 的 chips 对齐到 36px（订单筛选浮层桌面媒体查询内的 32px 为有意压缩，保留）。全站 28 处 `font-size: 11px` 统一提到 12px（Finance 4、OrderDetail 6、Inventory 5、Staff 3、Products 2 等）。核对 `user-select: none` 只作用于 `.material-symbols-rounded` / `.md-icon` 图标字形，正文（订单号、金额、账号）本就可选中，审查里"全局锁选"一条为误报，未改动。验证：仅 `npx vue-tsc --noEmit` 通过（用户要求不跑测试与浏览器自检）。

- **H5 触摸尺寸与字号（按 apple-design 审查）**：`RegisterView` 商品卡 `.card__add` 由 22×22 改为 28×28 圆（图标 16→18px），新增 `::after { inset: -8px }` 把有效命中区扩到 44×44，并补 `:active` 0.92 缩放与弹簧过渡；`.card__name` 12px/16 → 13px/18（`min-height` 32→36），`.card__price` 12px/16 → 13px/18；POS 搜索框 `.register__search-input` 15→16px（iOS 聚焦自动缩放阈值）、商品详情 `.productinfo__spec-label` 11px/14 → 12px/16。`ProductsView` 搜索框 15→16px、移动端 `.product__stock` 11→12px。`global.css` 移动端 `.m3-navbar__item` 标签 11→12px。桌面端媒体查询内的字号与按钮尺寸未改动。验证：仅 `npx vue-tsc --noEmit` 通过（用户要求不跑测试与浏览器自检）。

- **订单筛选浮层桌面收窄**：`OrdersView` 的 `van-popup` 加 `class="orders-filter-popup"`，新增非 scoped `<style>` 块（沿用 `RegisterView` 的 `.productinfo-popup` 写法）在 ≥1024px 下 `max-width: 420px` 居中，不再铺满窗口底部；桌面媒体查询内同步压缩内部节奏：标题 22→18px、`margin-bottom` 20→12、handle 上移、label 12px、chips 36→32px、操作区 `margin-top` 28→16、按钮 40px。验证：仅 `npx vue-tsc --noEmit` 通过（用户要求不跑测试与浏览器自检）。

- **商品页桌面改用 POS 卡片网格**：`ProductsView` 桌面媒体查询内 `.products__list` 由列表行改为 `repeat(auto-fill, minmax(180px, 1fr))` 网格 + 16px 间距，`.product` 改为纵向卡片（`--md-surface-container-low` 底、`--md-shape-lg` 圆角、`overflow: hidden`、hover 阴影），`.product__thumb` 改为 `width: 100%` + `aspect-ratio: 1/1` 方图（圆角归零），`.product__name` 改为 14px/19px 两行截断，`.product__trailing` 改为一行两端对齐，价格用 `--md-primary` 主色 + 等宽数字，隐藏 `.product__chevron`；搜索框 / chips / 列表外边距统一 24px，移动端列表行样式完全不变。验证：仅 `npx vue-tsc --noEmit` 通过（用户要求不跑测试与浏览器自检）。

- **桌面端铺满工作区 + 订单页改 POS 列表**：`.page--narrow` 桌面不再限制 1120px 居中宽度（`max-width: none`），页面内容紧贴侧栏右侧、右边缘直抵窗口，去掉两侧空白。`OrdersView` 桌面改为 POS 后台排布：`header / 周期 tabs / 导出按钮` 合并成一行工具栏（CSS grid 三列，导出按钮由整行大按钮改为 40px 高胶囊），订单列表去掉卡片间距与外边距，改为 64px 紧凑行 + 分隔线：`图标 | 订单号 + 状态标签 | 时间 · 退款渠道 | 金额右对齐 | 箭头`；订单金额从行内文案中拆出为独立 `.order__amount` 列（移动端仍按原「时间 · 金额 · 渠道」一行显示，桌面隐藏 meta 中的金额）。`SettingsView` 桌面改为 `repeat(auto-fit, minmax(420px, 1fr))` 分区并排网格，Store 卡片与版本信息整行通栏。验证：仅 `npx vue-tsc --noEmit` 通过（用户要求不跑测试与自检）。

- **桌面端改为侧栏 POS 外壳（手机端不变）**：`App.vue` 新增 `.shell` 包裹 `router-view`，登录页以外统一挂载 `<TabBar :mobile-nav="primaryTab" />`，桌面 ≥1024px 时 `.shell--nav` 让出 `--shell-side`（240px）宽度。`TabBar` 桌面端由悬浮胶囊顶栏改为固定左侧导航：240px 宽、`--md-surface-container-low` 底 + 右侧发丝线，顶部品牌区（`/brand/cobra-logo.png` 32×32 + `Cobra POS` + `Main store`），中部 44px 导航行（图标 + 文字，选中态 `secondary-container` 12px 圆角），底部登录者头像缩写 + 姓名 + 工号；移动端仍只渲染原来的 M3 bottom bar，且仅四个主 tab 路由显示（其余子页面保持无底栏）。四个主 tab 视图移除各自的 `<TabBar />` 挂载。`global.css` 桌面断点新增 `:root { --shell-side: 240px }`，`.page--tabbed` 顶部预留由 92px 归零，`.page--narrow` 阅读宽度 1024 → 1120。`RegisterView` 桌面重排为柜台式：页头 64px（标题 + 右侧收银员姓名/工号）、搜索框对齐中间商品列、三栏 `分类 208px / 商品自适应 / 购物车 360px`、间距 16px，商品网格改 `repeat(auto-fill, minmax(150px, 1fr))` 随宽度增列；`ProductsView` 去掉 976px 上限与页面同宽，`SettingsView` 去掉 `.settings__main` 的 1024px 上限。验证：仅 `npx vue-tsc --noEmit` 通过（用户要求本轮不跑测试与浏览器自检，由用户自行检查）。

- **强制退出员工会话 + 退款入口常驻**：新增 `POST /api/users/:id/sign-out`（`UsersService.forceSignOut`，走既有 `staff` 模块权限，店长账号仅店长可操作），清空 `active_session_id` / `active_device_id` / `active_device_name` / `active_session_at`，被退出员工的现有 access / refresh token 立即 401，且可直接在任意设备重新登录；`GET /api/users` 增加 `signedIn` / `activeDeviceName` / `activeSessionAt` 三个只读字段（不返回 session id）。员工卡在会话有效时显示 `Signed in on <设备名>`，操作面板在 `Edit access` 与 `Reset password` 之间新增 `Force sign out` 行（图标 `logout`，二次确认文案包含设备名），无会话时该行置灰显示 `Not signed in`；`global.css` 补 `.m3-action-row:disabled` 置灰与取消 hover/active。同批修复订单详情退款入口：店长改为始终渲染退款按钮，余额为 0 时禁用并显示 `Fully refunded`、超出退款时效显示 `Refund expired`（配合红色时效提示），不再整块隐藏；`refundWindowExpired` 的 `nowMs` 每 30 秒刷新并在卸载时清理定时器，新增 `refundActionLabel()` 与 4 项单测。验证：后端 `npx jest test/auth.e2e-spec.ts` **17/17**（新增「店长可强制退出员工会话」1 项：列表 `signedIn` 正确、无权限员工 403、强制退出后旧 token 401 且可换设备登录）；前端 `vue-tsc` 通过、`npm test` 13 文件 **69/69**、`npm run build` 通过（PWA 84 项 2088.38 KiB）；内置浏览器确认员工卡会话提示、`Force sign out` 位于 Reset password 之上（无会话时 disabled）。限制：全量后端 e2e 中 `orders.e2e-spec` 的「按应收金额区间过滤」仍失败、`server/src/orders/orders.service.ts` 引用未定义的 `startOfDay` 导致 `npm run build` 报错，均属工作区既有未提交改动（订单日期筛选），与本次改动无关。

- **全站 Alert 统一为付款成功卡片样式**：新增 `web/src/utils/feedback.ts`（全局反馈状态 + `showSuccessToast` / `showFailToast` / `showDialog` / `showConfirmDialog` / `showSuccessAlert`，沿用 Vant 同名签名与「取消即 throw」契约）与 `web/src/components/AppAlert.vue`（唯一卡片实现），在 `App.vue` 的 `router-view` 之后挂载。卡片统一为居中弹层、28px 圆角、64px 圆形徽标（success 主色 / error·danger 错误色 / info 次级容器色）、标题 + 说明 + 金额 + 说明行、56px 等宽胶囊按钮（Cancel 描边、Confirm 主色实心、危险操作 `--danger` 错误色实心）；提示类 1.7s（失败 2.6s）自动消失，确认类必须点按，标题超过 34 字符降为 16px 正文级字号，360px 以下按钮改为纵向堆叠，`prefers-reduced-motion` 关闭入场动画。22 个视图的 `import { showSuccessToast, showFailToast, showDialog, showConfirmDialog } from 'vant'` 全部改指向 `@/utils/feedback`，调用点未改；`CheckoutView` 的本地 `paidAlert` 实现删除，改用 `showSuccessAlert`（金额 + 渠道 + 单号，1.8s 后跳订单详情）。POS 即时反馈（加购、售罄、离线提示、同步提示、复制地址无内容）继续使用 Vant `showToast`，避免遮挡扫码区域。清理 `global.css` 中已无调用点的 `.van-dialog*` 与 `.app-dialog--danger .van-dialog__confirm` 死样式。顺带修复 `RefundPolicyView` 既有缺陷：数字输入框 `v-model` 在用户编辑后返回 number，`windowHours.value.trim()` 抛错导致非法值点 Save 无任何提示，改为 `String(...)` 归一化后再校验。新增 `web/src/utils/__tests__/feedback.spec.ts` 6 项（自动消失、失败停留更久、dialog 需确认、danger 变体与按钮顺序、确认 resolve、被新消息替换时旧确认按取消结算）。验证：`npm test` 13 文件 **68/68**、`npm run build` 通过（PWA 84 项 2039.67 KiB）；内置浏览器实测 390–511px 与桌面宽度下商品删除确认（warning 徽标 + 红色 Take off shelf + 描边 Cancel）、取消无副作用、Cancel checkout 普通确认（help 徽标 + 主色 Confirm）、退款窗口 99999 触发错误卡片、保存成功卡片、现金结算付款成功卡片（MMK 3,500 · Cash · SO202612031655145982）并在 1.8s 后跳转订单详情；深色模式以注入暗色 token 复核卡片、徽标与危险按钮对比度正常。限制：Vant toast 与自定义卡片并存，视觉层级不同（底部小提示 vs 居中卡片）；弹窗层级 `z-index: 4000` 高于所有 Vant 弹层，打开期间页面其余交互被遮罩拦截。

- **退款渠道对齐 Checkout**：新增迁移 `9_refund_channels`，`Order.refundMethod` 与 `OrderRefund.method` 扩展为 `cash / kpay / wave / trusty`，`bank` 仅保留兼容历史记录。`POST /api/orders/:id/refund` 只接受 Settings 中已启用的收款渠道，停用渠道返回 400；未传 `refundMethod` 时优先订单原收款渠道，原渠道关闭则取首个启用渠道。订单详情加载 `/api/payment-accounts`，退款弹层按 Checkout 顺序渲染 Cash / Kpay / Wave / Trusty 并沿用相同图标，默认原渠道或首个启用渠道；无启用渠道时显示提示并禁用提交。退款渠道不再是 2×2 大卡片，改为 44dp 图标胶囊按钮，图标与名称并列、选中态沿用 `primary-container`，4 个渠道在移动端单行内自动换行。部分退款百分比上限由 99.99% 放宽到 100%：未退过款时可直接 100% 退完，已有部分退款时按剩余金额收窄上限；达到剩余金额即走整单退完逻辑并允许回补库存。班次仍只把 Cash 退款抵减钱箱；财务退款分渠道改为按 `OrderRefund.method` 统计，历史 `bank` 记录沿用订单原渠道归类。验证：后端 e2e **144/144**、前端单测 12 文件 **62/62**、前后端构建通过（PWA 74 项 2472.61 KiB）；浏览器实测 Trusty 关闭时显示 3 个渠道、开启后立即显示 4 个并在验收后恢复关闭，部分退款输入 100% 显示 `Max 100% · up to MMK 21,300`、退款金额 MMK 21,300、余额 MMK 0，移动端退款弹层布局正常、控制台无错误。限制：Kpay / Wave / Trusty 仍为线下退款后系统登记，不调用真实三方退款 API；渠道清单在进入订单详情时加载，修改 Settings 后需刷新详情页。

- **退款时效（Settings 可配置）**：新增迁移 `8_add_store_refund_window`，`Store.refundWindowHours`（`refund_window_hours`，默认 24 小时，`0` 表示不限）。`PATCH /api/store` 接收 `refundWindowHours`，仅店长，整数 0–8760。`POST /api/orders/:id/refund` 在事务内读取门店设置并校验 `Order.createdAt + N 小时`，超时返回 403 `Refund window has expired ...`，全额与部分退款统一生效；前端以服务端为准。Settings 店长区新增 `Refund policy` 入口与 `/settings/refund-policy` 页面（小时输入、1h / 6h / 12h / 24h / 48h / 72h / No limit 快捷项）；订单详情显示 `Refunds allowed within ... until ...`，过期隐藏 `Refund` 并显示红色 `Refund window expired`。新增 `refundWindowLabel` / `refundDeadlineFor` / `refundWindowExpired` 与 3 项单测。验证：后端 e2e **143/143**（orders 33、store 7）、前端单测 12 文件 **59/59**、前后端构建通过（PWA 74 项 2471.12 KiB）；Playwright 实测 24h→1h→No limit→24h 切换、有效订单显示截止时间与退款按钮、48h 旧订单隐藏按钮并显示过期、过期 API 403，390×844 与 1280×900 深色均正常，控制台无错误。限制：时效从销售时间起算，修改设置立即作用，未按支付渠道拆分不同时限；退款页仍仅店长可改。
- **部分退款与多次退款**：新增迁移 `7_partial_refunds`，`OrderStatus` 增加 `partially_refunded`，新增 `OrderRefund` 明细表（`order_id` / `amount_fen` / `method` / `reason` / `restocked` / `refunded_by` / `created_at`），历史退款自动回填；`Order.refunds` 与用户关系 `orderRefunds` / `refundedOrders` 同步调整。`POST /api/orders/:id/refund` 的 `amountFen` 改为可选：不传退剩余全额，传入则按分校验且累计不得超过 `payableFen`；退款事务内 `FOR UPDATE` 锁订单行并按 `OrderRefund` 汇总，`amountFen == remainingFen` 置 `refunded`，否则 `partially_refunded`；部分退款强制不回补库存，`restock: true` 同时出现返回 400，最后一次退完剩余才按订单明细一次性回补并写 `refund_in`。订单聚合字段保留：`refundedFen` 为累计退款，`refundedAt` / `refundReason` / `refundedBy` / `refundMethod` 记录最近一次，`restocked` 表示最后一次是否回补。班次汇总改为所有订单保留毛收款、按 `OrderRefund.method` 单独统计退款，`cashRefundFen` 只算现金退款，`expectedCashFen = 现金收款 − 现金退款`；财务三表按退款明细统计，利润表仅 `restocked=true` 时冲减成本。前端订单详情退款弹层新增 `Full refund` / `Partial refund` 选择，部分退款按**订单原始应收总额**填写百分比、向下取整到分并实时显示金额与退款后余额，当前上限 100%（未退过款时可直接退完，已有部分退款时按剩余金额收窄）；确认文案显示金额、百分比、路径与库存回补规则。详情退款卡显示累计退款 / 剩余 / 退款路径与逐笔退款记录；订单列表增加 `Partially refunded` 标签。新增 `refundAmountFromPercent` / `maxPartialRefundPercent` / `remainingRefundFen`。验证：后端 e2e **139/139**（orders 31、shifts 8、finance 14）、前端单测 12 文件 **56/56**、前后端构建通过（PWA 71 项 2460.36 KiB）；Playwright 实测订单 7,000 先部分退 30%（2,100，Bank transfer，不回补库存）再退剩余 4,900（Cash，整单回补），详情累计 7,000、剩余 4,900、两条退款记录与 `Partially refunded` 标签正确，390×844 与 1280×900 深色弹层均正常，控制台无错误。限制：百分比以订单原始应收为基数，部分退款金额向下取整；财务“退款分渠道”仍按订单原收款渠道归类，未按 `cash / bank` 拆分。
- **退款金额与退款路径**：退款保持整单全额，新增 `Order.refundedFen`（`refunded_fen`，默认 0）记录实际退款金额，新增 `RefundMethod { cash, bank }` 与 `Order.refundMethod`（`refund_method`，可空枚举）；迁移 `6_add_refund_amount_method` 已将历史退款订单回填为 `refundedFen=payableFen`、`refundMethod=cash`。`POST /api/orders/:id/refund` 接收可选 `refundMethod`，未传时现金订单默认 `cash`、其他渠道默认 `bank`，非法值返回 400；退款事务内写入金额与路径。班次汇总 `refundFen` 统计全部退款，`cashRefundFen` 只统计 `refundMethod=cash` 的退款，`expectedCashFen = 现金收款 − 现金退款`，银行退款不再抵减钱箱；财务三表统一改用 `refundedFen` 作为退款金额。前端订单详情退款卡展示 `Refund amount` / `Refund method`，退款弹层新增 `Cash`（`From the cash drawer`）与 `Bank transfer`（`Outside the cash drawer`）两张可选卡片，默认按订单原收款渠道，确认文案包含金额和路径；新增 `web/src/utils/refund.ts`。验证：后端 e2e **135/135**、前端单测 12 文件 **53/53**、前后端构建通过（PWA 71 项 2452.54 KiB）；Playwright 实测银行退款弹层与详情、API 现金退款、1280×900 深色弹层，金额与路径均正确、控制台无错误。限制：本期仍为整单退款，不提供部分退款金额输入；财务分渠道退款仍按订单原收款渠道归类，未按 `cash / bank` 拆分。，新增 `Order.refundedFen`（`refunded_fen`，默认 0）记录实际退款金额，新增 `RefundMethod { cash, bank }` 与 `Order.refundMethod`（`refund_method`，可空枚举）；迁移 `6_add_refund_amount_method` 已将历史退款订单回填为 `refundedFen=payableFen`、`refundMethod=cash`。`POST /api/orders/:id/refund` 接收可选 `refundMethod`，未传时现金订单默认 `cash`、其他渠道默认 `bank`，非法值返回 400；退款事务内写入金额与路径。班次汇总 `refundFen` 统计全部退款，`cashRefundFen` 只统计 `refundMethod=cash` 的退款，`expectedCashFen = 现金收款 − 现金退款`，银行退款不再抵减钱箱；财务三表统一改用 `refundedFen` 作为退款金额。前端订单详情退款卡展示 `Refund amount` / `Refund method`，退款弹层新增 `Cash`（`From the cash drawer`）与 `Bank transfer`（`Outside the cash drawer`）两张可选卡片，默认按订单原收款渠道，确认文案包含金额和路径；新增 `web/src/utils/refund.ts`。验证：后端 e2e **135/135**、前端单测 12 文件 **53/53**、前后端构建通过（PWA 71 项 2452.54 KiB）；Playwright 实测银行退款弹层与详情、API 现金退款、1280×900 深色弹层，金额与路径均正确、控制台无错误。限制：本期仍为整单退款，不提供部分退款金额输入；财务分渠道退款仍按订单原收款渠道归类，未按 `cash / bank` 拆分。

- **手机扫码显式请求相机权限**：`cameraEnvironmentError` 不再因 `isSecureContext=false` 提前拦截，只要存在 `navigator.mediaDevices.getUserMedia` 就继续；`BarcodeScanner` 在启动扫码库前先调用 `getUserMedia({ facingMode: { ideal: 'environment' } })` 触发手机相机授权，`OverconstrainedError` 时回退默认摄像头，授权成功后停止临时轨道再交给 `html5-qrcode` 持续取流；扫码弹层新增 `Allow Camera when your phone asks.`，拒绝权限提示改为 `Allow Camera for Cobra POS in your browser or phone settings`。验证：前端单测 **51/51**、`npm run build` 通过（PWA 71 项 2449.62 KiB）；Playwright 在 390×844 实测 HTTP 5173 无 `getUserMedia`（提示 HTTPS、请求次数 0），HTTPS 5174 显式请求相机 2 次后出现扫描 video、无报错；模拟 `NotAllowedError` 时请求 1 次、扫描不启动并显示权限提示。限制：现代手机浏览器在 HTTP 下不暴露相机 API，必须使用 HTTPS 5174 并信任本地 CA。

- **员工六模块权限**：员工权限由原来的 `Inventory` / `Manager` 两项扩展为按模块自由勾选：`Inventory`、`Purchases`、`Suppliers`、`Categories`、`Finance`、`Staff management`，并保留 `Manager access` 作为全模块快捷选项。`User` 新增 `can_manage_purchases` / `can_manage_suppliers` / `can_manage_categories` / `can_manage_finance` / `can_manage_staff`，迁移 `5_add_staff_module_permissions` 已应用。服务端 `ModuleAccessGuard` 按 `@RequirePermission` 校验库存、采购、供应商、分类写接口、财务与员工管理，权限每次请求从数据库实时读取；`/api/categories` 读取对所有登录员工开放，商品写接口仍限店长。前端 `StaffView` 支持创建与 `Edit access` 时多选六项，`SettingsView` 和六个模块路由按 `auth.can()` 显示与拦截。验证：后端 e2e **134/134**（`--runInBand`）、前端单测 **50/50**、前后端构建通过（PWA 71 项 2448.62 KiB）；Playwright 创建仅含 Inventory / Purchases / Suppliers 的店员，服务端对应接口 200、Categories / Finance / Staff 接口 403，页面可进入前三个模块、其余模块回退 Settings；Add staff 弹层实测 6 个模块 + Manager access。Android 已安装 PWA 若仍显示旧版两项权限，需要完全关闭并重开一次以加载新 Service Worker 缓存。

- **POS 商品卡价格防重叠**：`.card__meta` 增加 `flex-wrap`，价格改为可伸缩宽度；即使极窄卡片或更长金额，加号会换行而不会覆盖价格。验证：320 / 360 / 390 / 412 / 480 / 600 / 768 / 1280 八种宽度全部价格完整、无横向溢出、控制台无错误；320 为 2 列，360–430 为 3 列，480 起 4 列，600 起 5 列，桌面 4 列。Android 旧截图中的 4 列截断属于 PWA 缓存旧包，关闭并重开应用后生效。

- **POS 商品卡手机屏幕适配**：收银台商品网格由固定 4 列改为 `repeat(auto-fill, minmax(104px, 1fr))`，窄屏自动降为 3 列、320px 降为 2 列；480px 起 4 列、600px 起 5 列，桌面保留购物车侧栏 4 列。卡片正文与价格行补 `min-width: 0`，价格字号从 10px 提到 12px（桌面 13px）并使用等宽数字；搜索占位缩短为 `Search name, barcode or #`。验证：前端单测 **46/46**、`npm run build` 通过（PWA 71 项 2444.46 KiB）；Playwright 在 320 / 360 / 390 / 412 / 480 / 600 / 768 / 1280 八种宽度实测 **全部价格完整显示、无与加号重叠、无横向溢出**，控制台无错误。列数分别为 2 / 3 / 3 / 3 / 4 / 5 / 5 / 4，360px 卡宽 106.7px、价格与加号间距 8.8px。

- **修复店员付款凭证上传 + POS 文案**：`POST /api/uploads` 由仅店长改为登录员工可用，保留图片类型、2MB 限制与未登录 401 校验，收银员结算上传 Kpay / Wave 付款截屏不再返回 403。Checkout 空购物车按钮与返回按钮 aria 改为 `Back to POS`，辅助文案改为 `Add products in POS to start a sale.`，`/register` 的页面标题改为 `POS`。验证：后端 e2e **130/130**（店员上传付款凭证 201、未登录 401）、前端单测 **46/46**、前后端构建通过（PWA 71 项 2444.31 KiB）；Playwright 以 staff 账号完成 Americano → Checkout → Kpay → 上传 PNG，`POST /api/uploads` 返回 201 并出现预览，页面无「无权访问」、控制台无错误；空购物车页显示 `Back to POS`。

- **Add staff 权限勾选与随机员工号**：新增迁移 `4_add_user_inventory_permission`，`User` 增加 `can_manage_inventory`（默认 false）；`POST /api/users` 支持 `role` 与 `canManageInventory`，Manager 自动拥有库存权限。新增 `InventoryAccessGuard`，入库 / 出库 / 盘点允许店长或获授权店员，采购与商品等其余店长能力不变；JWT 会话、用户列表与前端 `AuthUserDto` / `UserDto` 均返回权限。员工号由顺序递增改为 `crypto.randomInt(10000000, 100000000)` 随机 8 位，占用检测 + P2002 重试。Staff 页 Add staff 弹层新增 `Inventory permission` / `Manager permission` 两个自绘复选框，Manager 勾选后库存权限显示为已包含并禁用；员工卡为获授权店员显示 `Inventory` 标签；`InventoryView` 按权限放开入库 / 出库 / 盘点入口。同时将 Vant locale 设为 `en-US`，修正弹窗按钮默认中文。验证：后端 e2e **129/129**、前端单测 **46/46**、前后端构建通过（PWA 71 项 2444.33 KiB）；Playwright 实测权限勾选、Manager 联动、随机账号 `29921845`、创建后 `Inventory` 标签、390×844 / 1280×900 / 深色弹层与英文 `Confirm`，控制台无错误。限制：权限仅在创建时设置，既有员工默认无库存权限；后续如需修改权限需另行扩展。

- **全站开关重设计**：`global.css` 将全部 `.van-switch` 统一为 52×32 的双态控件，滑块 24px；关闭态为中性轨道 + 短横，开启态为主色轨道 + 对勾，深色模式使用 `on-primary` 深色滑块与浅色勾；补齐 hover 阴影、`focus-visible` 2px 主色轮廓，并将点击热区扩至 64×44。同步覆盖 Settings、Printer、Categories、Product detail / edit、Payment accounts 与退款回补等 8 处开关。验证：前端单测 **46/46**、`npm run build` 通过（PWA 71 项 2439.05 KiB）；Playwright 在 Settings 浅色 / 深色与 Payment accounts 实测轨道 52×32、滑块 24×24、开启位移 20px，布局无溢出、控制台无错误。

- **Staff 页搜索与操作精简**：移除 Team accounts 列表下方重复的 `Add staff` 按钮，只保留右上角新增入口；在 Team accounts 上方新增 56px 搜索栏，按姓名或工号（`user.account`）本地过滤，忽略大小写、支持工号片段；hero 摘要在有查询时显示 `N match(es) · total`，无结果显示 `No matches` 空态。新增 `web/src/utils/staff.ts` 与 4 项单测。验证：前端单测 **46/46**、`npm run build` 通过（PWA 71 项 2437.40 KiB）；Playwright 以 manager 权限 mock 列表在 390×844、1280×900 与深色模式核对姓名 / 工号搜索、无结果空态及底部按钮移除，控制台无错误。

- **登录页视觉整理（unslop / Counter access）**：在不改页面结构（品牌块 → 一行说明 → Staff ID / Password → 记住登录 → Sign in → 忘记密码 → 页脚）的前提下，将 `point_of_sale` 图标块替换为 **48px 真实 Cobra Logo**（唯一高饱和品牌标记），`Cobra POS` 由 32px/700 降为 26px/600，说明改为 `Staff access`；工号字段改为 `Staff ID`（`badge` 图标、8 位等宽数字、占位 `8 digits`），密码移除重复占位，提交按钮去掉 `login` 图标，忘记密码改为中性文字链接（hover 才转蓝并加下划线），页脚文案收紧并保留分隔线；复选框改为 20px 自绘（checked 使用 primary、focus-visible 描边），remember / forgot 触控高度补到 44px。验证：前端单测 **42/42**、`npm run build` 通过（PWA 71 项 2436.14 KiB）；Playwright 在 390×844、1280×900、320×568 与深色模式截图核对，报错态文案与间距正常，页面无横向溢出、控制台无错误。

- **单设备登录限制**：新增迁移 `3_add_single_device_session`，`User` 增加 `active_session_id` / `active_device_id` / `active_device_name` / `active_session_at`。登录改为事务内行锁校验活动会话：同设备重登复用原会话，其他设备返回 **409** 并提示 “This account is already signed in on Chrome on Windows. Sign out on that device first, then sign in here.”；access / refresh JWT 均携带 `sid`，JWT 守卫与刷新接口校验会话一致性，旧 token 自动 401。新增 `POST /api/auth/logout`，仅清除与当前 token 匹配的会话。前端新增 `utils/device.ts`（localStorage + cookie 持久化设备 ID，UA 归纳设备名），登录携带设备信息；Settings / 交班 / 改密退出均调用服务端 logout；登录冲突改为 `Already signed in` 对话框。验证：后端 e2e **127/127**、前端单测 **42/42**、前后端 `npm run build` 通过；Playwright 双浏览器上下文实测第二设备登录被 409 拦截并弹窗，原设备退出后旧 token 401、第二设备登录成功。限制：设备身份基于浏览器存储（清空站点数据会被判为新设备）；原设备离线退出无法释放服务端会话；升级后旧 token 全部失效，需要重新登录一次。

- **Settings 列表对齐 Orders 卡片间距**：设置页每个设置项由合并分组改为独立卡片，移动端左右留白 **12px**、卡间距 **12px**、圆角 **24px**、最小高度 **76px**，内边距与图标尺寸对齐订单卡；桌面 `settings__main` 放宽至 1024px，列表实际宽 **976px**、外边距 24px。Store / Sync 卡片圆角同步为 24px。验证：前端单测 **37/37**、`npm run build` 通过；Playwright 在 390×844 实测首个设置卡 x=12 / 366×76 / 24px / gap 12，1280×900 实测 x=152 / 976×76 / 24px / gap 12，控制台无错误。

- **购物车为空时隐藏底部 Cart 条**：收银台移动端 `.cartbar` 改为 `v-if="cart.count > 0"`，空购物车不再显示禁用状态的 `Cart · 0 item(s)` 与 `Checkout`；加入商品后购物车条恢复显示，金额与件数正常。验证：前端单测 **37/37**、`npm run build` 通过；Playwright 在 390×844 实测空车 `.cartbar` 数量为 0，点击 `Add Americano to cart` 后为 1，内容为 `Cart · 1 item(s) / MMK 3,500 / Checkout`，控制台无错误。

- **iPhone Safari 扫码相机修复**：定位为局域网 `http://<IP>:5173` 不是安全上下文，iOS 不暴露 `navigator.mediaDevices`，与权限设置无关。新增 `scripts/generate-local-cert.ps1` 生成本地 CA 与含局域网 IP SAN 的开发证书，并提供 iPhone 安装用 `.mobileconfig`；Vite 新增 `npm run dev:https`（5174）与证书 MIME 处理。扫码组件增加 HTTPS / API 可用性预检，`NotAllowedError`、无相机、相机被占用分别转成英文可操作提示，收银台改用弹窗展示完整原因。验证：前端单测 **37/37**、`npm run build` 通过；Playwright 使用局域网地址实测 HTTP 下 `isSecureContext=false`、点击扫码弹出 HTTPS 提示，HTTPS 下 `isSecureContext=true` 且扫码区域正常启动，控制台无错误。

- **商品搜索支持名称 / 条码 / 商品编号**：收银台与 Products 搜索框提示统一为 `Search name, barcode or product #`；收银台本地搜索新增条码与商品编号匹配，纯数字或 `#<id>` 命中商品编号时优先只返回该商品，避免条码子串干扰；Products 接口 `keyword` 先按商品编号精确匹配（存在即只返回该商品），否则继续按名称 / 条码模糊查询；Products 卡片副标题展示 `#<id>`，收银台商品详情新增 `Product #`。验证：前端单测 **35/35**、后端 e2e **125/125**、前后端 `npm run build` 通过（PWA 70 项 2431.82 KiB）；Playwright 以 Americano（id 1、条码 `6901234567890`）实测名称 / 条码 / `1` / `#1` 均只命中 1 条、无匹配为 0 条，两页占位文案正确，控制台无错误。

- **Orders / Products 列表卡片化**：Orders 按参考图改为浅蓝 `Download today's orders` 胶囊按钮（`primary-container`、56px 高）、独立 24px 圆角订单卡、12px 卡间距；卡内显示 `Order #<id>`、`时间 · MMK 金额 · 收款方式` 与右侧箭头，退款标签保留；`This Week` 文案改为 `This week`。Products 同步改为独立圆角卡、12px 外留白与 12px 卡间距，搜索框与分类 chips 左右对齐 12px；桌面端两页列表统一为 976px 内容宽、24px 外边距。验证：前端单测 **34/34**、后端 e2e **124/124**、`npm run build` 通过（PWA 70 项 2431.19 KiB）；Playwright 在 390×844 与 1280×900 下确认订单卡 366×76 / 桌面 976×76、24px 圆角、12px 间隙、下载按钮 56px 高，Products 卡片同宽同间距，控制台无错误。

- **悬浮导航与页面精简**：桌面顶部导航改为悬浮胶囊条（距顶 12px、最大宽 1180px、`border-radius: 50px`、描边与投影），移动端底部导航同步改为左右各留 12px 的悬浮胶囊（高 64px、`border-radius: 50px`），并按新高度调整 `page--tabbed` 顶部留白；新增 `--cobra-nav-shadow` 明暗主题投影。Orders 与 Products 页面删除重复的 `Open navigation` 汉堡按钮及对应 action sheet（导航已由顶部/底部导航承担）。验证：前端单测 **34/34**、后端 e2e **124/124**、`npm run build` 通过（PWA 70 项 2431.13 KiB）；Playwright 在 1280×900、1024×768、390×844 下确认导航位置、圆角 50px、阴影与无溢出，Orders / Products 无汉堡按钮，控制台无错误。

- **品牌 Logo 与付款凭证上传压缩**：Settings 页右上角字母头像替换为已选定的 Cobra Logo（`web/public/brand/cobra-logo.png`，512×512 透明 PNG，蓝紫到青绿 S 形丝带环）。新增 `web/src/utils/imageUpload.ts`，在 `uploadImage()` 调用 `/api/uploads` 前对超过 2MB 的图片按最长边 2400px、渐进 JPEG 质量压缩，低于 2MB 的文件原样上传；付款凭证与商品图上传共用该逻辑。验证：前端单测 **34/34**（新增尺寸适配与压缩判定 3 项）、后端 e2e **124/124**、`npm run build` 通过（PWA 70 项 2431.92 KiB）；Playwright 以 3.53MB、2000×1500 相机尺寸 JPEG 走 Kpay 凭证上传，服务端接收 1.67MB 并返回 201，确认按钮可用，Settings Logo 加载 512×512 且控制台无错误。

- **P2-2 收银台商品卡与商品图**：收银台商品网格改为每行 4 个，移动端卡片同步压缩图片、字号与加购按钮；点图片或商品名只打开商品详情底部弹层（分类、价格、库存、单位、条码），不再直接加购，只有 `+` 与详情页 `Add to cart` 才进购物车。商品图改为本地实物图 `/products/*.jpg`，覆盖 Americano / Latte / Cheesecake / Croissant / Water，种子数据同步更新，并将 `jpg/jpeg/webp` 纳入 PWA 预缓存。验证：前端单测 **31/31**、后端 e2e **124/124**、`npm run build` 通过（PWA 69 项 2296.35 KiB）；Playwright 在 390×844 与 1280×900 下确认首行 4 个、点名称 / 图片购物车不变、详情弹层与加购正常，控制台无错误。
- **P2-2 收银台导航与分类管理**：收银台标题改为 `Cobra POS`，底栏首个 tab 改为 `POS`；移除收银台头部的班次菜单与无用的会员入口，将 `Sign out` 移到 Settings 页面最下方（保留离线待传订单二级确认）。Settings 店长分组新增 `Categories` 入口，落到 `/settings/categories`，复用既有 `categories` 表与 `/api/categories` 接口，支持新增 / 编辑 / 删除、排序与启用停用；分类仍实时驱动收银台分类 tab。验证：前端单测 **28/28**、后端 e2e **124/124**、`npm run build` 通过；Playwright 实测新增分类后收银台数据同步、删除后回落，控制台无错误。
- **P2-2**：Material 3 Expressive 全站改造完成。`global.css` 自建完整 M3 色彩 / 形状 / 动效 token 与 Vant 覆盖，`App.vue` 增加路由过渡，`TabBar` 改为桌面 topnav + 移动 M3 navigation bar；20 个页面全部改为自定义 appbar、M3 tabs / chips / 卡片 / bottom sheet 与 pill 按钮，保留原有筛选、分页、导出、权限、退款、离线、打印与财务逻辑。Material Symbols Rounded 换为完整 375 KB woff2（4,425 glyphs），解决新增图标缺失。验证：前端单测 **28/28**、后端 e2e **124/124**、`npm run build` 通过（PWA 62 项 2075.01 KiB）；Playwright 覆盖浅色桌面 / 移动与深色移动共 20+ 页面，控制台无错误。修正 Products 桌面内容宽度、库存低库存数字对比度与采购移动端 tabs 溢出。
- **P2-1**：财务三表（简化口径）落地（对齐 PRD 4.17）。后端新增 `FinanceModule`，提供利润表 / 资产负债表 / 现金流量表、费用查询与录入 5 个接口，全部仅店长；利润表按期间毛销售 − 退款，成本按商品当前成本价并扣除退款成本，费用手工录入后计入净利润；现金流量表汇总订单收款、退款、已完成采购与费用；资产负债表按时间点计算货币资金、按库存流水回推的存货、未结采购应付与所有者权益。前端新增 `FinanceView`（三 tab、日期范围、分渠道明细、费用录入、CSV 导出）并在设置页加入店长入口；新增 `api/finance.ts`、`utils/csv.ts`、`utils/date.ts`。验证：后端 e2e **124/124**（财务 13 项）、前端单测 **28/28**、前后端构建通过；本机 Chrome 手工验收三表、费用录入与 CSV 导出通过，验收后修正 Balance 页日期标签与 `Cash & equivalents` 口径提示。限制：无期初余额 / 应收 / 税费，成本用当前 `costFen`，采购以 `done + createdAt` 作为付款，退款仅整单且跨期不追溯，存货依赖库存流水。
- **P1-5**：整单退款落地（对齐 PRD 4.6 / 4.15）。新增迁移 `2_add_order_refund_fields`：`Order` 增加 `refunded_at` / `refund_reason` / `refunded_by` / `restocked` 与退款人外键，`StockLogType` 增加 `refund_in`。后端新增 `POST /api/orders/:id/refund`（`@Roles(Role.manager)`，原因必填、默认回补库存、可关闭），事务内条件更新防重复退款，行锁回补库存并写 `refund_in` 流水；订单置 `refunded` 后现有班次汇总自动计算 `refundFen` / `cashRefundFen` / `expectedCashFen`。前端订单详情新增店长退款入口、原因与回补开关、二次确认及退款信息展示；库存流水增加 `Refund in`。验证：后端 e2e **111/111**、前端单测 **23/23**、`npm run build` 通过。限制：本期仅整单退款；闭班后再退款不回溯已落库的闭班汇总，需异常订单人工对账。
- **P1-4**：蓝牙热敏打印落地（对齐 PRD 4.12）。新增 `web/src/printer/escpos.ts`（ESC/POS 初始化 / 对齐 / 加粗 / 字号 / 走纸 / 切纸）、`receipt.ts`（58mm 32 字符 / 80mm 48 字符小票与 HTML 回退）、`bluetooth.ts`（Web Bluetooth 设备选择、GATT 服务枚举、可写特征自动发现、20 字节分块、断线回调、`getDevices` 免选择重连）与 `stores/printer.ts`（缓存 `deviceId` / 名称 / 纸宽 / 自动打印开关、串行打印队列）。设置页新增 Printer 子页（配对 / 重连 / 断开 / 测试打印 / 忘记设备 / 自动打印 / 纸宽 / 实际 service 与 characteristic UUID / 兼容性提示）；结算成功后自动打印（失败只 toast，不阻塞下单）；订单详情支持蓝牙补打与浏览器打印 / PDF；离线队列补传成功后自动补打（`SyncResult.syncedOrders`）。兼容常见 BLE 打印服务 0xFF00 / 0xFFE0 / 0x18F0 / 0xFEE7 / Microchip，但真机 RPB 300 若为 Classic SPP 则无法被 Web Bluetooth 发现，需 BLE 机型或浏览器打印。验证：前端单测 **23/23**、`npm run build` 通过；Playwright 注入假 BLE 设备跑通配对 → 测试打印 → 刷新重连 → 断开，并以 mock API 跑通加购 → 现金结算 → 自动出票（含单号 / 店名 / 找零）。**真机打印未验收**（打印机不在身边）。
- **P1-3**：PWA 离线与同步落地（对齐 PRD 4.17）。`vite-plugin-pwa`（autoUpdate / manifest / 192·512 图标 / 预缓存 58 项壳层 / `/uploads` CacheFirst）+ 纯前端离线层：IndexedDB 存 `catalog`、`payment_accounts` 快照与 `pending_orders` 队列（`clientOrderNo` 主键，含明细/金额/经办人/attempts/lastError/status）；收银台断网回落快照并显示 Offline 横幅，条码支持本地兜底；结算离线或请求超时自动入队并提示「联网后自动上传」，二维码渠道离线时明确提示无凭证；同步引擎在启动 / `online` / 30s 轮询时串行补传，成功出队、4xx 标记 failed、401 停止、网络错误保留 pending；设置页新增 Offline Orders（待传/失败计数、最近错误、单条重试/放弃、全部失败重试、他班次归属提示），交班与退出登录前提示未上传订单。新增 `web/src/offline/db.ts`、`sync.ts`、`errors.ts`、`stores/offline.ts`、`views/OfflineOrdersView.vue`，`http.ts` 错误附带状态码；新增 Vitest + fake-indexeddb 单测 12 项。验收：`npm test` 12/12、后端 e2e 103/103、`npm run build` 通过；Playwright 实测断网刷新仍可浏览/收银/入队，恢复网络后 1 单自动补传且服务端仅落一单、库存流水正确。
- **P1-2**：采购与供应链落地（对齐 PRD 4.16）。后端新增 `SuppliersModule`（`GET /api/suppliers` 分页 + 关键词 / 状态过滤，`POST` / `PATCH` 新增编辑与启停，写操作限 `manager`）与 `PurchasesModule`（`POST /api/purchases` 生成唯一单号并服务端算合计、`GET /api/purchases` 分页 + 供应商 / 状态 / 时间过滤、`GET /:id`、`POST /:id/receive` 事务内**行锁**增库存 + 按进价更新 `costFen` + 写 `StockLog(purchase_in)` + 累加 `receivedQty` 并推进 `pending → partial → done`、`POST /:id/cancel`、`GET /export` UTF-8 BOM CSV）。新增幂等迁移 `1_add_foreign_keys` 补齐 12 条外键（修复本地库历史 MyISAM 建表导致外键缺失），并修正 orders / inventory / shifts 套件清理逻辑（兜底删除测试用户名下订单、删商品前清理 `stock_log`、开班前清理遗留未结束班次）。前端重写 `SuppliersView`（列表 / 搜索 / 启停 / 新增编辑浮层）与 `PurchasesView`（状态与供应商筛选、新建采购单、详情、部分收货「Fill all」、取消、CSV 导出、低库存跳转预填），新增 `api/suppliers.ts` / `api/purchases.ts`，设置页加入 Purchases / Suppliers 入口，`InventoryView` 行操作新增「Add to purchase」。后端 e2e **103/103**（9 套件，新增 `purchases.e2e-spec.ts` 18 项，连续两轮全绿），前端 `npm run build` 通过。
- **P1-1**：库存与进销存落地（对齐 PRD 4.15，基础版单仓库）。后端新增 `InventoryModule`（`GET /api/inventory` 总览含当前库存 / 成本价 / 库存金额 = 成本价 × 库存 / 安全库存，分页 + 关键词 / 分类 / `lowStock` 过滤且低库存标记 `lowStock`；`POST /api/inventory/in|out|check` 写操作限 `manager`，入库可同步更新成本价、出库不足 400「库存不足」、盘点仅对差异项写流水；`GET /api/inventory/logs` 流水含商品与经办人，按 `productId` / `type` / 时间过滤），新增行锁助手 `common/prisma-lock.ts`（`SELECT ... FOR UPDATE`）；`OrdersService.create` 改造为事务内**行锁扣减库存**并写 `StockLog(sale_out, refType='order')`，库存不足整单回滚。前端重写 `InventoryView`（库存总览列表 + 低于安全库存高亮 / `Low` 角标 + 关键词搜索 + `Low stock only` 过滤 + 行操作浮层：手动入库 / 出库 / 盘点 / 库存流水）、新增 `api/inventory.ts`，设置页新增「Inventory」入口。后端 e2e **85/85**（8 套件，新增 `inventory.e2e-spec.ts` 16 项）通过，前端 `npm run build` 通过。
- **P0-8**：桌面端响应式布局落地（对齐 PRD 4.19）。以纯 CSS 媒体查询（`@media (min-width: 1024px)`）实现同一套 Web 的桌面适配，不改动任何脚本逻辑：`global.css` 桌面外壳改为 `#app` 全宽并新增 `.page--tabbed`（固定顶栏预留 56px）与 `.page--narrow`（内容限宽 1024px 居中）；`TabBar` 在移动端维持底部 `van-tabbar`，桌面端隐藏底部栏并切换为固定顶部导航 `topnav`；`RegisterView` 收银台桌面端改为三栏（左分类 200px 纵向列表 / 中商品网格 `repeat(auto-fill, minmax(150px, 1fr))` 多列 / 右常驻购物车 340px 含明细 + 合计 + 结算，移动端保留底部 `.cartbar`）；`OrdersView`/`ProductsView`/`SettingsView` 加 `page--tabbed page--narrow`，其余子页（订单详情、结算、商品详情/编辑、门店信息、收款账号、交班对账、员工、修改密码等）加 `page--narrow`。无后端改动；前端 `npm run build` 通过。
- **P0-7**：设置 / 门店信息 / 交班对账落地。后端新增 `StoreModule`（`GET /api/store` 登录可读、`PATCH /api/store` 限 manager，空白字段落 null，`Store` 单条记录 `findFirst orderBy id asc`）；`ShiftsModule.end()` 改造为**交班对账**（入参 `{ cashCountedFen, diffNote? }`，实盘现金为空 400、差异非 0 无备注 400、重复交班 409、非本人 403；`buildSummary` 新增 `cashRefundFen`/`expectedCashFen`，落库各渠道收款 + 退款 + 订单数 + `cashCountedFen`/`cashDiffFen`/`diffNote`）。前端重写 `SettingsView`（打印小票 / 离线模式开关 + 门店信息 / 收款账号 / 交班对账入口 + 仅店长可见员工管理 + 关于版本号）、`StoreInfoView`（只读展示 + 复制地址 + 店长编辑浮层）、`ShiftCloseView`（本班次汇总 → 录入实盘现金 → 实时差异 Matched/Over/Short → 备注校验 → 二次确认交班 → 清会话回登录）、`StaffView`（员工列表 + 新增店员展示账号/初始密码 + 重置密码 / 启用停用，店长行不可操作）、`PaymentAccountsView`（4 渠道开关 + 商户号 / 二维码上传，店员只读）；新增 `api/store.ts`、`api/users.ts`，`api/shifts.ts` 补 `endShift`/`ShiftCloseResultDto`。后端 e2e **69/69**（7 套件）通过，前端 `npm run build` 通过。
- **P0-6**：订单列表 / 详情 / CSV 导出落地。后端 `OrdersModule` 扩展（`GET /api/orders` 追加 `minFen/maxFen` 金额区间过滤；新增 `GET /api/orders/export` 返回 UTF-8 BOM 的 CSV（`Content-Disposition` 文件名 `orders_<from>_<to>.csv`，空时间段 400、超 10000 条提示分段；`week` 口径对齐 PRD 为「本周一 00:00 起」）；前端实现 `OrdersView`（Today / This Week / All 标签 + 收款方式 / 金额区间筛选 + 触底分页 + 下拉刷新 + 全宽导出按钮，All 用 `van-calendar` 选范围）、`OrderDetailView`（概要 / 明细 / 金额 / 凭证大图预览）、`api/orders.ts` 增 `exportOrders` 与 `minFen/maxFen`、`http.ts` 支持 Blob 错误体提取提示，结算成功改为跳转订单详情。后端 e2e **57/57**（5 套件）通过，前端 `npm run build` 通过。
- **P0-5**：结算与收款（现金 + 收款码 + 凭证）落地。后端新增 `OrdersModule`（`POST /api/orders` 服务端事务内**重算金额**、明细快照 name/priceFen/qty/amountFen、`orderNo` 唯一、`clientOrderNo` 幂等去重、归属当前 `open` 班次；`GET /api/orders` 分页 + `range` + `payChannel` 过滤；`GET /api/orders/:id` 含 items/user）与 `PaymentAccountsModule`（4 渠道固定顺序、缺失补齐；`GET` 登录可读、`PATCH /:channel` 限 manager）；前端重写 `CheckoutView`（明细 `van-swipe-cell` 左滑删除 / 改数量、启用渠道选择、现金浮层实收找零校验、三方收款码浮层 + 凭证上传、下单后清空回收银台）、`api/orders.ts` / `api/payment-accounts.ts` / `shifts.startShift`，并在 `RegisterView` 进台时自动 `ensureShift`。后端 e2e **52/52**（5 套件）通过，前端 `npm run build` 通过。
- **P0-4**：收银台（浏览 / 加购 / 扫码）落地。后端新增 `CatalogModule`（`GET /api/catalog` 一次性返回启用分类 + 在售商品，供当班预加载）；前端重写 `RegisterView`（应用栏左侧菜单「Current shift / Sign out」、商品名搜索、分类标签横向滚动、两列商品网格（售罄置灰 + 角标）、点击卡片加购、底部购物车行显示件数与合计并进入结算）、新增 `BarcodeScanner` 组件（html5-qrcode 摄像头扫码，**按需动态加载** 避免首屏膨胀）与扫码枪（HID 键盘）监听、`catalog`/`shifts` API 与 `money` 复用。后端 e2e **37/37**（4 套件）通过，前端 `npm run build` 通过。
- **P0-3**：商品与分类（含图片）落地。后端新增 `CategoriesModule`（分类 CRUD，删除有商品时 409）、`ProductsModule`（分页/分类/关键词/`onSale` 过滤、条码定位、CRUD 写操作限 manager、条码冲突 409、下架软删除）、`UploadsModule`（multer 图片上传 ≤2MB，落 `uploads/` 并静态托管 `/uploads`）；前端新增分类/商品/上传 API 与 `ProductsView`（网格 + 搜索 + 分类筛选 + 分类管理浮层）、`ProductDetailView`（详情/编辑/下架）、`ProductEditView`（表单 + 图片上传预览 + 分类选择），并新增 `formatMoney` 工具与 `/uploads` 开发代理。后端 e2e **30/30**（3 套件）通过，前端 `npm run build` 通过。
- **P0-2**：认证 / 登录当班 / 员工管理落地。后端新增 `AuthModule`（`login` / `refresh` / `change-password`）、`UsersModule`（店员账号自动生成、重置密码）、`ShiftsModule`（`start` / `current` / `end`）与 `JwtStrategy`、`JwtAuthGuard`、`RolesGuard`；前端新增 `SignInView`、`ChangePasswordView`、路由守卫、axios 401 处理，`auth` store 接入真实登录与「记住登录」。数据库已落库（`cobra_pos`，14 表 + 种子数据）；后端 e2e **14/14** 通过，前端 `npm run build` 通过。
- **P0-0 / P0-1**：初始化 Git 仓库；新增 `AGENTS.md`；搭建 `server`（NestJS + Prisma，含 `/api/health` 与统一响应/异常包装）与 `web`（Vue3 + Vant4，含路由骨架、TabBar、axios 封装、auth/cart store）脚手架；落地 14 张表的 Prisma 数据模型、初始迁移 SQL（`0_init`）与种子数据；后端 `npm run build` 与 e2e 测试（2/2）通过，前端 `npm run build` 通过。


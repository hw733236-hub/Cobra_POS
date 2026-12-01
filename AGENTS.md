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
- 已知环境适配：本机 Windows Application Control 策略会拦截 Rollup 原生命令，`web` 暂以 `rollup` 的 WASM 别名（`npm:@rollup/wasm-node`）替代，普通环境亦可正常工作。
- Prisma 迁移：`server/prisma/migrations/0_init` 为初始迁移；本地库 `cobra_pos`（WAMP MySQL 8.4.7，`D:\wamp64`）已执行迁移并灌入种子数据，新增迁移后执行 `npx prisma migrate deploy` 与 `npm run prisma:seed`。

# 里程碑进度

| 优先级 | 里程碑 | 状态 |
| --- | --- | --- |
| P0-0 | 工程脚手架（前后端） | ✅ 已完成 |
| P0-1 | 数据模型 + 初始迁移 | ✅ 已完成 |
| P0-2 | 认证 / 登录当班 / 员工管理 | ✅ 已完成 |
| P0-3 | 商品与分类（含图片） | ✅ 已完成 |
| P0-4 | 收银台（浏览 / 加购 / 扫码） | ✅ 已完成 |
| P0-5 | 结算与收款（现金 + 收款码 + 凭证） | ✅ 已完成 |
| P0-6 | 订单列表 / 详情 / CSV 导出 | ⏭ 下一步 |
| P0-7 | 设置 / 门店信息 / 交班对账 | ⬜ 待开始 |
| P0-8 | 桌面端响应式布局 | ⬜ 待开始 |
| P1-1 | 库存与进销存 | ⬜ 待开始 |
| P1-2 | 采购与供应链 | ⬜ 待开始 |
| P1-3 | PWA 离线与同步 | ⬜ 待开始 |
| P1-4 | 蓝牙热敏打印 | ⬜ 待开始 |
| P1-5 | 退款 | ⬜ 待开始 |
| P2-1 | 财务三表（简化口径） | ⬜ 待开始 |

# 下一步计划：P0-6（订单列表 / 详情 / CSV 导出）

**目标**：店员与店长可按时间段 / 收款方式 / 金额区间查看订单列表、进入订单详情核对明细与收款凭证，并将指定时间段的订单导出为 CSV（对齐 PRD 4.5 / 4.6；退款不在本期，归 P1-5）。

**后端（server/）**
1. `OrdersModule` 扩展（复用已有 `GET /api/orders`、`GET /api/orders/:id`）：
   - `GET /api/orders`：追加金额区间过滤 `minFen / maxFen`（对齐 PRD 4.5「按金额区间」筛选）。
   - `GET /api/orders/export`：入参 `from / to`（ISO 日期，含边界）；返回 `text/csv`（**UTF-8 with BOM**），`Content-Disposition` 附文件名 `orders_<from>_<to>.csv`；字段：订单号、下单时间、收银员、商品明细（名称×数量×单价）、小计、优惠、应收、收款方式、**收款凭证链接**、订单状态；空数据 400「该时间段暂无订单」；结果 >10000 条 400 提示分段导出。
2. 测试：e2e 覆盖导出（响应头 `text/csv` + BOM 前缀、表头与行内容、空数据 400、`from > to` 400）、列表金额区间过滤、无 token 401。

**前端（web/）**
1. `OrdersView`（订单列表）：时间段标签 Today / Week / All + 筛选（收款方式 / 金额区间）、下拉刷新 + 触底加载（每页 20），列表项展示订单号 / 时间 / 金额 / 收款方式，点击进入详情；底部全宽「Download orders」按钮，导出范围**跟随当前标签**（Today / Week 直接导出，All 弹出 `van-calendar` 选起止日期）。
2. `OrderDetailView`（订单详情）：概要（订单号 / 时间 / 收款方式 / 门店）+ 明细（商品名、单价 × 数量、小计）+ 金额汇总（小计 / 优惠 / 应收）+ 收款凭证缩略图（`van-image-preview` 看大图；现金订单显示「Cash payment, no proof」）。
3. `api/orders.ts` 补充 `exportOrders(from, to)`（`responseType: 'blob'`，前端触发下载）与 `minFen / maxFen` 查询参数。
4. 路由新增 `/orders`、`/orders/:id`；TabBar `selected=orders`；结算成功（P0-5）由回收银台改为跳转订单详情。

**验收**：可切换 Today / Week / All 查看订单并触底分页、下拉刷新；按收款方式 / 金额区间筛选生效；点击进入详情可核对明细、金额与凭证大图；导出可得 Excel 可直接打开的 CSV（含凭证链接），空时间段有提示、超量有分段提示。

# 变更日志

- **P0-5**：结算与收款（现金 + 收款码 + 凭证）落地。后端新增 `OrdersModule`（`POST /api/orders` 服务端事务内**重算金额**、明细快照 name/priceFen/qty/amountFen、`orderNo` 唯一、`clientOrderNo` 幂等去重、归属当前 `open` 班次；`GET /api/orders` 分页 + `range` + `payChannel` 过滤；`GET /api/orders/:id` 含 items/user）与 `PaymentAccountsModule`（4 渠道固定顺序、缺失补齐；`GET` 登录可读、`PATCH /:channel` 限 manager）；前端重写 `CheckoutView`（明细 `van-swipe-cell` 左滑删除 / 改数量、启用渠道选择、现金浮层实收找零校验、三方收款码浮层 + 凭证上传、下单后清空回收银台）、`api/orders.ts` / `api/payment-accounts.ts` / `shifts.startShift`，并在 `RegisterView` 进台时自动 `ensureShift`。后端 e2e **52/52**（5 套件）通过，前端 `npm run build` 通过。
- **P0-4**：收银台（浏览 / 加购 / 扫码）落地。后端新增 `CatalogModule`（`GET /api/catalog` 一次性返回启用分类 + 在售商品，供当班预加载）；前端重写 `RegisterView`（应用栏左侧菜单「Current shift / Sign out」、商品名搜索、分类标签横向滚动、两列商品网格（售罄置灰 + 角标）、点击卡片加购、底部购物车行显示件数与合计并进入结算）、新增 `BarcodeScanner` 组件（html5-qrcode 摄像头扫码，**按需动态加载** 避免首屏膨胀）与扫码枪（HID 键盘）监听、`catalog`/`shifts` API 与 `money` 复用。后端 e2e **37/37**（4 套件）通过，前端 `npm run build` 通过。
- **P0-3**：商品与分类（含图片）落地。后端新增 `CategoriesModule`（分类 CRUD，删除有商品时 409）、`ProductsModule`（分页/分类/关键词/`onSale` 过滤、条码定位、CRUD 写操作限 manager、条码冲突 409、下架软删除）、`UploadsModule`（multer 图片上传 ≤2MB，落 `uploads/` 并静态托管 `/uploads`）；前端新增分类/商品/上传 API 与 `ProductsView`（网格 + 搜索 + 分类筛选 + 分类管理浮层）、`ProductDetailView`（详情/编辑/下架）、`ProductEditView`（表单 + 图片上传预览 + 分类选择），并新增 `formatMoney` 工具与 `/uploads` 开发代理。后端 e2e **30/30**（3 套件）通过，前端 `npm run build` 通过。
- **P0-2**：认证 / 登录当班 / 员工管理落地。后端新增 `AuthModule`（`login` / `refresh` / `change-password`）、`UsersModule`（店员账号自动生成、重置密码）、`ShiftsModule`（`start` / `current` / `end`）与 `JwtStrategy`、`JwtAuthGuard`、`RolesGuard`；前端新增 `SignInView`、`ChangePasswordView`、路由守卫、axios 401 处理，`auth` store 接入真实登录与「记住登录」。数据库已落库（`cobra_pos`，14 表 + 种子数据）；后端 e2e **14/14** 通过，前端 `npm run build` 通过。
- **P0-0 / P0-1**：初始化 Git 仓库；新增 `AGENTS.md`；搭建 `server`（NestJS + Prisma，含 `/api/health` 与统一响应/异常包装）与 `web`（Vue3 + Vant4，含路由骨架、TabBar、axios 封装、auth/cart store）脚手架；落地 14 张表的 Prisma 数据模型、初始迁移 SQL（`0_init`）与种子数据；后端 `npm run build` 与 e2e 测试（2/2）通过，前端 `npm run build` 通过。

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
| P0-6 | 订单列表 / 详情 / CSV 导出 | ✅ 已完成 |
| P0-7 | 设置 / 门店信息 / 交班对账 | ✅ 已完成 |
| P0-8 | 桌面端响应式布局 | ✅ 已完成 |
| P1-1 | 库存与进销存 | ✅ 已完成 |
| P1-2 | 采购与供应链 | ⏭ 下一步 |
| P1-3 | PWA 离线与同步 | ⬜ 待开始 |
| P1-4 | 蓝牙热敏打印 | ⬜ 待开始 |
| P1-5 | 退款 | ⬜ 待开始 |
| P2-1 | 财务三表（简化口径） | ⬜ 待开始 |

# 下一步计划：P1-2（采购与供应链）

**目标**：管理供应商与采购流程，采购到货自动入库，对齐 PRD 4.16。数据模型 `Supplier`（`name/contact/phone/address/note/status`）、`PurchaseOrder`（`no/supplierId/status/totalFen/createdBy`）、`PurchaseItem`（`productId/qty/priceFen/receivedQty`）与 `PurchaseStatus`（`pending/partial/done/canceled`）已就绪，无需新增迁移；到货入库复用 P1-1 的 `lockProduct` 行锁助手与 `StockLog(purchase_in)`。

**后端（server/）**
1. 新增 `SuppliersModule`：
   - `GET /api/suppliers`：供应商列表（分页 + 关键词 + `status` 过滤），登录可读。
   - `POST /api/suppliers` / `PATCH /api/suppliers/:id`：新增 / 编辑（名称、联系人、电话、地址、备注、启用状态），写操作限 `manager`。
   - `PATCH /api/suppliers/:id/status`（或并入 PATCH）：启用 / 停用。
2. 新增 `PurchasesModule`（采购单）：
   - `POST /api/purchases`：创建采购单 `{ supplierId, items: [{ productId, qty, priceFen }] }` → 生成唯一单号、`totalFen = Σ(qty × priceFen)`、状态 `pending`，限 `manager`。
   - `GET /api/purchases`：分页 + 供应商 / 状态 / 时间过滤（含供应商与明细）。
   - `GET /api/purchases/:id`：详情（含明细与商品名）。
   - `POST /api/purchases/:id/receive`：到货收货 `{ items: [{ productId, qty }] }`（支持部分收货）→ **事务 + 行锁**下 `product.stock += qty`、按进价更新 `costFen`、写 `StockLog(purchase_in, refType='purchase', refId)`、累加 `PurchaseItem.receivedQty`，并按收货情况推进状态为 `partial` / `done`；已 `done` / `canceled` 不可再收（409）。
   - `POST /api/purchases/:id/cancel`：取消未收货或部分收货的采购单（已完成不可取消，409）。
   - `GET /api/purchases/export`：按时间范围导出 CSV（沿用 P0-6 的 UTF-8 BOM 写法）。
   - 写操作限 `manager`；查询登录可读。
3. 测试：e2e 覆盖供应商 CRUD 与启用/停用、采购单创建与金额计算、部分收货/全部收货后库存与 `purchase_in` 流水正确、成本价更新、状态流转（pending → partial → done）、超量收货 400、已取消/已完成再收货 409、CSV 导出、店员写操作 403 / 无 token 401。

**前端（web/）**
1. `SuppliersView`（替换占位页）：供应商列表（名称 / 联系人 / 电话 / 状态）+ 关键词搜索 + 启用或停用；新增 / 编辑浮层（`manager` 可写，店员只读）。
2. `PurchasesView`（替换占位页）：采购单列表（单号 / 供应商 / 金额 / 状态 / 时间）+ 状态与供应商筛选；新建采购单（选供应商 → 选商品 / 数量 / 进价 → 显示合计）；详情浮层含明细与收货入口。
3. 收货浮层：逐项录入本次收货数量（≤ 未收数量），部分收货后状态显示 `Partial`，全部收完显示 `Done`。
4. `web/src/api/suppliers.ts` / `web/src/api/purchases.ts`；设置页新增「Suppliers」「Purchases」入口（或并入库存区）。
5. 补货联动：库存总览低库存项可「一键加入采购单」（跳转新建采购单并预填商品）；宽屏沿用 `page--narrow`。

**验收**：可维护供应商并启用 / 停用；可创建采购单并按单收货（支持部分收货）后库存、成本与 `purchase_in` 流水一致；采购单状态随收货流转；可按供应商 / 状态 / 时间查询并导出 CSV；低库存商品可一键加入采购单。

# 变更日志

- **P1-1**：库存与进销存落地（对齐 PRD 4.15，基础版单仓库）。后端新增 `InventoryModule`（`GET /api/inventory` 总览含当前库存 / 成本价 / 库存金额 = 成本价 × 库存 / 安全库存，分页 + 关键词 / 分类 / `lowStock` 过滤且低库存标记 `lowStock`；`POST /api/inventory/in|out|check` 写操作限 `manager`，入库可同步更新成本价、出库不足 400「库存不足」、盘点仅对差异项写流水；`GET /api/inventory/logs` 流水含商品与经办人，按 `productId` / `type` / 时间过滤），新增行锁助手 `common/prisma-lock.ts`（`SELECT ... FOR UPDATE`）；`OrdersService.create` 改造为事务内**行锁扣减库存**并写 `StockLog(sale_out, refType='order')`，库存不足整单回滚。前端重写 `InventoryView`（库存总览列表 + 低于安全库存高亮 / `Low` 角标 + 关键词搜索 + `Low stock only` 过滤 + 行操作浮层：手动入库 / 出库 / 盘点 / 库存流水）、新增 `api/inventory.ts`，设置页新增「Inventory」入口。后端 e2e **85/85**（8 套件，新增 `inventory.e2e-spec.ts` 16 项）通过，前端 `npm run build` 通过。
- **P0-8**：桌面端响应式布局落地（对齐 PRD 4.19）。以纯 CSS 媒体查询（`@media (min-width: 1024px)`）实现同一套 Web 的桌面适配，不改动任何脚本逻辑：`global.css` 桌面外壳改为 `#app` 全宽并新增 `.page--tabbed`（固定顶栏预留 56px）与 `.page--narrow`（内容限宽 1024px 居中）；`TabBar` 在移动端维持底部 `van-tabbar`，桌面端隐藏底部栏并切换为固定顶部导航 `topnav`；`RegisterView` 收银台桌面端改为三栏（左分类 200px 纵向列表 / 中商品网格 `repeat(auto-fill, minmax(150px, 1fr))` 多列 / 右常驻购物车 340px 含明细 + 合计 + 结算，移动端保留底部 `.cartbar`）；`OrdersView`/`ProductsView`/`SettingsView` 加 `page--tabbed page--narrow`，其余子页（订单详情、结算、商品详情/编辑、门店信息、收款账号、交班对账、员工、修改密码等）加 `page--narrow`。无后端改动；前端 `npm run build` 通过。
- **P0-7**：设置 / 门店信息 / 交班对账落地。后端新增 `StoreModule`（`GET /api/store` 登录可读、`PATCH /api/store` 限 manager，空白字段落 null，`Store` 单条记录 `findFirst orderBy id asc`）；`ShiftsModule.end()` 改造为**交班对账**（入参 `{ cashCountedFen, diffNote? }`，实盘现金为空 400、差异非 0 无备注 400、重复交班 409、非本人 403；`buildSummary` 新增 `cashRefundFen`/`expectedCashFen`，落库各渠道收款 + 退款 + 订单数 + `cashCountedFen`/`cashDiffFen`/`diffNote`）。前端重写 `SettingsView`（打印小票 / 离线模式开关 + 门店信息 / 收款账号 / 交班对账入口 + 仅店长可见员工管理 + 关于版本号）、`StoreInfoView`（只读展示 + 复制地址 + 店长编辑浮层）、`ShiftCloseView`（本班次汇总 → 录入实盘现金 → 实时差异 Matched/Over/Short → 备注校验 → 二次确认交班 → 清会话回登录）、`StaffView`（员工列表 + 新增店员展示账号/初始密码 + 重置密码 / 启用停用，店长行不可操作）、`PaymentAccountsView`（4 渠道开关 + 商户号 / 二维码上传，店员只读）；新增 `api/store.ts`、`api/users.ts`，`api/shifts.ts` 补 `endShift`/`ShiftCloseResultDto`。后端 e2e **69/69**（7 套件）通过，前端 `npm run build` 通过。
- **P0-6**：订单列表 / 详情 / CSV 导出落地。后端 `OrdersModule` 扩展（`GET /api/orders` 追加 `minFen/maxFen` 金额区间过滤；新增 `GET /api/orders/export` 返回 UTF-8 BOM 的 CSV（`Content-Disposition` 文件名 `orders_<from>_<to>.csv`，空时间段 400、超 10000 条提示分段；`week` 口径对齐 PRD 为「本周一 00:00 起」）；前端实现 `OrdersView`（Today / This Week / All 标签 + 收款方式 / 金额区间筛选 + 触底分页 + 下拉刷新 + 全宽导出按钮，All 用 `van-calendar` 选范围）、`OrderDetailView`（概要 / 明细 / 金额 / 凭证大图预览）、`api/orders.ts` 增 `exportOrders` 与 `minFen/maxFen`、`http.ts` 支持 Blob 错误体提取提示，结算成功改为跳转订单详情。后端 e2e **57/57**（5 套件）通过，前端 `npm run build` 通过。
- **P0-5**：结算与收款（现金 + 收款码 + 凭证）落地。后端新增 `OrdersModule`（`POST /api/orders` 服务端事务内**重算金额**、明细快照 name/priceFen/qty/amountFen、`orderNo` 唯一、`clientOrderNo` 幂等去重、归属当前 `open` 班次；`GET /api/orders` 分页 + `range` + `payChannel` 过滤；`GET /api/orders/:id` 含 items/user）与 `PaymentAccountsModule`（4 渠道固定顺序、缺失补齐；`GET` 登录可读、`PATCH /:channel` 限 manager）；前端重写 `CheckoutView`（明细 `van-swipe-cell` 左滑删除 / 改数量、启用渠道选择、现金浮层实收找零校验、三方收款码浮层 + 凭证上传、下单后清空回收银台）、`api/orders.ts` / `api/payment-accounts.ts` / `shifts.startShift`，并在 `RegisterView` 进台时自动 `ensureShift`。后端 e2e **52/52**（5 套件）通过，前端 `npm run build` 通过。
- **P0-4**：收银台（浏览 / 加购 / 扫码）落地。后端新增 `CatalogModule`（`GET /api/catalog` 一次性返回启用分类 + 在售商品，供当班预加载）；前端重写 `RegisterView`（应用栏左侧菜单「Current shift / Sign out」、商品名搜索、分类标签横向滚动、两列商品网格（售罄置灰 + 角标）、点击卡片加购、底部购物车行显示件数与合计并进入结算）、新增 `BarcodeScanner` 组件（html5-qrcode 摄像头扫码，**按需动态加载** 避免首屏膨胀）与扫码枪（HID 键盘）监听、`catalog`/`shifts` API 与 `money` 复用。后端 e2e **37/37**（4 套件）通过，前端 `npm run build` 通过。
- **P0-3**：商品与分类（含图片）落地。后端新增 `CategoriesModule`（分类 CRUD，删除有商品时 409）、`ProductsModule`（分页/分类/关键词/`onSale` 过滤、条码定位、CRUD 写操作限 manager、条码冲突 409、下架软删除）、`UploadsModule`（multer 图片上传 ≤2MB，落 `uploads/` 并静态托管 `/uploads`）；前端新增分类/商品/上传 API 与 `ProductsView`（网格 + 搜索 + 分类筛选 + 分类管理浮层）、`ProductDetailView`（详情/编辑/下架）、`ProductEditView`（表单 + 图片上传预览 + 分类选择），并新增 `formatMoney` 工具与 `/uploads` 开发代理。后端 e2e **30/30**（3 套件）通过，前端 `npm run build` 通过。
- **P0-2**：认证 / 登录当班 / 员工管理落地。后端新增 `AuthModule`（`login` / `refresh` / `change-password`）、`UsersModule`（店员账号自动生成、重置密码）、`ShiftsModule`（`start` / `current` / `end`）与 `JwtStrategy`、`JwtAuthGuard`、`RolesGuard`；前端新增 `SignInView`、`ChangePasswordView`、路由守卫、axios 401 处理，`auth` store 接入真实登录与「记住登录」。数据库已落库（`cobra_pos`，14 表 + 种子数据）；后端 e2e **14/14** 通过，前端 `npm run build` 通过。
- **P0-0 / P0-1**：初始化 Git 仓库；新增 `AGENTS.md`；搭建 `server`（NestJS + Prisma，含 `/api/health` 与统一响应/异常包装）与 `web`（Vue3 + Vant4，含路由骨架、TabBar、axios 封装、auth/cart store）脚手架；落地 14 张表的 Prisma 数据模型、初始迁移 SQL（`0_init`）与种子数据；后端 `npm run build` 与 e2e 测试（2/2）通过，前端 `npm run build` 通过。

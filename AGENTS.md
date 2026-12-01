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
| P1-1 | 库存与进销存 | ⏭ 下一步 |
| P1-2 | 采购与供应链 | ⬜ 待开始 |
| P1-3 | PWA 离线与同步 | ⬜ 待开始 |
| P1-4 | 蓝牙热敏打印 | ⬜ 待开始 |
| P1-5 | 退款 | ⬜ 待开始 |
| P2-1 | 财务三表（简化口径） | ⬜ 待开始 |

# 下一步计划：P1-1（库存与进销存）

**目标**：掌握商品库存与成本，支持入库、出库、盘点与预警（**基础版**：单仓库、不做批次号与保质期），对齐 PRD 4.15。数据模型 `Product.costFen/safetyStock`、`StockLog`（`type/qty/balance/refType/refId/operatorId`）与 `StockLogType`（`purchase_in/manual_in/manual_out/sale_out/check`）已就绪，无需新增迁移。

**后端（server/）**
1. 新增 `InventoryModule`：
   - `GET /api/inventory`：库存总览（商品、当前库存、成本价、库存金额 = 成本价 × 库存、安全库存），分页 + 关键词 / 分类 / `lowStock=true`（低于安全库存）过滤。
   - `POST /api/inventory/in`：手动入库 `{ productId, qty, costFen?, note? }` → **事务 + 行锁**下 `product.stock += qty`（提供 `costFen` 时同步更新商品成本价）并写 `StockLog(manual_in)`。
   - `POST /api/inventory/out`：手动出库 `{ productId, qty, reason }` → 事务内校验库存充足（不足 400「库存不足」）→ `product.stock -= qty` + `StockLog(manual_out)`。
   - `POST /api/inventory/check`：盘点 `{ items: [{ productId, countedQty }] }` → 以实盘点数量计算差异，事务内调整为实盘值 + `StockLog(check)`。
   - `GET /api/inventory/logs`：库存流水（分页 + `productId` / `type` / 时间过滤，含关联单据与经办人）。
   - 入库 / 出库 / 盘点写操作限 `manager`；总览与流水登录可读。
2. `OrdersModule` 补齐**销售出库**：下单事务内在行锁下校验并扣减库存（不足 400「库存不足」），并写 `StockLog(sale_out, qty=-, refType='order', refId=orderId)`。
3. 测试：e2e 覆盖入库/出库后库存与流水正确、出库超量 400、盘点差异调整、销售下单扣库存 + `sale_out` 流水、库存不足下单 400、写操作店员 403 / 无 token 401、`lowStock` 过滤。

**前端（web/）**
1. `InventoryView`（替换占位页）：库存总览列表（商品 / 库存 / 成本价 / 库存金额 / 安全库存），低于安全库存高亮 + 角标；关键词搜索与 `Low stock` 过滤；每项进入库存操作。
2. 库存操作浮层：手动入库（数量 / 进价 / 备注）、手动出库（数量 / 原因）、盘点（录入实盘数量并显示差异）——成功后刷新总览。
3. 库存流水页 / 浮层：按商品或类型查看变动记录（类型 / 数量 ±/ 结存 / 关联单据 / 经办人 / 时间）。
4. `web/src/api/inventory.ts`（总览 / 入库 / 出库 / 盘点 / 流水）；设置页新增「Inventory」入口。
5. 宽屏适配（沿用 P0-8 的 `page--narrow`）；商品详情页可显示库存与安全库存。

**验收**：库存总览可查看库存 / 成本 / 库存金额并高亮低于安全库存商品；手动入库 / 出库 / 盘点后库存与流水一致（出库不足有提示）；收银台下单扣减库存、库存不足无法下单；流水可按商品 / 类型查询。

# 变更日志

- **P0-8**：桌面端响应式布局落地（对齐 PRD 4.19）。以纯 CSS 媒体查询（`@media (min-width: 1024px)`）实现同一套 Web 的桌面适配，不改动任何脚本逻辑：`global.css` 桌面外壳改为 `#app` 全宽并新增 `.page--tabbed`（固定顶栏预留 56px）与 `.page--narrow`（内容限宽 1024px 居中）；`TabBar` 在移动端维持底部 `van-tabbar`，桌面端隐藏底部栏并切换为固定顶部导航 `topnav`；`RegisterView` 收银台桌面端改为三栏（左分类 200px 纵向列表 / 中商品网格 `repeat(auto-fill, minmax(150px, 1fr))` 多列 / 右常驻购物车 340px 含明细 + 合计 + 结算，移动端保留底部 `.cartbar`）；`OrdersView`/`ProductsView`/`SettingsView` 加 `page--tabbed page--narrow`，其余子页（订单详情、结算、商品详情/编辑、门店信息、收款账号、交班对账、员工、修改密码等）加 `page--narrow`。无后端改动；前端 `npm run build` 通过。
- **P0-7**：设置 / 门店信息 / 交班对账落地。后端新增 `StoreModule`（`GET /api/store` 登录可读、`PATCH /api/store` 限 manager，空白字段落 null，`Store` 单条记录 `findFirst orderBy id asc`）；`ShiftsModule.end()` 改造为**交班对账**（入参 `{ cashCountedFen, diffNote? }`，实盘现金为空 400、差异非 0 无备注 400、重复交班 409、非本人 403；`buildSummary` 新增 `cashRefundFen`/`expectedCashFen`，落库各渠道收款 + 退款 + 订单数 + `cashCountedFen`/`cashDiffFen`/`diffNote`）。前端重写 `SettingsView`（打印小票 / 离线模式开关 + 门店信息 / 收款账号 / 交班对账入口 + 仅店长可见员工管理 + 关于版本号）、`StoreInfoView`（只读展示 + 复制地址 + 店长编辑浮层）、`ShiftCloseView`（本班次汇总 → 录入实盘现金 → 实时差异 Matched/Over/Short → 备注校验 → 二次确认交班 → 清会话回登录）、`StaffView`（员工列表 + 新增店员展示账号/初始密码 + 重置密码 / 启用停用，店长行不可操作）、`PaymentAccountsView`（4 渠道开关 + 商户号 / 二维码上传，店员只读）；新增 `api/store.ts`、`api/users.ts`，`api/shifts.ts` 补 `endShift`/`ShiftCloseResultDto`。后端 e2e **69/69**（7 套件）通过，前端 `npm run build` 通过。
- **P0-6**：订单列表 / 详情 / CSV 导出落地。后端 `OrdersModule` 扩展（`GET /api/orders` 追加 `minFen/maxFen` 金额区间过滤；新增 `GET /api/orders/export` 返回 UTF-8 BOM 的 CSV（`Content-Disposition` 文件名 `orders_<from>_<to>.csv`，空时间段 400、超 10000 条提示分段；`week` 口径对齐 PRD 为「本周一 00:00 起」）；前端实现 `OrdersView`（Today / This Week / All 标签 + 收款方式 / 金额区间筛选 + 触底分页 + 下拉刷新 + 全宽导出按钮，All 用 `van-calendar` 选范围）、`OrderDetailView`（概要 / 明细 / 金额 / 凭证大图预览）、`api/orders.ts` 增 `exportOrders` 与 `minFen/maxFen`、`http.ts` 支持 Blob 错误体提取提示，结算成功改为跳转订单详情。后端 e2e **57/57**（5 套件）通过，前端 `npm run build` 通过。
- **P0-5**：结算与收款（现金 + 收款码 + 凭证）落地。后端新增 `OrdersModule`（`POST /api/orders` 服务端事务内**重算金额**、明细快照 name/priceFen/qty/amountFen、`orderNo` 唯一、`clientOrderNo` 幂等去重、归属当前 `open` 班次；`GET /api/orders` 分页 + `range` + `payChannel` 过滤；`GET /api/orders/:id` 含 items/user）与 `PaymentAccountsModule`（4 渠道固定顺序、缺失补齐；`GET` 登录可读、`PATCH /:channel` 限 manager）；前端重写 `CheckoutView`（明细 `van-swipe-cell` 左滑删除 / 改数量、启用渠道选择、现金浮层实收找零校验、三方收款码浮层 + 凭证上传、下单后清空回收银台）、`api/orders.ts` / `api/payment-accounts.ts` / `shifts.startShift`，并在 `RegisterView` 进台时自动 `ensureShift`。后端 e2e **52/52**（5 套件）通过，前端 `npm run build` 通过。
- **P0-4**：收银台（浏览 / 加购 / 扫码）落地。后端新增 `CatalogModule`（`GET /api/catalog` 一次性返回启用分类 + 在售商品，供当班预加载）；前端重写 `RegisterView`（应用栏左侧菜单「Current shift / Sign out」、商品名搜索、分类标签横向滚动、两列商品网格（售罄置灰 + 角标）、点击卡片加购、底部购物车行显示件数与合计并进入结算）、新增 `BarcodeScanner` 组件（html5-qrcode 摄像头扫码，**按需动态加载** 避免首屏膨胀）与扫码枪（HID 键盘）监听、`catalog`/`shifts` API 与 `money` 复用。后端 e2e **37/37**（4 套件）通过，前端 `npm run build` 通过。
- **P0-3**：商品与分类（含图片）落地。后端新增 `CategoriesModule`（分类 CRUD，删除有商品时 409）、`ProductsModule`（分页/分类/关键词/`onSale` 过滤、条码定位、CRUD 写操作限 manager、条码冲突 409、下架软删除）、`UploadsModule`（multer 图片上传 ≤2MB，落 `uploads/` 并静态托管 `/uploads`）；前端新增分类/商品/上传 API 与 `ProductsView`（网格 + 搜索 + 分类筛选 + 分类管理浮层）、`ProductDetailView`（详情/编辑/下架）、`ProductEditView`（表单 + 图片上传预览 + 分类选择），并新增 `formatMoney` 工具与 `/uploads` 开发代理。后端 e2e **30/30**（3 套件）通过，前端 `npm run build` 通过。
- **P0-2**：认证 / 登录当班 / 员工管理落地。后端新增 `AuthModule`（`login` / `refresh` / `change-password`）、`UsersModule`（店员账号自动生成、重置密码）、`ShiftsModule`（`start` / `current` / `end`）与 `JwtStrategy`、`JwtAuthGuard`、`RolesGuard`；前端新增 `SignInView`、`ChangePasswordView`、路由守卫、axios 401 处理，`auth` store 接入真实登录与「记住登录」。数据库已落库（`cobra_pos`，14 表 + 种子数据）；后端 e2e **14/14** 通过，前端 `npm run build` 通过。
- **P0-0 / P0-1**：初始化 Git 仓库；新增 `AGENTS.md`；搭建 `server`（NestJS + Prisma，含 `/api/health` 与统一响应/异常包装）与 `web`（Vue3 + Vant4，含路由骨架、TabBar、axios 封装、auth/cart store）脚手架；落地 14 张表的 Prisma 数据模型、初始迁移 SQL（`0_init`）与种子数据；后端 `npm run build` 与 e2e 测试（2/2）通过，前端 `npm run build` 通过。

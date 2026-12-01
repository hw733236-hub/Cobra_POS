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
| P0-7 | 设置 / 门店信息 / 交班对账 | ⏭ 下一步 |
| P0-8 | 桌面端响应式布局 | ⬜ 待开始 |
| P1-1 | 库存与进销存 | ⬜ 待开始 |
| P1-2 | 采购与供应链 | ⬜ 待开始 |
| P1-3 | PWA 离线与同步 | ⬜ 待开始 |
| P1-4 | 蓝牙热敏打印 | ⬜ 待开始 |
| P1-5 | 退款 | ⬜ 待开始 |
| P2-1 | 财务三表（简化口径） | ⬜ 待开始 |

# 下一步计划：P0-7（设置 / 门店信息 / 交班对账）

**目标**：落地「设置」入口页、门店信息查看/编辑、交班对账（现金清点 + 一次性确认交班），并补齐员工管理页（后端接口 P0-2 已完成），对齐 PRD 4.10 / 4.11 / 4.18 / 4.20。

**后端（server/）**
1. `StoreModule`：`GET /api/store`（单门店配置，`Store` 表已存在）；`PATCH /api/store`（门店名/地址/电话/营业时间/编号）限 `manager`。
2. `ShiftsModule` 扩展：
   - `PATCH /api/shifts/:id/end` 入参扩展为 `{ cashCountedFen?, diffNote? }`：写入 `cashCountedFen`、`cashDiffFen = cashCountedFen − (cashFen − 现金退款)`、`diffNote`，连同各渠道汇总与订单数一并落库，`status=closed`（字段 `cash_counted_fen / cash_diff_fen / diff_note` 已就绪）。
   - 差异非 0 且未填备注 → 400「请填写差异备注」；实盘现金为空 → 400「请输入实盘现金」；非本人班次 → 404/403；重复交班 → 409。
3. 测试：e2e 覆盖门店读取/店员改门店 403/店长改门店成功；交班汇总正确（含现金差异计算）、差异缺备注 400、重复交班 409、非本人班次拒绝。

**前端（web/）**
1. `SettingsView`：打印小票 / 离线模式开关（本地存储）、门店信息（显示当前门店名，进入门店信息页）、收款账号（进入 P0-5 的收款账号页）、员工管理（仅店长可见）、关于（版本号）；TabBar `selected=settings`。
2. `StoreInfoView`：只读展示门店名称/地址/电话/营业时间/编号，地址提供「复制地址」；店长可编辑（右侧编辑 → 表单保存并刷新本地缓存）。
3. `ShiftCloseView`：展示本班次汇总（各渠道收款 + 笔数、退款、合计、订单数、班次时段）→「Cash counted」录入实盘现金 → 实时计算差异（盈余/短缺/一致）→「Confirm shift close」提交（差异非 0 时二次确认 + 必填备注），成功后清会话回登录页。
4. `StaffView`：店员列表（账号/姓名/角色/状态/最近登录）+ 新增店员（自动 8 位账号 + 初始密码 12345678）+ 重置密码 / 启用停用；仅店长可见。
5. `web/src/api/store.ts`、`api/users.ts`、`api/shifts.ts` 补充 `endShift` 等。

**验收**：设置页各入口可跳转；门店信息店长可改、店员只读、地址可复制；收银员在交班页可核对汇总、录入实盘现金并看到差异、差异必填备注后确认交班；确认后班次关闭、会话结束回登录页；店长可管理员工账号（新增 / 重置密码 / 停用）。

# 变更日志

- **P0-6**：订单列表 / 详情 / CSV 导出落地。后端 `OrdersModule` 扩展（`GET /api/orders` 追加 `minFen/maxFen` 金额区间过滤；新增 `GET /api/orders/export` 返回 UTF-8 BOM 的 CSV（`Content-Disposition` 文件名 `orders_<from>_<to>.csv`，空时间段 400、超 10000 条提示分段；`week` 口径对齐 PRD 为「本周一 00:00 起」）；前端实现 `OrdersView`（Today / This Week / All 标签 + 收款方式 / 金额区间筛选 + 触底分页 + 下拉刷新 + 全宽导出按钮，All 用 `van-calendar` 选范围）、`OrderDetailView`（概要 / 明细 / 金额 / 凭证大图预览）、`api/orders.ts` 增 `exportOrders` 与 `minFen/maxFen`、`http.ts` 支持 Blob 错误体提取提示，结算成功改为跳转订单详情。后端 e2e **57/57**（5 套件）通过，前端 `npm run build` 通过。
- **P0-5**：结算与收款（现金 + 收款码 + 凭证）落地。后端新增 `OrdersModule`（`POST /api/orders` 服务端事务内**重算金额**、明细快照 name/priceFen/qty/amountFen、`orderNo` 唯一、`clientOrderNo` 幂等去重、归属当前 `open` 班次；`GET /api/orders` 分页 + `range` + `payChannel` 过滤；`GET /api/orders/:id` 含 items/user）与 `PaymentAccountsModule`（4 渠道固定顺序、缺失补齐；`GET` 登录可读、`PATCH /:channel` 限 manager）；前端重写 `CheckoutView`（明细 `van-swipe-cell` 左滑删除 / 改数量、启用渠道选择、现金浮层实收找零校验、三方收款码浮层 + 凭证上传、下单后清空回收银台）、`api/orders.ts` / `api/payment-accounts.ts` / `shifts.startShift`，并在 `RegisterView` 进台时自动 `ensureShift`。后端 e2e **52/52**（5 套件）通过，前端 `npm run build` 通过。
- **P0-4**：收银台（浏览 / 加购 / 扫码）落地。后端新增 `CatalogModule`（`GET /api/catalog` 一次性返回启用分类 + 在售商品，供当班预加载）；前端重写 `RegisterView`（应用栏左侧菜单「Current shift / Sign out」、商品名搜索、分类标签横向滚动、两列商品网格（售罄置灰 + 角标）、点击卡片加购、底部购物车行显示件数与合计并进入结算）、新增 `BarcodeScanner` 组件（html5-qrcode 摄像头扫码，**按需动态加载** 避免首屏膨胀）与扫码枪（HID 键盘）监听、`catalog`/`shifts` API 与 `money` 复用。后端 e2e **37/37**（4 套件）通过，前端 `npm run build` 通过。
- **P0-3**：商品与分类（含图片）落地。后端新增 `CategoriesModule`（分类 CRUD，删除有商品时 409）、`ProductsModule`（分页/分类/关键词/`onSale` 过滤、条码定位、CRUD 写操作限 manager、条码冲突 409、下架软删除）、`UploadsModule`（multer 图片上传 ≤2MB，落 `uploads/` 并静态托管 `/uploads`）；前端新增分类/商品/上传 API 与 `ProductsView`（网格 + 搜索 + 分类筛选 + 分类管理浮层）、`ProductDetailView`（详情/编辑/下架）、`ProductEditView`（表单 + 图片上传预览 + 分类选择），并新增 `formatMoney` 工具与 `/uploads` 开发代理。后端 e2e **30/30**（3 套件）通过，前端 `npm run build` 通过。
- **P0-2**：认证 / 登录当班 / 员工管理落地。后端新增 `AuthModule`（`login` / `refresh` / `change-password`）、`UsersModule`（店员账号自动生成、重置密码）、`ShiftsModule`（`start` / `current` / `end`）与 `JwtStrategy`、`JwtAuthGuard`、`RolesGuard`；前端新增 `SignInView`、`ChangePasswordView`、路由守卫、axios 401 处理，`auth` store 接入真实登录与「记住登录」。数据库已落库（`cobra_pos`，14 表 + 种子数据）；后端 e2e **14/14** 通过，前端 `npm run build` 通过。
- **P0-0 / P0-1**：初始化 Git 仓库；新增 `AGENTS.md`；搭建 `server`（NestJS + Prisma，含 `/api/health` 与统一响应/异常包装）与 `web`（Vue3 + Vant4，含路由骨架、TabBar、axios 封装、auth/cart store）脚手架；落地 14 张表的 Prisma 数据模型、初始迁移 SQL（`0_init`）与种子数据；后端 `npm run build` 与 e2e 测试（2/2）通过，前端 `npm run build` 通过。

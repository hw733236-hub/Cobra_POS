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
| P0-5 | 结算与收款（现金 + 收款码 + 凭证） | ⏭ 下一步 |
| P0-6 | 订单列表 / 详情 / CSV 导出 | ⬜ 待开始 |
| P0-7 | 设置 / 门店信息 / 交班对账 | ⬜ 待开始 |
| P0-8 | 桌面端响应式布局 | ⬜ 待开始 |
| P1-1 | 库存与进销存 | ⬜ 待开始 |
| P1-2 | 采购与供应链 | ⬜ 待开始 |
| P1-3 | PWA 离线与同步 | ⬜ 待开始 |
| P1-4 | 蓝牙热敏打印 | ⬜ 待开始 |
| P1-5 | 退款 | ⬜ 待开始 |
| P2-1 | 财务三表（简化口径） | ⬜ 待开始 |

# 下一步计划：P0-5（结算与收款：现金 + 收款码 + 凭证）

**目标**：店员在结算页核对明细、选择收款方式（现金 / Kpay·Wave·Trusty 收款码 + 凭证）完成收款，生成订单并归属当前班次（衔接 P0-6 订单列表）。

**后端（server/）**
1. `OrdersModule`：
   - `POST /api/orders`：入参 `{ clientOrderNo, items: [{ productId, qty }], payChannel, discountFen?, proofUrl? }`。服务端事务内：校验商品存在且在售、**由后端重算金额**（`priceFen` 取商品当前价快照，`subtotalFen/payableFen` 不信任前端）、生成唯一 `orderNo`；写入 `order` + `order_item`（明细快照 name/priceFen/qty/amountFen）；归属当前 `open` 班次 `shiftId`；`clientOrderNo` 唯一 → 重复提交幂等返回既有订单（P2002 捕获后回查返回）。
   - `GET /api/orders`（分页 + `range=today|week|all` + `payChannel` 过滤）、`GET /api/orders/:id`（含 items）。
   - 校验：`payChannel` 必须为已启用渠道（否则 400「该收款方式不可用」）；`payChannel != cash` 时如渠道未配置收款码则拒绝；`discountFen` 不超小计。
2. `PaymentAccountsModule`：`GET /api/payment-accounts`（返回各渠道 `enabled / merchantNo / qrCodeUrl`，登录可读）；`PATCH /api/payment-accounts/:channel`（启用开关、商户号、收款码 URL）限 `manager`。
3. 测试：e2e 覆盖下单成功（服务端重算金额、明细快照、`orderNo` 唯一）、`clientOrderNo` 幂等去重、未启用渠道下单 400、非现金渠道无收款码 400、金额为 0/负数 400、订单列表时间段过滤、订单详情、店员改收款渠道 403、无 token 401。

**前端（web/）**
1. `CheckoutView`（结算）：购物车明细（`van-swipe-cell` 左滑减数量 / 删除）、收款方式单选（仅展示已启用渠道，默认现金）、应收金额大号展示、确认收款主按钮、挂单 / 取消（取消二次确认后清空并回收银台）。
2. 现金收款浮层：显示应收、输入实收、自动计算找零，实收 < 应收时禁用确认。
3. 三方收款浮层：放大展示商户收款二维码 + 拍照 / 上传凭证（复用 `/api/uploads`）+ 可选实收与备注 → 「已收款」提交订单。
4. 结算成功：生成 `clientOrderNo`（前端 UUID）、清空购物车、toast 提示并跳转订单详情（P0-6 上线前先回收银台）。
5. `cart` store 补充 `decrement` / `removeAt`（结算页减数量与删除复用）。

**验收**：店员在结算页选择收款方式可完成收款并生成订单；现金找零正确、实收不足被拦截；三方渠道展示收款码并可上传凭证；订单正确归属当前班次与收银员；店长可配置收款渠道，店员无配置权限。

# 变更日志

- **P0-4**：收银台（浏览 / 加购 / 扫码）落地。后端新增 `CatalogModule`（`GET /api/catalog` 一次性返回启用分类 + 在售商品，供当班预加载）；前端重写 `RegisterView`（应用栏左侧菜单「Current shift / Sign out」、商品名搜索、分类标签横向滚动、两列商品网格（售罄置灰 + 角标）、点击卡片加购、底部购物车行显示件数与合计并进入结算）、新增 `BarcodeScanner` 组件（html5-qrcode 摄像头扫码，**按需动态加载** 避免首屏膨胀）与扫码枪（HID 键盘）监听、`catalog`/`shifts` API 与 `money` 复用。后端 e2e **37/37**（4 套件）通过，前端 `npm run build` 通过。
- **P0-3**：商品与分类（含图片）落地。后端新增 `CategoriesModule`（分类 CRUD，删除有商品时 409）、`ProductsModule`（分页/分类/关键词/`onSale` 过滤、条码定位、CRUD 写操作限 manager、条码冲突 409、下架软删除）、`UploadsModule`（multer 图片上传 ≤2MB，落 `uploads/` 并静态托管 `/uploads`）；前端新增分类/商品/上传 API 与 `ProductsView`（网格 + 搜索 + 分类筛选 + 分类管理浮层）、`ProductDetailView`（详情/编辑/下架）、`ProductEditView`（表单 + 图片上传预览 + 分类选择），并新增 `formatMoney` 工具与 `/uploads` 开发代理。后端 e2e **30/30**（3 套件）通过，前端 `npm run build` 通过。
- **P0-2**：认证 / 登录当班 / 员工管理落地。后端新增 `AuthModule`（`login` / `refresh` / `change-password`）、`UsersModule`（店员账号自动生成、重置密码）、`ShiftsModule`（`start` / `current` / `end`）与 `JwtStrategy`、`JwtAuthGuard`、`RolesGuard`；前端新增 `SignInView`、`ChangePasswordView`、路由守卫、axios 401 处理，`auth` store 接入真实登录与「记住登录」。数据库已落库（`cobra_pos`，14 表 + 种子数据）；后端 e2e **14/14** 通过，前端 `npm run build` 通过。
- **P0-0 / P0-1**：初始化 Git 仓库；新增 `AGENTS.md`；搭建 `server`（NestJS + Prisma，含 `/api/health` 与统一响应/异常包装）与 `web`（Vue3 + Vant4，含路由骨架、TabBar、axios 封装、auth/cart store）脚手架；落地 14 张表的 Prisma 数据模型、初始迁移 SQL（`0_init`）与种子数据；后端 `npm run build` 与 e2e 测试（2/2）通过，前端 `npm run build` 通过。

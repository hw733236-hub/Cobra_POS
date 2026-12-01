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
| P0-3 | 商品与分类（含图片） | ⏭ 下一步 |
| P0-4 | 收银台（浏览 / 加购 / 扫码） | ⬜ 待开始 |
| P0-5 | 结算与收款（现金 + 收款码 + 凭证） | ⬜ 待开始 |
| P0-6 | 订单列表 / 详情 / CSV 导出 | ⬜ 待开始 |
| P0-7 | 设置 / 门店信息 / 交班对账 | ⬜ 待开始 |
| P0-8 | 桌面端响应式布局 | ⬜ 待开始 |
| P1-1 | 库存与进销存 | ⬜ 待开始 |
| P1-2 | 采购与供应链 | ⬜ 待开始 |
| P1-3 | PWA 离线与同步 | ⬜ 待开始 |
| P1-4 | 蓝牙热敏打印 | ⬜ 待开始 |
| P1-5 | 退款 | ⬜ 待开始 |
| P2-1 | 财务三表（简化口径） | ⬜ 待开始 |

# 下一步计划：P0-3（商品与分类，含图片）

**目标**：完成商品与分类的后台管理，为收银台提供可售数据与扫码能力。

**后端（server/）**
1. `CategoriesModule`：`GET /api/categories`（按 sort 排序）、`POST /api/categories`、`PATCH /api/categories/:id`（改名/排序/停用）、`DELETE /api/categories/:id`（该分类下有商品时拒绝）。
2. `ProductsModule`：
   - `GET /api/products`（分页 + 分类过滤 + 关键词 + `onSale` 过滤）、`GET /api/products/:id`、`GET /api/products/barcode/:code`（扫码定位）。
   - `POST /api/products`、`PATCH /api/products/:id`、`DELETE /api/products/:id`（下架）——写操作限 `manager`。
   - `barcode` 唯一，冲突返回 409；价格/库存等做 DTO 校验（`priceFen > 0`、`stock >= 0`）。
3. `UploadsModule`：`POST /api/uploads`（multer，仅图片、≤2MB，落本地 `uploads/` 并静态托管 `/uploads`，返回可访问 URL）。
4. 测试：e2e 覆盖 分类 CRUD、商品 CRUD、条码冲突 409、图片类型/大小校验、店员写操作被拒 403。

**前端（web/）**
1. `ProductsView`：商品网格 + 关键词搜索 + 分类筛选 + 「新增」入口。
2. `ProductDetailView`：详情 + 编辑 / 下架。
3. `ProductEditView`：表单（名称、分类、售价、成本、库存、安全库存、单位、条码、图片上传预览、上架开关）。
4. 分类管理：在商品页内以弹层或独立页实现增删改与排序。

**验收**：店长新增分类与商品（含图片上传）后，商品可在收银台按分类浏览、可按条码扫码定位；店员无写权限。

# 变更日志

- **P0-2**：认证 / 登录当班 / 员工管理落地。后端新增 `AuthModule`（`login` / `refresh` / `change-password`）、`UsersModule`（店员账号自动生成、重置密码）、`ShiftsModule`（`start` / `current` / `end`）与 `JwtStrategy`、`JwtAuthGuard`、`RolesGuard`；前端新增 `SignInView`、`ChangePasswordView`、路由守卫、axios 401 处理，`auth` store 接入真实登录与「记住登录」。数据库已落库（`cobra_pos`，14 表 + 种子数据）；后端 e2e **14/14** 通过，前端 `npm run build` 通过。
- **P0-0 / P0-1**：初始化 Git 仓库；新增 `AGENTS.md`；搭建 `server`（NestJS + Prisma，含 `/api/health` 与统一响应/异常包装）与 `web`（Vue3 + Vant4，含路由骨架、TabBar、axios 封装、auth/cart store）脚手架；落地 14 张表的 Prisma 数据模型、初始迁移 SQL（`0_init`）与种子数据；后端 `npm run build` 与 e2e 测试（2/2）通过，前端 `npm run build` 通过。

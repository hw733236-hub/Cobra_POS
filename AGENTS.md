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
| P0-4 | 收银台（浏览 / 加购 / 扫码） | ⏭ 下一步 |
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

# 下一步计划：P0-4（收银台：浏览 / 加购 / 扫码）

**目标**：店员在收银台按分类浏览商品、搜索/扫码加入购物车，打通从「选品」到「进入结算」的前半程。

**后端（server/）**
1. 复用 P0-3 只读接口：`GET /api/products?onSale=true&categoryId=&keyword=`、`GET /api/products/barcode/:code`、`GET /api/categories`（均已就绪，本阶段无需新增写接口）。
2. 新增聚合接口 `GET /api/catalog`：一次性返回「分类 + 在售商品」，供当班开始预加载与后续离线缓存（P1-3）使用。
3. 测试：e2e 覆盖 `onSale` 过滤、按分类/关键词检索、条码命中与未命中（404）。

**前端（web/）**
1. `RegisterView`（收银台）：
   - 顶部应用栏：门店名 / 「Register」+ 左侧菜单（班次 / 退出登录）。
   - 搜索栏（商品名模糊搜索）+ 扫码入口（摄像头扫码，HTTPS 环境）。
   - 分类标签：全部 + 各分类（横向滚动）。
   - 商品网格：两列卡片（图片、名称、价格）；售罄/下架置灰不可点 + 角标。
   - 点击卡片加入购物车（同一商品数量 +1，复用 `cart` store）。
2. 购物车行：显示件数与合计金额，点击进入 `/checkout`；空车时结账按钮置灰并提示「请先添加商品」。
3. 扫码枪支持：监听快速连续键盘输入 + 回车 → 命中条码自动加购（无需点击）。
4. 数据预加载：进入收银台时拉取分类与在售商品（P1-3 再落 IndexedDB 离线缓存）。

**验收**：店员登录进入收银台后，可按分类浏览、按名称搜索、用扫码枪/摄像头扫码加购；购物车件数与合计正确；店长配置的商品图片可正常显示。

# 变更日志

- **P0-3**：商品与分类（含图片）落地。后端新增 `CategoriesModule`（分类 CRUD，删除有商品时 409）、`ProductsModule`（分页/分类/关键词/`onSale` 过滤、条码定位、CRUD 写操作限 manager、条码冲突 409、下架软删除）、`UploadsModule`（multer 图片上传 ≤2MB，落 `uploads/` 并静态托管 `/uploads`）；前端新增分类/商品/上传 API 与 `ProductsView`（网格 + 搜索 + 分类筛选 + 分类管理浮层）、`ProductDetailView`（详情/编辑/下架）、`ProductEditView`（表单 + 图片上传预览 + 分类选择），并新增 `formatMoney` 工具与 `/uploads` 开发代理。后端 e2e **30/30**（3 套件）通过，前端 `npm run build` 通过。
- **P0-2**：认证 / 登录当班 / 员工管理落地。后端新增 `AuthModule`（`login` / `refresh` / `change-password`）、`UsersModule`（店员账号自动生成、重置密码）、`ShiftsModule`（`start` / `current` / `end`）与 `JwtStrategy`、`JwtAuthGuard`、`RolesGuard`；前端新增 `SignInView`、`ChangePasswordView`、路由守卫、axios 401 处理，`auth` store 接入真实登录与「记住登录」。数据库已落库（`cobra_pos`，14 表 + 种子数据）；后端 e2e **14/14** 通过，前端 `npm run build` 通过。
- **P0-0 / P0-1**：初始化 Git 仓库；新增 `AGENTS.md`；搭建 `server`（NestJS + Prisma，含 `/api/health` 与统一响应/异常包装）与 `web`（Vue3 + Vant4，含路由骨架、TabBar、axios 封装、auth/cart store）脚手架；落地 14 张表的 Prisma 数据模型、初始迁移 SQL（`0_init`）与种子数据；后端 `npm run build` 与 e2e 测试（2/2）通过，前端 `npm run build` 通过。

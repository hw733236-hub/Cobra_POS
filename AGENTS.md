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
- Prisma 迁移：`server/prisma/migrations/0_init` 为离线生成的初始迁移；落库时执行 `npx prisma migrate deploy`（或 `npm run prisma:migrate`）并 `npm run prisma:seed`。

# 里程碑进度

| 优先级 | 里程碑 | 状态 |
| --- | --- | --- |
| P0-0 | 工程脚手架（前后端） | ✅ 已完成 |
| P0-1 | 数据模型 + 初始迁移 | ✅ 已完成 |
| P0-2 | 认证 / 登录当班 / 员工管理 | ⏭ 下一步 |
| P0-3 | 商品与分类（含图片） | ⬜ 待开始 |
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

# 下一步计划：P0-2（认证 / 登录当班 / 员工管理）

**目标**：打通「登录 → 当班 → 鉴权」最小闭环，为后续模块提供权限基础。

**后端（server/）**
1. 依赖：`@nestjs/jwt`、`@nestjs/passport`、`passport`、`passport-jwt`、`bcryptjs`。
2. 模块与接口：
   - `AuthModule`：`POST /api/auth/login`（8 位账号 + 密码）、`POST /api/auth/refresh`、`POST /api/auth/change-password`。
   - `UsersModule`（店长）：`GET /users`、`POST /users`（自动生成未占用的 8 位数字账号 + 初始密码 `12345678`）、`PATCH /users/:id`（停用/启用、改名）、`POST /users/:id/reset-password`。
   - `ShiftsModule`：`POST /shifts`（开始当班）、`GET /shifts/current/summary`、`PATCH /shifts/:id/end`。
3. 逻辑要点：
   - bcrypt 校验；初始密码登录后靠 `mustChangePassword` 强制改密（新密码 8~20 位、含字母与数字、不得为 `12345678`）。
   - JWT Access + Refresh，角色（manager/staff）写入 token；`JwtAuthGuard` + `RolesGuard` 服务端鉴权。
   - `status=disabled` 拒绝登录；同一账号并发当班需接管确认；店长账号唯一且不可删除。
4. 测试：e2e 覆盖 登录成功/失败/停用、强制改密、新增店员的账号唯一性与 8 位数字规则、无权限访问被拒。

**前端（web/）**
1. `SignInView`：账号 + 密码（Vant Field），「记住登录状态」默认勾选；登录成功进入 `/register` 并开始当班。
2. 强制改密页/弹窗；`auth` store 接入真实登录与 token 持久化；axios 拦截器处理 401（刷新或登出）。
3. 路由守卫：未登录跳 `/login`；`mustChangePassword` 时跳到改密。

**验收**：用种子店长账号 `10000001` / `12345678` 登录 → 被强制改密 → 进入收银台；店长新增店员后，店员可用初始密码登录并改密。

# 变更日志

- **P0-0 / P0-1**：初始化 Git 仓库；新增 `AGENTS.md`；搭建 `server`（NestJS + Prisma，含 `/api/health` 与统一响应/异常包装）与 `web`（Vue3 + Vant4，含路由骨架、TabBar、axios 封装、auth/cart store）脚手架；落地 14 张表的 Prisma 数据模型、初始迁移 SQL（`0_init`）与种子数据；后端 `npm run build` 与 e2e 测试（2/2）通过，前端 `npm run build` 通过。

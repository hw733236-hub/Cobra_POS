import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';

/**
 * e2e 辅助：直接建一个超级管理员并登录，返回 accessToken。
 *
 * 门店只能有一个超级管理员（superAdminSlot 唯一），但 Role.super_admin 本身不受限，
 * 所以测试账号可以 superAdminSlot 留空，与真实店主账号互不干扰。
 * 每个套件传自己的 account，避免单设备会话互踢。
 */
export const SUPER_ADMIN_PASSWORD = 'SuperAdmin123';

export async function loginSuperAdmin(
  prisma: PrismaService,
  server: any,
  account: string,
): Promise<{ id: number; token: string }> {
  const passwordHash = await bcrypt.hash(SUPER_ADMIN_PASSWORD, 10);
  const user = await prisma.user.upsert({
    where: { account },
    update: {
      passwordHash,
      mustChangePassword: false,
      status: UserStatus.active,
      role: Role.super_admin,
    },
    create: {
      account,
      name: `E2E Super Admin ${account}`,
      passwordHash,
      mustChangePassword: false,
      role: Role.super_admin,
    },
  });

  const login = await request(server)
    .post('/api/auth/login')
    .send({ account, password: SUPER_ADMIN_PASSWORD })
    .expect(201);

  return { id: user.id, token: login.body.data.accessToken };
}
/**
 * 应急会话重置：清空某个账号的活动会话，让它可以在任意设备重新登录。
 *
 * 用法：cd server && npm run session:reset -- 10000001
 * 也支持按姓名重置：npm run session:reset -- "Super Admin"
 *
 * 适用场景：账号在别的地址 / 设备上仍处于登录态，且当前没有可用的
 * 超级管理员会话去做「Force sign out」时。
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const key = process.argv.slice(2).join(' ').trim();
  if (!key) {
    console.error('Usage: npm run session:reset -- <staff id | name>');
    process.exitCode = 1;
    return;
  }

  const users = await prisma.user.findMany({
    where: {
      OR: [{ account: key }, { name: key }],
    },
    select: {
      id: true,
      account: true,
      name: true,
      role: true,
      activeSessionId: true,
      activeDeviceName: true,
    },
  });

  if (users.length === 0) {
    console.error(`No account matched "${key}"`);
    process.exitCode = 1;
    return;
  }
  if (users.length > 1) {
    console.error(`"${key}" matched ${users.length} accounts, use the staff id:`);
    for (const user of users) {
      console.error(`  ${user.account}  ${user.name}`);
    }
    process.exitCode = 1;
    return;
  }

  const [user] = users;
  await prisma.user.update({
    where: { id: user.id },
    data: {
      activeSessionId: null,
      activeDeviceId: null,
      activeDeviceName: null,
      activeSessionAt: null,
    },
  });

  console.log(
    user.activeSessionId
      ? `Session cleared for ${user.account} ${user.name} (was ${user.activeDeviceName ?? 'unknown device'})`
      : `${user.account} ${user.name} had no active session`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
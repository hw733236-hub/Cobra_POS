import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role, User, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomInt } from 'crypto';
import { INITIAL_PASSWORD } from '../auth/auth.service';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import {
  ALL_PERMISSION_KEYS,
  isManagerOrAbove,
  isSuperAdmin,
  permissionData,
  permissionsFromUser,
  normalizePermissions,
  sanitizeStaffPermissions,
  type PermissionKey,
} from '../common/permissions';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

/** 8 位员工号随机区间：10000000–99999999 */
const ACCOUNT_MIN = 10000000;
const ACCOUNT_MAX = 100000000;
const ACCOUNT_ATTEMPTS = 20;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    const users = await this.prisma.user.findMany({ orderBy: { id: 'asc' } });
    return users.map((u) => this.toView(u));
  }

  async create(dto: CreateUserDto, actor: AuthUser) {
    const role = dto.role ?? Role.staff;
    if (role === Role.manager && !isManagerOrAbove(actor.role)) {
      throw new ForbiddenException('Only a manager can create a manager account');
    }
    const permissions =
      role === Role.manager
        ? [...ALL_PERMISSION_KEYS]
        : this.resolvePermissions(dto);
    const passwordHash = await bcrypt.hash(INITIAL_PASSWORD, 10);
    for (let attempt = 0; attempt < ACCOUNT_ATTEMPTS; attempt += 1) {
      const account = await this.generateAccount();
      try {
        const user = await this.prisma.user.create({
          data: {
            account,
            name: dto.name,
            passwordHash,
            role,
            ...permissionData(permissions),
            mustChangePassword: true,
          },
        });
        return { ...this.toView(user), initialPassword: INITIAL_PASSWORD };
      } catch (error) {
        // 并发创建时随机员工号可能撞车，换一个再试。
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          continue;
        }
        throw error;
      }
    }
    throw new ConflictException('Could not allocate a unique staff ID, please retry');
  }

  async update(id: number, dto: UpdateUserDto, actor: AuthUser) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    this.assertCanManageTarget(user, actor, 'update');
    if (user.role === Role.super_admin && dto.status === UserStatus.disabled) {
      throw new BadRequestException('Super Admin account cannot be disabled');
    }
    if (user.role === Role.manager && dto.status === UserStatus.disabled) {
      throw new BadRequestException('Manager account cannot be disabled');
    }
    if (
      !isManagerOrAbove(actor.role) &&
      actor.id === id &&
      (dto.permissions !== undefined || dto.canManageInventory !== undefined)
    ) {
      throw new ForbiddenException('You cannot change your own permissions');
    }

    const data: Prisma.UserUpdateInput = {
      name: dto.name,
      status: dto.status,
    };
    // 经理与超级管理员拥有全部模块权限，不接受逐项授权
    if (
      !isManagerOrAbove(user.role) &&
      (dto.permissions !== undefined || dto.canManageInventory !== undefined)
    ) {
      Object.assign(data, permissionData(this.resolvePermissions(dto, user)));
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data,
    });
    return this.toView(updated);
  }

  async resetPassword(id: number, actor: AuthUser) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    this.assertCanManageTarget(user, actor, 'reset');
    const passwordHash = await bcrypt.hash(INITIAL_PASSWORD, 10);
    await this.prisma.user.update({
      where: { id },
      data: { passwordHash, mustChangePassword: true },
    });
    return { ...this.toView(user), initialPassword: INITIAL_PASSWORD };
  }

  /**
   * 强制退出：清空该员工的活动会话，令其现有 token 立刻失效，
   * 员工可在任意设备重新登录（用于换机 / 忘记退出）。
   */
  async forceSignOut(id: number, actor: AuthUser) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    this.assertCanManageTarget(user, actor, 'sign out');
    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        activeSessionId: null,
        activeDeviceId: null,
        activeDeviceName: null,
        activeSessionAt: null,
      },
    });
    return this.toView(updated);
  }

  /**
   * 合并权限来源：permissions 为覆盖值；canManageInventory 为旧字段增量，
   * 未显式传 permissions 时在现有权限基础上调整 inventory。
   */
  private resolvePermissions(
    dto: { permissions?: string[]; canManageInventory?: boolean },
    current?: User,
  ): PermissionKey[] {
    let permissions =
      dto.permissions !== undefined
        ? sanitizeStaffPermissions(normalizePermissions(dto.permissions))
        : current
          ? sanitizeStaffPermissions(permissionsFromUser(current))
          : [];
    if (dto.canManageInventory === true && !permissions.includes('inventory')) {
      permissions = sanitizeStaffPermissions([...permissions, 'inventory']);
    }
    if (dto.canManageInventory === false) {
      permissions = permissions.filter(
        (key) => !(['inventory', 'purchases', 'suppliers'] as string[]).includes(key),
      );
    }
    return permissions;
  }

  /** 生成未占用的随机 8 位数字账号 */
  private async generateAccount(): Promise<string> {
    for (let attempt = 0; attempt < ACCOUNT_ATTEMPTS; attempt += 1) {
      const candidate = String(randomInt(ACCOUNT_MIN, ACCOUNT_MAX));
      const existing = await this.prisma.user.findUnique({
        where: { account: candidate },
        select: { id: true },
      });
      if (!existing) {
        return candidate;
      }
    }
    throw new ConflictException('Could not allocate a unique staff ID, please retry');
  }

  private toView(user: User) {
    const permissions = permissionsFromUser(user);
    return {
      id: user.id,
      account: user.account,
      name: user.name,
      role: user.role,
      isSuperAdmin: user.role === Role.super_admin,
      permissions,
      canManageInventory: permissions.includes('inventory'),
      canManagePurchases: permissions.includes('purchases'),
      canManageSuppliers: permissions.includes('suppliers'),
      canManageCategories: permissions.includes('categories'),
      canManageFinance: permissions.includes('finance'),
      canManageStaff: permissions.includes('staff'),
      status: user.status,
      mustChangePassword: user.mustChangePassword,
      lastLoginAt: user.lastLoginAt,
      /** 是否仍有活动会话；只暴露布尔与设备名，不暴露 session id */
      signedIn: user.activeSessionId !== null,
      activeDeviceName: user.activeDeviceName,
      activeSessionAt: user.activeSessionAt,
      createdAt: user.createdAt,
    };
  }

  /**
   * 目标账号的操作资格：
   * - 超级管理员账号只允许超级管理员本人操作（改名、改密、强制退出）；
   * - 经理账号只允许经理及以上操作；
   * - 店长只能改自己的密码，不能改自己的权限（沿用旧规则）。
   */
  private assertCanManageTarget(
    target: User,
    actor: AuthUser,
    action: 'update' | 'reset' | 'sign out',
  ): void {
    if (target.role === Role.super_admin && !isSuperAdmin(actor.role)) {
      throw new ForbiddenException(
        'Only the Super Admin can manage the Super Admin account',
      );
    }
    if (target.role === Role.manager && !isManagerOrAbove(actor.role)) {
      throw new ForbiddenException(
        `Only a manager can ${action} a manager account`,
      );
    }
    if (!isManagerOrAbove(actor.role)) {
      throw new ForbiddenException(
        'Only a manager or the Super Admin can manage staff accounts',
      );
    }
  }
}


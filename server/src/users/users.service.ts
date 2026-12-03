import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role, User, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomInt } from 'crypto';
import { INITIAL_PASSWORD } from '../auth/auth.service';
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

  async create(dto: CreateUserDto) {
    const role = dto.role ?? Role.staff;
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
            canManageInventory:
              role === Role.manager || dto.canManageInventory === true,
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
    throw new ConflictException('无法生成唯一员工号，请重试');
  }

  async update(id: number, dto: UpdateUserDto) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    if (user.role === Role.manager && dto.status === UserStatus.disabled) {
      throw new BadRequestException('店长账号不可停用');
    }
    const updated = await this.prisma.user.update({
      where: { id },
      data: { name: dto.name, status: dto.status },
    });
    return this.toView(updated);
  }

  async resetPassword(id: number) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    const passwordHash = await bcrypt.hash(INITIAL_PASSWORD, 10);
    await this.prisma.user.update({
      where: { id },
      data: { passwordHash, mustChangePassword: true },
    });
    return { ...this.toView(user), initialPassword: INITIAL_PASSWORD };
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
    throw new ConflictException('无法生成唯一员工号，请重试');
  }

  private toView(user: User) {
    return {
      id: user.id,
      account: user.account,
      name: user.name,
      role: user.role,
      canManageInventory: user.canManageInventory,
      status: user.status,
      mustChangePassword: user.mustChangePassword,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
    };
  }
}

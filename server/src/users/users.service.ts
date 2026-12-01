import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role, User, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { INITIAL_PASSWORD } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

/** 店员账号从 10000002 起（10000001 保留给店长） */
const STAFF_ACCOUNT_START = 10000002;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    const users = await this.prisma.user.findMany({ orderBy: { id: 'asc' } });
    return users.map((u) => this.toView(u));
  }

  async create(dto: CreateUserDto) {
    const account = await this.generateAccount();
    const passwordHash = await bcrypt.hash(INITIAL_PASSWORD, 10);
    const user = await this.prisma.user.create({
      data: {
        account,
        name: dto.name,
        passwordHash,
        role: Role.staff,
        mustChangePassword: true,
      },
    });
    return { ...this.toView(user), initialPassword: INITIAL_PASSWORD };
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

  /** 生成未占用的 8 位数字账号 */
  private async generateAccount(): Promise<string> {
    const rows = await this.prisma.user.findMany({ select: { account: true } });
    const used = new Set(rows.map((r) => r.account));
    for (let i = STAFF_ACCOUNT_START; i <= 99999999; i += 1) {
      const candidate = String(i);
      if (!used.has(candidate)) {
        return candidate;
      }
    }
    throw new ConflictException('8 位账号已用尽');
  }

  private toView(user: User) {
    return {
      id: user.id,
      account: user.account,
      name: user.name,
      role: user.role,
      status: user.status,
      mustChangePassword: user.mustChangePassword,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
    };
  }
}

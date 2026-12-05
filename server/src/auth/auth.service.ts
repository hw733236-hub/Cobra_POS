import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role, User, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { permissionsFromUser } from '../common/permissions';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { JwtPayload } from './jwt-payload.interface';

/** 系统初始密码，首次登录须强制修改 */
export const INITIAL_PASSWORD = '12345678';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async login(dto: LoginDto) {
    const candidate = await this.prisma.user.findUnique({
      where: { account: dto.account },
    });
    if (!candidate) {
      throw new UnauthorizedException('Invalid staff ID or password');
    }
    if (candidate.status === UserStatus.disabled) {
      throw new UnauthorizedException('This account is disabled');
    }
    const ok = await bcrypt.compare(dto.password, candidate.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('Invalid staff ID or password');
    }

    const deviceId = this.resolveDeviceId(dto.deviceId, candidate.id);
    const deviceName = this.resolveDeviceName(dto.deviceName);

    // 行锁保证两台设备同时登录时只有一个能写入活动会话
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM \`user\` WHERE id = ${candidate.id} FOR UPDATE`,
      );
      const user = await tx.user.findUnique({ where: { id: candidate.id } });
      if (!user || user.status === UserStatus.disabled) {
        throw new UnauthorizedException('Account not found or disabled');
      }
      if (
        user.activeSessionId &&
        user.activeDeviceId &&
        user.activeDeviceId !== deviceId
      ) {
        // 接管会话（换地址/换设备后强制登录）只开放给唯一超级管理员
        if (!dto.takeover) {
          throw new ConflictException(
            `This account is already signed in on ${user.activeDeviceName || 'another device'}. Sign out on that device first, then sign in here.`,
          );
        }
        if (user.role !== Role.super_admin) {
          throw new ForbiddenException(
            'Only the Super Admin can take over an active session',
          );
        }
      }
      const takeover =
        !!user.activeSessionId &&
        !!user.activeDeviceId &&
        user.activeDeviceId !== deviceId;
      const now = new Date();
      // 接管时换新的 session id，旧设备的 token 立即失效
      const sessionId = takeover
        ? randomUUID()
        : user.activeSessionId || randomUUID();
      const updated = await tx.user.update({
        where: { id: user.id },
        data: {
          lastLoginAt: now,
          activeSessionId: sessionId,
          activeDeviceId: deviceId,
          activeDeviceName: deviceName,
          activeSessionAt: now,
        },
      });
      return this.buildSession(updated, sessionId);
    });
  }

  async refresh(refreshToken: string) {
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(refreshToken, {
        secret: this.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Session is no longer valid');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });
    if (!user || user.status === UserStatus.disabled) {
      throw new UnauthorizedException('Account not found or disabled');
    }
    if (!payload.sid || user.activeSessionId !== payload.sid) {
      throw new UnauthorizedException('Session expired, please sign in again');
    }
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { activeSessionAt: new Date() },
    });
    return this.buildSession(updated, payload.sid);
  }

  async logout(userId: number, sessionId: string) {
    // 仅清除与当前 token 匹配的会话，避免旧设备退出时误踢新设备
    await this.prisma.user.updateMany({
      where: { id: userId, activeSessionId: sessionId },
      data: {
        activeSessionId: null,
        activeDeviceId: null,
        activeDeviceName: null,
        activeSessionAt: null,
      },
    });
    return { loggedOut: true };
  }

  async changePassword(userId: number, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('Account not found');
    }
    const ok = await bcrypt.compare(dto.oldPassword, user.passwordHash);
    if (!ok) {
      throw new BadRequestException('Current password is incorrect');
    }
    if (dto.newPassword === INITIAL_PASSWORD) {
      throw new BadRequestException('New password cannot be the initial password');
    }
    if (await bcrypt.compare(dto.newPassword, user.passwordHash)) {
      throw new BadRequestException('New password must differ from the current one');
    }
    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, mustChangePassword: false },
    });
    return { changed: true };
  }

  private get accessSecret(): string {
    return (
      this.config.get<string>('JWT_ACCESS_SECRET') ?? 'dev-access-secret-change-me'
    );
  }

  private get refreshSecret(): string {
    return (
      this.config.get<string>('JWT_REFRESH_SECRET') ??
      'dev-refresh-secret-change-me'
    );
  }

  private resolveDeviceId(deviceId: string | undefined, userId: number): string {
    const normalized = deviceId?.trim();
    return normalized || `legacy-device-${userId}`;
  }

  private resolveDeviceName(deviceName: string | undefined): string {
    const normalized = deviceName?.replace(/\s+/g, ' ').trim().slice(0, 120);
    return normalized || 'another device';
  }

  private buildSession(user: User, sessionId: string) {
    const payload: JwtPayload = {
      sub: user.id,
      account: user.account,
      role: user.role,
      sid: sessionId,
    };
    const accessToken = this.jwt.sign(payload, {
      secret: this.accessSecret,
      expiresIn: this.config.get<string>('JWT_ACCESS_EXPIRES_IN') ?? '2h',
    });
    const refreshToken = this.jwt.sign(payload, {
      secret: this.refreshSecret,
      expiresIn: this.config.get<string>('JWT_REFRESH_EXPIRES_IN') ?? '30d',
    });
    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        account: user.account,
        name: user.name,
        role: user.role as Role,
        permissions: permissionsFromUser(user),
        canManageInventory: user.canManageInventory,
        mustChangePassword: user.mustChangePassword,
      },
    };
  }
}

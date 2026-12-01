import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Role, User, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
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
    const user = await this.prisma.user.findUnique({
      where: { account: dto.account },
    });
    if (!user) {
      throw new UnauthorizedException('账号或密码错误');
    }
    if (user.status === UserStatus.disabled) {
      throw new UnauthorizedException('账号已停用');
    }
    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('账号或密码错误');
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    return this.buildSession(user);
  }

  async refresh(refreshToken: string) {
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(refreshToken, {
        secret: this.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('登录状态已失效');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });
    if (!user || user.status === UserStatus.disabled) {
      throw new UnauthorizedException('账号不存在或已停用');
    }
    return this.buildSession(user);
  }

  async changePassword(userId: number, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('账号不存在');
    }
    const ok = await bcrypt.compare(dto.oldPassword, user.passwordHash);
    if (!ok) {
      throw new BadRequestException('原密码错误');
    }
    if (dto.newPassword === INITIAL_PASSWORD) {
      throw new BadRequestException('新密码不能使用初始密码');
    }
    if (await bcrypt.compare(dto.newPassword, user.passwordHash)) {
      throw new BadRequestException('新密码不能与原密码相同');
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

  private buildSession(user: User) {
    const payload: JwtPayload = {
      sub: user.id,
      account: user.account,
      role: user.role,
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
        mustChangePassword: user.mustChangePassword,
      },
    };
  }
}

import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { UserStatus } from '@prisma/client';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../prisma/prisma.service';
import { permissionsFromUser } from '../common/permissions';
import { JwtPayload } from './jwt-payload.interface';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey:
        config.get<string>('JWT_ACCESS_SECRET') ?? 'dev-access-secret-change-me',
    });
  }

  async validate(payload: JwtPayload) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });
    if (!user || user.status === UserStatus.disabled) {
      throw new UnauthorizedException('Account not found or disabled');
    }
    if (!payload.sid || !user.activeSessionId || user.activeSessionId !== payload.sid) {
      throw new UnauthorizedException('Session expired, please sign in again');
    }
    return {
      id: user.id,
      account: user.account,
      name: user.name,
      role: user.role,
      permissions: permissionsFromUser(user),
      canManageInventory: user.canManageInventory,
      mustChangePassword: user.mustChangePassword,
      sessionId: payload.sid,
    };
  }
}

import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/** JWT 访问令牌守卫 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}

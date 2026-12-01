import { Role } from '@prisma/client';

export interface JwtPayload {
  sub: number;
  account: string;
  role: Role;
}

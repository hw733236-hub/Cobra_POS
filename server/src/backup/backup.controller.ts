import {
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import type { Response } from 'express';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { BackupService } from './backup.service';

/** 数据库备份（店长）：查看状态与列表、立即备份、下载、删除 */
@Controller('backups')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.manager)
export class BackupController {
  constructor(private readonly backupService: BackupService) {}

  @Get()
  status() {
    return this.backupService.status();
  }

  @Post()
  create() {
    return this.backupService.create();
  }

  @Get(':name/download')
  async download(@Param('name') name: string, @Res() res: Response) {
    const file = await this.backupService.resolveFile(name);
    res.download(file, name);
  }

  @Delete(':name')
  remove(@Param('name') name: string) {
    return this.backupService.remove(name);
  }
}
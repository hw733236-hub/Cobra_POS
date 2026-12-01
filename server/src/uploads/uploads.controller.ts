import {
  BadRequestException,
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Role } from '@prisma/client';
import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { extname, join } from 'path';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { UPLOAD_DIR, UPLOAD_ROUTE } from './uploads.constants';

/** 允许的图片扩展名 */
const ALLOWED_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp']);
/** 允许的图片 MIME 类型 */
const ALLOWED_MIME = /^image\/(png|jpe?g|gif|webp|bmp)$/;
/** 单张图片大小上限 2MB */
const MAX_IMAGE_SIZE = 2 * 1024 * 1024;

/** 图片上传（仅店长）：落本地 uploads/ 并返回可访问 URL */
@Controller('uploads')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.manager)
export class UploadsController {
  @Post()
  @UseInterceptors(FileInterceptor('file'))
  async upload(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('请选择要上传的图片');
    }
    if (file.size > MAX_IMAGE_SIZE) {
      throw new BadRequestException('图片不得超过 2MB');
    }
    if (!ALLOWED_MIME.test(file.mimetype)) {
      throw new BadRequestException('仅支持图片文件');
    }

    const ext = extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXT.has(ext) ? ext : '.png';
    const filename = `${randomUUID()}${safeExt}`;

    await mkdir(UPLOAD_DIR, { recursive: true });
    await writeFile(join(UPLOAD_DIR, filename), file.buffer);

    return { url: `${UPLOAD_ROUTE}/${filename}`, size: file.size };
  }
}

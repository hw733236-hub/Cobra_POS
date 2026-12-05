import {
  BadRequestException,
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { extname, join } from 'path';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { UPLOAD_DIR, UPLOAD_ROUTE } from './uploads.constants';

/** 允许的图片扩展名 */
const ALLOWED_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp']);
/** 允许的图片 MIME 类型 */
const ALLOWED_MIME = /^image\/(png|jpe?g|gif|webp|bmp)$/;
/** 单张图片大小上限 2MB */
const MAX_IMAGE_SIZE = 2 * 1024 * 1024;

/** 图片上传（登录员工）：收银员可上传付款凭证，店长可上传商品图 / 收款码 */
@Controller('uploads')
@UseGuards(JwtAuthGuard)
export class UploadsController {
  @Post()
  @UseInterceptors(FileInterceptor('file'))
  async upload(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Choose an image to upload');
    }
    if (file.size > MAX_IMAGE_SIZE) {
      throw new BadRequestException('Image must be 2 MB or smaller');
    }
    if (!ALLOWED_MIME.test(file.mimetype)) {
      throw new BadRequestException('Only image files are supported');
    }

    const ext = extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXT.has(ext) ? ext : '.png';
    const filename = `${randomUUID()}${safeExt}`;

    await mkdir(UPLOAD_DIR, { recursive: true });
    await writeFile(join(UPLOAD_DIR, filename), file.buffer);

    return { url: `${UPLOAD_ROUTE}/${filename}`, size: file.size };
  }
}

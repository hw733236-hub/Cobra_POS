import { join } from 'path';

/** 本地图片上传目录（运行目录下 uploads/） */
export const UPLOAD_DIR = join(process.cwd(), 'uploads');

/** 静态资源访问前缀（与 /api 前缀并列） */
export const UPLOAD_ROUTE = '/uploads';

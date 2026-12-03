import http from './http';
import { prepareImageForUpload } from '@/utils/imageUpload';

export interface UploadResult {
  url: string;
  size: number;
}

/** 上传单张图片（登录员工），大图先在前端压缩，返回可访问 URL */
export async function uploadImage(file: File): Promise<UploadResult> {
  const uploadFile = await prepareImageForUpload(file);
  const form = new FormData();
  form.append('file', uploadFile);
  return http.post('/uploads', form) as unknown as Promise<UploadResult>;
}

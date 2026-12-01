import http from './http';

export interface UploadResult {
  url: string;
  size: number;
}

/** 上传单张图片（仅店长），返回可访问 URL */
export function uploadImage(file: File): Promise<UploadResult> {
  const form = new FormData();
  form.append('file', file);
  return http.post('/uploads', form) as unknown as Promise<UploadResult>;
}

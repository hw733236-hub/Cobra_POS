import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { mkdirSync } from 'fs';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { UPLOAD_DIR } from './uploads/uploads.constants';
import { mountWebApp, readHttpsOptions } from './web-static';

async function bootstrap() {
  const httpsOptions = readHttpsOptions();
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule,
    httpsOptions ? { httpsOptions } : {},
  );

  // 统一 REST 前缀 /api
  app.setGlobalPrefix('api');
  // 内网多设备访问，暂全开放（生产按需收紧）
  app.enableCors();

  // 本地上传图片静态托管（/uploads/<filename>）
  mkdirSync(UPLOAD_DIR, { recursive: true });
  app.useStaticAssets(UPLOAD_DIR, { prefix: '/uploads/' });

  // 生产环境同一端口托管前端（web/dist）
  mountWebApp(app);

  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true }),
  );
  app.useGlobalInterceptors(new ResponseInterceptor());
  app.useGlobalFilters(new AllExceptionsFilter());

  const port = process.env.PORT ? Number(process.env.PORT) : 3000;
  const host = process.env.HOST?.trim();
  if (host) {
    await app.listen(port, host);
  } else {
    await app.listen(port);
  }

  const scheme = httpsOptions ? 'https' : 'http';
  // eslint-disable-next-line no-console
  console.log(`Cobra POS listening on ${scheme}://${host ?? 'localhost'}:${port}`);
  // eslint-disable-next-line no-console
  console.log(`API under ${scheme}://${host ?? 'localhost'}:${port}/api`);
}

void bootstrap();
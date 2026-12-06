import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'node:path';
import session from 'express-session';
import expressLayouts from 'express-ejs-layouts';

// โปรเจกต์นี้เป็น ESM ("type": "module") จึงไม่มี __dirname ต้องใช้ import.meta.dirname แทน
const __dirname = import.meta.dirname;

async function bootstrap() {
  // 2.1 บอกว่าใช้ express
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useGlobalPipes(new ValidationPipe({whitelist: true,forbidNonWhitelisted: true}));
  app.use(
    session({
      secret: process.env.SESSION_SECRET ?? 'change-secret',
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 1000 * 60 * 60 * 4,
      },
    })
  );

  // 2.2 บอกว่าโฟลเดอร์ template อยู่ไหน
  app.setBaseViewsDir(join(__dirname, '..', 'views'));
  // 2.3 เปิดโฟลเดอร์ public ให้เข้าถึงได้ (css, js, รูป)
  app.useStaticAssets(join(__dirname, '..', 'public'));
  // 2.4 ใช้ EJS เป็น template engine
  app.setViewEngine('ejs');

  // 3. layout กลาง: views/layouts/main.ejs
  app.use(expressLayouts);
  app.set('layout', 'layouts/main');

  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();

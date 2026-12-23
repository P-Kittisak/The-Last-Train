import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './AppModule';
import type { Config } from './config';

export async function createServer(config: Config, quiet = false): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.with(config), { logger: quiet ? false : ['error', 'warn', 'log'] });
  app.set('trust proxy', config.TRUST_PROXY);
  app.use(helmet());
  // Four full saves with everything in them stay far below this.
  app.useBodyParser('json', { limit: '256kb' });
  app.enableCors({ origin: config.WEB_ORIGINS, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], allowedHeaders: ['content-type', 'authorization'], maxAge: 86_400 });
  app.enableShutdownHooks();
  return app;
}

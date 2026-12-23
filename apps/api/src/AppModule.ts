import { Controller, Get, Global, Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { SkipThrottle, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthGuard, Public } from './auth/AuthGuard';
import { AuthModule } from './auth/AuthModule';
import { DatabaseErrorFilter } from './common/DatabaseErrorFilter';
import { PrismaService } from './common/PrismaService';
import { CONFIG, type Config } from './config';
import { PlayersModule } from './players/PlayersModule';
import { ProfilesModule } from './profiles/ProfilesModule';
import { ProgressModule } from './progress/ProgressModule';
import { SavesModule } from './saves/SavesModule';
import { SyncModule } from './sync/SyncModule';

@Public()
@SkipThrottle()
@Controller('health')
class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check(): Promise<{ status: 'ok' }> {
    await this.prisma.$queryRaw`SELECT 1`;
    return { status: 'ok' };
  }
}

@Global()
@Module({})
export class AppModule {
  static with(config: Config): DynamicModule {
    return {
      module: AppModule,
      imports: [ThrottlerModule.forRoot([{ limit: 120, ttl: 60_000 }]), AuthModule, PlayersModule, ProfilesModule, SavesModule, ProgressModule, SyncModule],
      controllers: [HealthController],
      providers: [
        { provide: CONFIG, useValue: config },
        PrismaService,
        { provide: APP_FILTER, useClass: DatabaseErrorFilter },
        // The limit comes first: it also has to hold for requests that are turned away.
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
      ],
      exports: [CONFIG, PrismaService],
    };
  }
}

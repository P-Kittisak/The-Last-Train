import { Controller, HttpCode, Module, Post } from '@nestjs/common';
import { z } from 'zod';
import { Me } from '../auth/AuthGuard';
import { PrismaService } from '../common/PrismaService';
import { ZodBody } from '../common/ZodBody';
import { ProgressModule } from '../progress/ProgressModule';
import { Progress, ProgressService } from '../progress/ProgressService';
import { SavesModule } from '../saves/SavesModule';
import { SavesService } from '../saves/SavesService';
import { Slots } from '../saves/schema';

const Sync = z.object({ saves: Slots, progress: Progress });
type Sync = z.infer<typeof Sync>;

@Controller('sync')
class SyncController {
  constructor(private readonly prisma: PrismaService, private readonly saves: SavesService, private readonly progress: ProgressService) {}

  /** A device sends all it has and gets back the sum of all devices. */
  @HttpCode(200)
  @Post()
  sync(@Me() userId: string, @ZodBody(Sync) body: Sync): Promise<Sync> {
    return this.prisma.forPlayer(userId, async (db) => {
      await this.saves.merge(userId, body.saves, db);
      await this.progress.add(userId, body.progress, db);
      return { saves: await this.saves.list(userId, db), progress: await this.progress.get(userId, db) };
    });
  }
}

@Module({ imports: [SavesModule, ProgressModule], controllers: [SyncController] })
export class SyncModule {}

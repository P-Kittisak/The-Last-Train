import { Controller, Get, Module } from '@nestjs/common';
import { Me, Public } from '../auth/AuthGuard';
import { PrismaService } from '../common/PrismaService';
import { ProgressService } from './ProgressService';

@Controller('chapters')
class ChaptersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@Me() userId: string) {
    return this.prisma.chapterProgress.findMany({ where: { userId }, orderBy: { reachedAt: 'asc' }, select: { chapter: true, reachedAt: true } });
  }
}

@Controller('clues')
class CluesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@Me() userId: string) {
    return this.prisma.discoveredClue.findMany({ where: { userId }, orderBy: { foundAt: 'asc' }, select: { clue: true, foundAt: true } });
  }
}

@Controller('endings')
class EndingsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@Me() userId: string) {
    return this.prisma.unlockedEnding.findMany({ where: { userId }, orderBy: { reachedAt: 'asc' }, select: { ending: true, reachedAt: true } });
  }
}

@Controller('achievements')
class AchievementsController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  all() {
    return this.prisma.achievement.findMany({ orderBy: { position: 'asc' }, select: { id: true } });
  }

  @Get('mine')
  mine(@Me() userId: string) {
    return this.prisma.playerAchievement.findMany({ where: { userId }, orderBy: { unlockedAt: 'asc' }, select: { achievementId: true, unlockedAt: true } });
  }
}

/** What is carried, per save. */
@Controller('inventory')
class InventoryController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@Me() userId: string) {
    return this.prisma.inventoryItem.findMany({ where: { userId }, orderBy: [{ slot: 'asc' }, { position: 'asc' }], select: { slot: true, position: true, item: true } });
  }
}

/** What was decided, per save. */
@Controller('choices')
class ChoicesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@Me() userId: string) {
    return this.prisma.playerChoice.findMany({ where: { userId }, orderBy: [{ slot: 'asc' }, { choice: 'asc' }], select: { slot: true, choice: true, value: true } });
  }
}

@Module({
  controllers: [ChaptersController, CluesController, EndingsController, AchievementsController, InventoryController, ChoicesController],
  providers: [ProgressService],
  exports: [ProgressService],
})
export class ProgressModule {}

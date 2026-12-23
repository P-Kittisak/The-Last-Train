import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService, type Db } from '../common/PrismaService';
import { Id } from '../saves/schema';

const Ids = z.array(Id).max(100);
export const Progress = z.object({ chapters: Ids, documents: Ids, endings: Ids, achievements: Ids });
export type Progress = z.infer<typeof Progress>;

/** What a player has seen across all playthroughs. It only ever grows. */
@Injectable()
export class ProgressService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string, db: Db = this.prisma): Promise<Progress> {
    const where = { userId };
    const chapters = await db.chapterProgress.findMany({ where, orderBy: { reachedAt: 'asc' } });
    const clues = await db.discoveredClue.findMany({ where, orderBy: { foundAt: 'asc' } });
    const endings = await db.unlockedEnding.findMany({ where, orderBy: { reachedAt: 'asc' } });
    const achievements = await db.playerAchievement.findMany({ where, orderBy: { achievement: { position: 'asc' } } });
    return { chapters: chapters.map((r) => r.chapter), documents: clues.map((r) => r.clue), endings: endings.map((r) => r.ending), achievements: achievements.map((r) => r.achievementId) };
  }

  async add(userId: string, found: Progress, db: Db): Promise<void> {
    const skipDuplicates = true;
    await db.chapterProgress.createMany({ data: found.chapters.map((chapter) => ({ userId, chapter })), skipDuplicates });
    await db.discoveredClue.createMany({ data: found.documents.map((clue) => ({ userId, clue })), skipDuplicates });
    await db.unlockedEnding.createMany({ data: found.endings.map((ending) => ({ userId, ending })), skipDuplicates });
    // Achievements of a newer game than this server knows are left on the device.
    const known = await db.achievement.findMany({ where: { id: { in: found.achievements } }, select: { id: true } });
    await db.playerAchievement.createMany({ data: known.map(({ id }) => ({ userId, achievementId: id })), skipDuplicates });
  }
}

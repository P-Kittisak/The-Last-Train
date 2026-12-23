import { Controller, Get, Module, Patch } from '@nestjs/common';
import { z } from 'zod';
import { Me } from '../auth/AuthGuard';
import { PrismaService } from '../common/PrismaService';
import { ZodBody } from '../common/ZodBody';

const Change = z.object({ displayName: z.string().trim().min(1).max(40).nullable(), locale: z.enum(['th', 'en', 'ja']) }).partial();
const shown = { displayName: true, locale: true } as const;

@Controller('profiles')
class ProfilesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('me')
  get(@Me() userId: string) {
    return this.prisma.playerProfile.upsert({ where: { userId }, create: { userId }, update: {}, select: shown });
  }

  @Patch('me')
  change(@Me() userId: string, @ZodBody(Change) body: z.infer<typeof Change>) {
    return this.prisma.playerProfile.upsert({ where: { userId }, create: { userId, ...body }, update: body, select: shown });
  }
}

@Module({ controllers: [ProfilesController] })
export class ProfilesModule {}

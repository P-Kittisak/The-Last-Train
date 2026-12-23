import { Controller, Delete, Get, HttpCode, Module, UnauthorizedException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { Me } from '../auth/AuthGuard';
import { AuthModule } from '../auth/AuthModule';
import { AuthService } from '../auth/AuthService';
import { PrismaService } from '../common/PrismaService';
import { ZodBody } from '../common/ZodBody';

const Goodbye = z.object({ password: z.string().min(1).max(128) });

@Controller('players')
class PlayersController {
  constructor(private readonly prisma: PrismaService, private readonly auth: AuthService) {}

  @Get('me')
  async me(@Me() id: string): Promise<{ id: string; email: string; createdAt: Date }> {
    const user = await this.prisma.user.findUnique({ where: { id }, select: { id: true, email: true, createdAt: true } });
    if (!user) throw new UnauthorizedException('Sign in again');
    return user;
  }

  /** Deletes the account and everything that belongs to it. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(204)
  @Delete('me')
  async leave(@Me() id: string, @ZodBody(Goodbye) body: z.infer<typeof Goodbye>): Promise<void> {
    await this.auth.confirm(id, body.password);
    await this.prisma.user.delete({ where: { id } });
  }
}

@Module({ imports: [AuthModule], controllers: [PlayersController] })
export class PlayersModule {}

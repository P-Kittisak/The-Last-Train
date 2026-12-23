import { BadRequestException, Controller, Get, Injectable, Module, NotFoundException, Param, Put, type PipeTransform } from '@nestjs/common';
import { Me } from '../auth/AuthGuard';
import { PrismaService } from '../common/PrismaService';
import { ZodBody } from '../common/ZodBody';
import { SavesService } from './SavesService';
import { SlotContent, SLOTS, type Slot, type Slots } from './schema';

@Injectable()
class SlotPipe implements PipeTransform<string, Slot> {
  transform(value: string): Slot {
    const slot = SLOTS.find((s) => s === value);
    if (!slot) throw new BadRequestException('There is no such slot');
    return slot;
  }
}

@Controller('saves')
class SavesController {
  constructor(private readonly saves: SavesService, private readonly prisma: PrismaService) {}

  @Get()
  list(@Me() userId: string): Promise<Slots> {
    return this.saves.list(userId);
  }

  @Get(':slot')
  async one(@Me() userId: string, @Param('slot', SlotPipe) slot: Slot): Promise<SlotContent> {
    const found = (await this.saves.list(userId))[slot];
    if (!found || !('state' in found)) throw new NotFoundException('This slot is empty');
    return found;
  }

  /** Stores a save, or its deletion. Answers with what the slot holds now, which may be something newer. */
  @Put(':slot')
  put(@Me() userId: string, @Param('slot', SlotPipe) slot: Slot, @ZodBody(SlotContent) body: SlotContent): Promise<SlotContent> {
    return this.prisma.forPlayer(userId, async (db) => {
      await this.saves.merge(userId, { [slot]: body }, db);
      return (await this.saves.list(userId, db))[slot]!;
    });
  }
}

@Module({ controllers: [SavesController], providers: [SavesService], exports: [SavesService] })
export class SavesModule {}

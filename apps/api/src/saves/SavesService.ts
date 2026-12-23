import { Injectable } from '@nestjs/common';
import type { GameSave } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { PrismaService, type Db } from '../common/PrismaService';
import { SLOTS, stampOf, type Slot, type SlotContent, type Slots } from './schema';

/** A clock that runs ahead must not win against every later save of the other devices. */
const AHEAD_MS = 24 * 3600 * 1000;

@Injectable()
export class SavesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, db: Db = this.prisma): Promise<Slots> {
    const rows = await db.gameSave.findMany({ where: { userId } });
    return Object.fromEntries(rows.map((row) => [row.slot, contentOf(row)])) as Slots;
  }

  /** Takes in slots from a device. In every slot the newest one stays. */
  async merge(userId: string, slots: Slots, db: Db): Promise<void> {
    const stored = await this.list(userId, db);
    for (const slot of SLOTS) {
      const [mine, theirs] = [stored[slot], slots[slot]];
      if (theirs && (!mine || stampOf(theirs) > stampOf(mine))) await this.write(userId, slot, theirs, db);
    }
  }

  private async write(userId: string, slot: Slot, content: SlotContent, db: Db): Promise<void> {
    const save = 'state' in content ? content : null;
    const row = { stamp: BigInt(Math.min(stampOf(content), Date.now() + AHEAD_MS)), version: save?.version ?? null, state: save ? save.state : Prisma.DbNull };
    const where = { userId, slot };
    await db.gameSave.upsert({ where: { userId_slot: where }, create: { ...where, ...row }, update: row });
    await db.inventoryItem.deleteMany({ where });
    await db.playerChoice.deleteMany({ where });
    if (!save) return;
    await db.inventoryItem.createMany({ data: save.state.inventory.flatMap((item, position) => (item ? [{ ...where, position, item }] : [])) });
    await db.playerChoice.createMany({ data: Object.entries(save.state.choices).map(([choice, value]) => ({ ...where, choice, value })) });
  }
}

const contentOf = ({ stamp, version, state }: GameSave): SlotContent =>
  state === null ? { deletedAt: Number(stamp) } : ({ version, savedAt: Number(stamp), state } as unknown as SlotContent);

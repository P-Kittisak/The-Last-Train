import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../common/PrismaService';
import { hashPassword, verifyPassword } from './passwords';

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

const SESSION_DAYS = 60;
/** Two requests that cross on the way are no theft. */
const CROSSING_MS = 30_000;
const digest = (token: string): string => createHash('sha256').update(token).digest('hex');
const expiry = (): Date => new Date(Date.now() + SESSION_DAYS * 86_400_000);
const refused = (): UnauthorizedException => new UnauthorizedException('Sign in again');

@Injectable()
export class AuthService {
  /** Compared against when nobody has the address, so the answer takes as long as a real one. */
  private readonly nobody = hashPassword(randomBytes(16).toString('hex'));

  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService) {}

  async register(email: string, password: string): Promise<Tokens> {
    const passwordHash = await hashPassword(password);
    try {
      const user = await this.prisma.user.create({ data: { email, passwordHash, profile: { create: {} } } });
      return await this.open(user.id);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('This address is taken');
      throw error;
    }
  }

  async login(email: string, password: string): Promise<Tokens> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    const right = await verifyPassword(password, user?.passwordHash ?? (await this.nobody));
    if (!user || !right) throw new UnauthorizedException('Wrong address or password');
    await this.prisma.session.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date() } } });
    return this.open(user.id);
  }

  /** A refresh token works once. A spent one that turns up again later was copied, so its session ends for both sides. */
  async refresh(token: string): Promise<Tokens> {
    const [spent, next] = [digest(token), randomBytes(32).toString('base64url')];
    const { count } = await this.prisma.session.updateMany({
      where: { tokenHash: spent, expiresAt: { gt: new Date() } },
      data: { tokenHash: digest(next), spentHash: spent, expiresAt: expiry() },
    });
    if (count === 0) {
      await this.prisma.session.deleteMany({ where: { spentHash: spent, expiresAt: { lt: new Date(expiry().getTime() - CROSSING_MS) } } });
      throw refused();
    }
    const session = await this.prisma.session.findUnique({ where: { tokenHash: digest(next) } });
    if (!session) throw refused();
    return { accessToken: await this.sign(session.userId), refreshToken: next };
  }

  async logout(token: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { tokenHash: digest(token) } });
  }

  async confirm(userId: string, password: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await verifyPassword(password, user.passwordHash))) throw new UnauthorizedException('Wrong password');
  }

  private async open(userId: string): Promise<Tokens> {
    const refreshToken = randomBytes(32).toString('base64url');
    await this.prisma.session.create({ data: { userId, tokenHash: digest(refreshToken), expiresAt: expiry() } });
    return { accessToken: await this.sign(userId), refreshToken };
  }

  private sign(userId: string): Promise<string> {
    return this.jwt.signAsync({ sub: userId });
  }
}

import { createParamDecorator, Injectable, SetMetadata, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

type Signed = Request & { userId?: string };
const PUBLIC = 'public';

/** Lets everybody in. Without it a route needs a signed-in player. */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(PUBLIC, true);
/** The id of the player who is asking. Routes never take an id from the request itself. */
export const Me = createParamDecorator((_: unknown, context: ExecutionContext): string => context.switchToHttp().getRequest<Signed>().userId!);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [context.getHandler(), context.getClass()])) return true;
    const request = context.switchToHttp().getRequest<Signed>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('Sign in first');
    try {
      request.userId = (await this.jwt.verifyAsync<{ sub: string }>(token)).sub;
      return true;
    } catch {
      throw new UnauthorizedException('Sign in again');
    }
  }
}

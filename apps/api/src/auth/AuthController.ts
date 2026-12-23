import { Controller, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { ZodBody } from '../common/ZodBody';
import { Public } from './AuthGuard';
import { AuthService, type Tokens } from './AuthService';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const Register = z.object({ email, password: z.string().min(10).max(128) });
const Login = z.object({ email, password: z.string().min(1).max(128) });
const Refresh = z.object({ refreshToken: z.string().min(1).max(200) });

@Public()
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // Guessing passwords must be slow.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('register')
  register(@ZodBody(Register) body: z.infer<typeof Register>): Promise<Tokens> {
    return this.auth.register(body.email, body.password);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('login')
  login(@ZodBody(Login) body: z.infer<typeof Login>): Promise<Tokens> {
    return this.auth.login(body.email, body.password);
  }

  @HttpCode(200)
  @Post('refresh')
  refresh(@ZodBody(Refresh) body: z.infer<typeof Refresh>): Promise<Tokens> {
    return this.auth.refresh(body.refreshToken);
  }

  @HttpCode(204)
  @Post('logout')
  logout(@ZodBody(Refresh) body: z.infer<typeof Refresh>): Promise<void> {
    return this.auth.logout(body.refreshToken);
  }
}

import { Catch, HttpStatus, Logger, type ArgumentsHost } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** Turns trouble with the database into honest answers, without telling strangers about its insides. */
@Catch(Prisma.PrismaClientKnownRequestError, Prisma.PrismaClientInitializationError, Prisma.PrismaClientRustPanicError)
export class DatabaseErrorFilter extends BaseExceptionFilter {
  private readonly log = new Logger('Database');

  override catch(error: Error & { code?: string }, host: ArgumentsHost): void {
    this.log.error(error.message);
    // A missing user means the account was deleted while its access token still worked.
    if (error.code === 'P2003') return super.catch(new HttpException('Sign in again', HttpStatus.UNAUTHORIZED), host);
    super.catch(new HttpException('The database is not available', HttpStatus.SERVICE_UNAVAILABLE), host);
  }
}

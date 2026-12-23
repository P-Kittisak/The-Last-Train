import { BadRequestException, Body, type PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';

class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    throw new BadRequestException({ message: 'The request is not valid', issues: result.error.issues.slice(0, 5).map((i) => ({ path: i.path.join('.'), message: i.message })) });
  }
}

/** The request body, checked against a schema. Anything not in the schema is dropped. */
export const ZodBody = <T>(schema: ZodType<T>): ParameterDecorator => Body(new ZodPipe(schema));

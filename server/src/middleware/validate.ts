import type { RequestHandler } from 'express';
import type { ZodSchema } from 'zod';
import { HttpError } from '../utils/httpError';

export const validate =
  (schema: ZodSchema, source: 'body' | 'query' | 'params' = 'body'): RequestHandler =>
  (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) throw new HttpError(400, 'Validation failed', result.error.flatten().fieldErrors);
    (req as any)[source] = result.data;
    next();
  };

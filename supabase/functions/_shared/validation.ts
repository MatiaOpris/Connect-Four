import { z } from 'zod';
import { ApiError } from './http.ts';

export const CreateGameRequestSchema = z
  .object({
    difficulty: z.enum(['easy', 'medium', 'hard', 'godlike']),
  })
  .strict();

export const MakeMoveRequestSchema = z
  .object({
    gameId: z.string().uuid(),
    column: z.number().int().min(1).max(7),
    expectedPly: z.number().int().min(0).max(41),
  })
  .strict();

export const AbandonGameRequestSchema = z
  .object({
    gameId: z.string().uuid(),
  })
  .strict();

export type CreateGameInput = z.infer<typeof CreateGameRequestSchema>;
export type MakeMoveInput = z.infer<typeof MakeMoveRequestSchema>;
export type AbandonGameInput = z.infer<typeof AbandonGameRequestSchema>;

export function parseStrict<T>(schema: z.ZodType<T>, payload: unknown): T {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid request payload');
  }
  return parsed.data;
}

import { z } from 'zod';

export const listExercisesQuerySchema = z.object({
  courseId: z.string().trim().min(1).optional(),
  unit: z.coerce.number().int().nonnegative().optional(),
  lesson: z.coerce.number().int().nonnegative().optional(),
  type: z.string().trim().min(1).optional(),
  search: z.string().trim().min(1).optional(),
});

export const exerciseParamsSchema = z.object({
  exerciseId: z.string().trim().min(1),
});

export const exerciseAssetParamsSchema = z.object({
  exerciseId: z.string().trim().min(1),
  '*': z.string().trim().min(1),
});

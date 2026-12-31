import { z } from 'zod';
import { id } from './catalogue-validation';

const timestamp = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();
export const processorRun = z.strictObject({
  id,
  started_at: timestamp,
  finished_at: timestamp,
  busy: z.boolean(),
  examined: count,
  released: count,
  flagged: count,
  failed: count,
});
export const processorHealth = z.strictObject({
  overdue: count,
  runs: z.array(processorRun),
  issues: z.array(
    z.strictObject({
      id,
      reservation_id: id,
      category: z.string(),
      state: z.enum(['retry', 'review']),
      attempts: count,
      updated_at: timestamp,
      retry_at: timestamp.nullable(),
    }),
  ),
});

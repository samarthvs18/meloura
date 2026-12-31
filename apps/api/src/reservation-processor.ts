import { Hono } from 'hono';
import { processorHealth, processorRun } from '@meloura/contracts';
import { requireStaff } from './authorization';
import { type Bindings } from './env';
import { privilegedClient } from './privileged-database';
import { queryResult, RepositoryError } from './repositories/errors';

const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
export function localReservationProcessor(env: Bindings) {
  return (
    ['development', 'test'].includes(env.APP_ENV ?? '') &&
    !!env.SUPABASE_URL &&
    loopback.has(new URL(env.SUPABASE_URL).hostname)
  );
}

export async function runReservationProcessor(env: Bindings, id: string) {
  if (
    !localReservationProcessor(env) ||
    env.RESERVATION_PROCESSOR_MODE !== 'local'
  )
    return;
  const batchSize = Number(env.RESERVATION_PROCESSOR_BATCH ?? '10');
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 25)
    throw Error('Invalid reservation processor batch configuration');
  const db = privilegedClient(env);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return processorRun.parse(
        queryResult(
          await db
            .rpc('process_reservation_expiry', {
              run_id: id,
              batch_size: batchSize,
            })
            .abortSignal(AbortSignal.timeout(4000)),
        ),
      );
    } catch (error) {
      if (
        attempt === 2 ||
        (error instanceof RepositoryError &&
          !['network', 'unavailable', 'conflict'].includes(error.code))
      )
        throw Error('Reservation processor batch did not complete', {
          cause: error,
        });
      await new Promise((resolve) =>
        setTimeout(resolve, 150 * 2 ** attempt + Math.random() * 100),
      );
    }
  }
}

export const reservationProcessorRoutes = new Hono<{
  Bindings: Bindings;
  Variables: { verifiedUserId: string; requestId: string };
}>();
reservationProcessorRoutes.get(
  '/',
  requireStaff('inventory.read'),
  async (c) => {
    c.header('Cache-Control', 'private, no-store');
    if (
      !localReservationProcessor(c.env) ||
      !loopback.has(new URL(c.req.url).hostname)
    )
      return c.notFound();
    try {
      const db = privilegedClient(c.env);
      const [overdue, runs, issues] = await Promise.all([
        db.rpc('reservation_processor_backlog'),
        db
          .from('reservation_processor_runs')
          .select('*')
          .order('started_at', { ascending: false })
          .limit(10),
        db
          .from('reservation_processor_issues')
          .select(
            'id,reservation_id,category,state,attempts,updated_at,retry_at',
          )
          .neq('state', 'resolved')
          .order('updated_at', { ascending: false })
          .limit(25),
      ]);
      return c.json(
        processorHealth.parse({
          overdue: queryResult(overdue),
          runs: queryResult(runs),
          issues: queryResult(issues),
        }),
      );
    } catch {
      return c.json(
        {
          error: {
            code: 'PROCESSOR_STATUS_UNAVAILABLE',
            requestId: c.get('requestId'),
          },
        },
        503,
      );
    }
  },
);

import { z } from 'zod';
export const healthResponse = z.object({
  data: z.object({
    status: z.literal('ok'),
    service: z.literal('meloura-api'),
  }),
});
export type HealthResponse = z.infer<typeof healthResponse>;

export { guestContact, type GuestInput } from './checkout';
export * from './catalogue-validation';
export * from './staff';
export * from './media';

export * from './catalogue-api';

export * from './money';

export * from './merchandising';

export * from './lifecycle';

export * from './catalogue-sync';

export * from './inventory-operations';

export * from './reservations';

export * from './cart';
export * from './checkout-session';

export * from './order';

export * from './reservation-processor';

import { Hono } from 'hono';
import { requireStaff } from '../src/authorization';

export const securityProbe = new Hono().get(
  '/test',
  requireStaff('staff.manage'),
  (c) => c.text('permitted'),
);

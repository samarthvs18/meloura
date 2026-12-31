import { z } from 'zod';
const required = z.string().trim().min(1, 'Required').max(160);
export const guestContact = z.object({
  name: required,
  email: z.email('Enter a valid email address.'),
  mobile: z
    .string()
    .regex(
      /^(?:(?:\+91|0091|91)[\s-]?)?[6-9](?:[\s-]?\d){9}$/,
      'Enter a 10-digit Indian mobile number.',
    )
    .transform((s) => '+91' + s.replace(/\D/g, '').slice(-10)),
  address: required,
  address2: z.string().max(160),
  city: required,
  state: required,
  pin: z.string().regex(/^[1-9]\d{5}$/, 'Enter a six-digit PIN code.'),
  country: z.literal('India'),
  instructions: z.string().max(400),
});
export type GuestInput = z.input<typeof guestContact>;

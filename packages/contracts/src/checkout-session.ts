import { z } from 'zod';
import { id, paise } from './catalogue-validation';
import { guestCart } from './cart';

const text = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .regex(/^[^\p{Cc}<>]*$/u);
const name = text(2, 100).regex(/\p{L}/u);
const mobile = z
  .string()
  .trim()
  .regex(/^(?:\+91[ -]?)?[6-9][0-9]{9}$/)
  .transform((value) => '+91' + value.slice(-10));
export const indianRegions = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
] as const;
export const checkoutContact = z.strictObject({
  name,
  email: z.email().max(254),
  mobile,
});
export const checkoutAddress = z.strictObject({
  recipient: name,
  mobile,
  building: text(1, 100),
  street: text(2, 150),
  line2: text(0, 150).optional(),
  city: text(2, 80),
  region: z.enum(indianRegions),
  pin: z.string().regex(/^[1-9][0-9]{5}$/),
  country: z.literal('IN'),
  landmark: text(0, 100).optional(),
  instructions: text(0, 240).optional(),
});
const operation = z.strictObject({ operationId: id });
const versioned = operation.extend({
  checkoutId: id,
  version: z.number().int().positive(),
});
export const checkoutCommand = z.discriminatedUnion('action', [
  operation.extend({
    action: z.literal('start'),
    cartVersion: z.number().int().positive(),
  }),
  versioned.extend({ action: z.literal('contact'), contact: checkoutContact }),
  versioned.extend({ action: z.literal('address'), address: checkoutAddress }),
  versioned.extend({ action: z.literal('quotes') }),
  versioned.extend({ action: z.literal('select'), quoteId: id }),
  versioned.extend({ action: z.literal('reconcile') }),
  versioned.extend({
    action: z.literal('confirm'),
    acknowledgeSimulation: z.literal(true),
  }),
  versioned.extend({ action: z.literal('cancel') }),
]);
export const deliveryOption = z.strictObject({
  method: z.enum(['local', 'domestic']),
  chargePaise: paise,
  estimate: z.string(),
});
export const checkoutQuote = deliveryOption.extend({
  id,
  expiresAt: z.iso.datetime({ offset: true }),
});
export const checkoutSnapshot = z
  .strictObject({
    id,
    version: z.number().int().positive(),
    cartVersion: z.number().int().positive(),
    status: z.enum([
      'draft',
      'reserved',
      'expired',
      'cancelled',
      'reconciliation',
    ]),
    contact: checkoutContact.nullable(),
    address: checkoutAddress.nullable(),
    quotes: z.array(checkoutQuote),
    selectedQuote: id.nullable(),
    cart: guestCart.unwrap(),
    cartChanged: z.boolean(),
    payablePaise: z.null(),
    reservation: z
      .strictObject({
        id,
        status: z.string(),
        expiresAt: z.iso.datetime({ offset: true }),
        reconciliationRequired: z.boolean(),
      })
      .nullable(),
    expiresAt: z.iso.datetime({ offset: true }),
    serverTime: z.iso.datetime({ offset: true }),
  })
  .nullable();
export type CheckoutCommand = z.infer<typeof checkoutCommand>;
export type CheckoutSnapshot = z.infer<typeof checkoutSnapshot>;
export type DeliveryOption = z.infer<typeof deliveryOption>;

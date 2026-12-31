import type { GuestInput } from '@meloura/contracts';
import type { CartLine } from './pricing';
export const sample: GuestInput = {
  name: 'Demo Guest',
  email: 'guest@example.test',
  mobile: '90000 00000',
  address: '1 Example Lane',
  address2: '',
  city: 'Demo City',
  state: 'Demo State',
  pin: '111111',
  country: 'India',
  instructions: '',
};
export const scenarios = [
  'Multiple options',
  'Local only',
  'Standard only',
  'No options',
  'Failure',
  'Expired',
] as const;
export type Scenario = (typeof scenarios)[number];
export interface Quote {
  method: 'Local' | 'Standard';
  feePaise: number;
  expires: number;
}
export function mockQuotes(s: Scenario, now: number): Quote[] {
  if (s === 'Failure')
    throw Error('Simulated quote failed. Choose a scenario and retry.');
  const options: Quote[] = [
    { method: 'Local', feePaise: 2000, expires: now + 300000 },
    { method: 'Standard', feePaise: 4000, expires: now + 300000 },
  ];
  if (s === 'Expired') return options.map((q) => ({ ...q, expires: now - 1 }));
  if (s === 'No options') return [];
  return options.filter(
    (q) => s === 'Multiple options' || s.startsWith(q.method),
  );
}
export const paymentScenarios = ['Success', 'Failure', 'Cancelled'] as const;
export type Outcome = (typeof paymentScenarios)[number];
export async function mockPayment(outcome: Outcome) {
  await new Promise((resolve) => setTimeout(resolve, 450));
  return outcome;
}
export interface Receipt {
  ref: string;
  lines: CartLine[];
  quote: Quote;
}
let receipt: Receipt | null = null;
export function capture(lines: CartLine[], quote: Quote) {
  receipt = structuredClone({
    ref: 'DEMO-' + crypto.randomUUID(),
    lines,
    quote,
  });
  return receipt;
}
export function lastReceipt() {
  return receipt;
}

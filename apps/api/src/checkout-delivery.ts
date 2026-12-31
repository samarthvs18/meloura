import type { DeliveryOption } from '@meloura/contracts';

export interface DeliveryDestination {
  country: 'IN';
  region: string;
  pin: string;
}

export interface DeliveryQuoteRequest {
  destination: DeliveryDestination;
  packs: ReadonlyArray<{ variantId: string; quantity: number }>;
}

export interface DeliveryProvider<Context = DeliveryQuoteRequest> {
  mode: 'simulation' | 'shiprocket-quick' | 'shiprocket-domestic';
  quote(
    context: Context,
  ): Promise<
    | { status: 'available'; options: DeliveryOption[] }
    | { status: 'unavailable' }
  >;
}

export const simulatedDelivery: DeliveryProvider<string | undefined> = {
  mode: 'simulation',
  async quote(scenario) {
    if (scenario === 'unavailable') return { status: 'unavailable' };
    const options: DeliveryOption[] = [
      {
        method: 'local',
        chargePaise: 4900,
        estimate: 'Same-day test window',
      },
      {
        method: 'domestic',
        chargePaise: 9900,
        estimate: 'Two to five days in the simulation',
      },
    ];
    if (scenario === 'none') return { status: 'available', options: [] };
    if (scenario === 'changed') options[0].chargePaise += 100;
    return {
      status: 'available',
      options:
        scenario === 'local' || scenario === 'domestic'
          ? options.filter(({ method }) => method === scenario)
          : options,
    };
  },
};

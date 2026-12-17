import { describe, expect, it } from 'vitest';
import { RACE_KIT_CLAIMING_ITEM, RACE_KIT_DELIVERY_OPTION } from '@/lib/events/race-kit';
import { readRaceKitDeliveryRates } from '@/lib/events/race-kit-delivery';
import { raceKitItemSchema } from '@/lib/events/race-kit-config';

describe('race kit delivery rates', () => {
  const rate = { id: 'luzon', name: 'Around Luzon', description: 'Delivery to Luzon addresses', price_cents: 15000 };

  it('reads and normalizes valid saved rates', () => {
    expect(readRaceKitDeliveryRates([{ ...rate, name: ' Around Luzon ' }])).toEqual([{ ...rate, name: 'Around Luzon' }]);
  });

  it('ignores malformed and out-of-range rates from saved JSON', () => {
    expect(readRaceKitDeliveryRates([rate, { ...rate, id: 'bad id' }, { ...rate, price_cents: -1 }, null])).toEqual([rate]);
    expect(readRaceKitDeliveryRates({ rates: [rate] })).toEqual([]);
  });

  it('accepts delivery rates in the existing race kit JSON details payload', () => {
    const result = raceKitItemSchema.safeParse({
      item_code: 'race-kit-claiming',
      item_name: RACE_KIT_CLAIMING_ITEM,
      quantity: 1,
      details: { kind: 'product', variants: ['Bacolod', RACE_KIT_DELIVERY_OPTION], delivery_rates: [rate] },
      is_active: true,
      display_order: 0,
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.details.delivery_rates).toEqual([rate]);
  });

  it('rejects invalid delivery rate settings at the organizer API schema boundary', () => {
    const result = raceKitItemSchema.safeParse({
      item_code: 'race-kit-claiming',
      item_name: RACE_KIT_CLAIMING_ITEM,
      quantity: 1,
      details: { kind: 'product', variants: [RACE_KIT_DELIVERY_OPTION], delivery_rates: [{ ...rate, price_cents: 100_000_001 }] },
      is_active: true,
      display_order: 0,
    });
    expect(result.success).toBe(false);
  });
});

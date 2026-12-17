export type RaceKitDeliveryRate = {
  id: string;
  name: string;
  description: string;
  price_cents: number;
};

/** Read only valid organizer-defined rates from a race kit claiming item. */
export function readRaceKitDeliveryRates(value: unknown): RaceKitDeliveryRate[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((candidate) => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
    const rate = candidate as Record<string, unknown>;
    if (typeof rate.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(rate.id)) return [];
    if (typeof rate.name !== 'string' || !rate.name.trim() || rate.name.trim().length > 100) return [];
    if (typeof rate.description !== 'string' || rate.description.trim().length > 240) return [];
    if (!Number.isSafeInteger(rate.price_cents) || Number(rate.price_cents) < 0 || Number(rate.price_cents) > 100_000_000) return [];
    return [{ id: rate.id, name: rate.name.trim(), description: rate.description.trim(), price_cents: Number(rate.price_cents) }];
  });
}

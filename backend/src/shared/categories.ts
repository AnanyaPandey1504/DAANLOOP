/**
 * Authoritative uppercase clothing categories shared across NGO requests and inventory.
 * Matches local/operations.ts (`jackets` -> `WINTER_JACKETS`) and frontend CLOTHING_CATEGORIES.
 */
export const SUPPORTED_CLOTHING_CATEGORIES = [
  'WINTER_JACKETS',
  'BLANKETS',
  'SWEATERS',
  'THERMALS',
  'SHAWLS',
  'SOCKS',
] as const;

export type SupportedClothingCategory =
  (typeof SUPPORTED_CLOTHING_CATEGORIES)[number];

export function isSupportedClothingCategory(category: string): boolean {
  return (SUPPORTED_CLOTHING_CATEGORIES as readonly string[]).includes(
    category
  );
}

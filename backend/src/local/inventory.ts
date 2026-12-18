import type { LocalDatabase } from './database';
import { category } from './donations';
import { fail } from './http';
import type { ReservedAllocation } from '../modules/ngo-requests/ngo-requests.types';

export const stockCategory = category;
export type StockCategory = typeof stockCategory.options[number];
export type StockItem = { category: StockCategory; quantity: number };
export type Stock = Record<'available' | 'reserved' | 'pickedUp' | 'inTransit' | 'delivered' | 'missing', number>;
export const stockName = (name: string) => stockCategory.parse(name === 'WINTER_JACKETS' ? 'jackets' : name.toLowerCase());
export const requestCategories = stockCategory.options.map((name) => name === 'jackets' ? 'WINTER_JACKETS' : name.toUpperCase());
type LocatedStock = Stock & { locationId: string; category: StockCategory; version: number };

function emptyCounts(): Stock {
  return { available: 0, reserved: 0, pickedUp: 0, inTransit: 0, delivered: 0, missing: 0 };
}

export function createInventory(database: LocalDatabase, locationIds: string[]) {
  const key = (locationId: string, category: StockCategory) => locationId + ':' + category;
  const inventory = database.table<LocatedStock>('Inventory', locationIds.flatMap((locationId) =>
    stockCategory.options.map((category): [string, LocatedStock] => [key(locationId, category), { ...emptyCounts(), locationId, category, version: 0 }]),
  ));
  function get(locationId: string, category: string) {
    return inventory.get(key(locationId, stockName(category))) ?? fail(404, 'Stock location not found.');
  }
  function rows() {
    return stockCategory.options.map((category) => {
      const counts = emptyCounts();
      for (const row of inventory.values()) if (row.category === category) {
        for (const field of Object.keys(counts) as (keyof Stock)[]) counts[field] += row[field];
      }
      return { category, ...counts };
    });
  }
  function allocate(items: { category: string; quantity: number }[]): ReservedAllocation[] {
    return items.flatMap(({ category, quantity }) => {
      let remaining = quantity;
      const allocations: ReservedAllocation[] = [];
      for (const locationId of locationIds) {
        const count = Math.min(get(locationId, category).available, remaining);
        if (count > 0) allocations.push({ locationId, category, quantity: count });
        remaining -= count;
      }
      if (remaining > 0) return fail(409, 'Insufficient available stock for ' + category + '.');
      return allocations;
    });
  }
  function move(allocations: ReservedAllocation[], from: keyof Stock, to: keyof Stock) {
    for (const allocation of allocations) {
      const row = get(allocation.locationId, allocation.category);
      if (row[from] < allocation.quantity) return fail(409, 'Inventory changed; refresh and try again.');
      row[from] -= allocation.quantity;
      row[to] += allocation.quantity;
      row.version++;
    }
  }
  return {
    get, rows, allocate, move,
    byLocation: () => [...inventory.values()],
    available: (category: string) => rows().find((row) => row.category === stockName(category))!.available,
    credit: (locationId: string, category: string, delta: number) => {
      const row = get(locationId, category);
      if (row.available + delta < 0) return fail(409, 'Available inventory cannot go below zero.');
      row.available += delta;
      row.version++;
      return row;
    },
    receive: (allocations: ReservedAllocation[], items: StockItem[]) => {
      const received = new Map(items.map(({ category, quantity }) => [category, quantity]));
      for (const allocation of allocations) {
        const name = stockName(allocation.category);
        const count = Math.min(allocation.quantity, received.get(name) ?? 0);
        received.set(name, (received.get(name) ?? 0) - count);
        if (count > 0) move([{ ...allocation, quantity: count }], 'inTransit', 'delivered');
        if (count < allocation.quantity) move([{ ...allocation, quantity: allocation.quantity - count }], 'inTransit', 'missing');
      }
    },
  };
}

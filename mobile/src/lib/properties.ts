import type { Blueprint, Property, Role } from './types';

function numberKey(value: string | number) {
  const digits = String(value).replace(/\D/g, '');
  return digits ? String(Number(digits)) : '';
}
export const canReview = (role: string) => ['admin', 'manager', 'broker'].includes(role);
export const canReserve = (role: string, property: Property) => role === 'client' && property.status === 'available' && !property.needsReview;

export function buildProperties(blueprints: Blueprint[], _role: Role = 'client'): Property[] {
  // Mirror existing API visibility: administrators may also view unpublished Blueprints.
  const published = blueprints.filter((blueprint) => blueprint.id && blueprint.status === 'published');
  const rows = published.flatMap((blueprint) => (blueprint.lots || [])
    .filter((lot) => lot.id && lot.blueprint === blueprint.id && lot.status !== 'open_space')
    .map((lot) => ({ blueprint, lot })));
  // This is only the existing reservation ambiguity safeguard, never a membership join.
  const identity = (blueprint: Blueprint, block: string, number: string) =>
    JSON.stringify([blueprint.title || 'Subdivision Blueprint', block, numberKey(number)]);
  const counts = new Map<string, Set<string>>();
  for (const { blueprint, lot } of rows) {
    const key = identity(blueprint, lot.block_number, lot.lot_number);
    if (!counts.has(key)) counts.set(key, new Set());
    counts.get(key)!.add(lot.id);
  }
  const seen = new Set<string>();
  const properties: Property[] = [];
  for (const { blueprint, lot } of rows) {
    if (seen.has(lot.id)) continue;
    seen.add(lot.id);
    properties.push({
      key: `map-${lot.id}`, blueprintId: blueprint.id, reservationId: lot.id,
      title: `Lot ${numberKey(lot.lot_number) || lot.lot_number}`,
      subdivision: blueprint.title || 'Subdivision Blueprint',
      block: lot.block_number, number: String(lot.lot_number),
      area: Number(lot.area_sqm || lot.size || 0), price: Number(lot.price || 0),
      status: lot.status,
      image: blueprint.display_url || blueprint.image_url, location: lot.location_url,
      needsReview: blueprint.status !== 'published' || !numberKey(lot.lot_number) ||
        (counts.get(identity(blueprint, lot.block_number, lot.lot_number))?.size || 0) > 1,
    });
  }
  return properties.sort((a, b) => a.subdivision.localeCompare(b.subdivision) || a.block.localeCompare(b.block, undefined, { numeric: true }) || a.number.localeCompare(b.number, undefined, { numeric: true }));
}


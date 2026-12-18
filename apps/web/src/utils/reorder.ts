/** Move by one row or to a drop target, leaving filtered-out IDs in their original slots. */
export function orderedIdsAfterMove<T extends { id: string }>(
  rows: readonly T[],
  id: string,
  destination: -1 | 1 | string,
  visible: (row: T) => boolean = () => true,
): string[] | null {
  const ids = rows.filter(visible).map((row) => row.id);
  const from = ids.indexOf(id);
  const to = typeof destination === 'string' ? ids.indexOf(destination) : from + destination;
  if (from < 0 || to < 0 || to >= ids.length || from === to) return null;

  ids.splice(from, 1);
  ids.splice(to, 0, id);
  let next = 0;
  return rows.map((row) => (visible(row) ? ids[next++]! : row.id));
}

type ServiceRow = { id: string; categoryId: string; isActive: boolean };

export function serviceOrderAfterMove(
  services: readonly ServiceRow[],
  service: ServiceRow,
  destination: -1 | 1 | string,
  showInactive: boolean,
) {
  return orderedIdsAfterMove(
    services.filter((row) => row.categoryId === service.categoryId),
    service.id,
    destination,
    (row) => showInactive || row.isActive,
  );
}

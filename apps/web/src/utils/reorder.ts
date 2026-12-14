/** Swap two visible neighbours, keeping every other ID in its original slot. */
export function orderedIdsAfterMove<T extends { id: string }>(
  rows: readonly T[],
  id: string,
  direction: -1 | 1,
  visible: (row: T) => boolean = () => true,
): string[] | null {
  const from = rows.findIndex((row) => row.id === id && visible(row));
  if (from < 0) return null;

  for (let to = from + direction; to >= 0 && to < rows.length; to += direction) {
    const neighbour = rows[to];
    if (!neighbour || !visible(neighbour)) continue;
    const ids = rows.map((row) => row.id);
    ids[from] = neighbour.id;
    ids[to] = id;
    return ids;
  }
  return null;
}

type ServiceRow = { id: string; categoryId: string; isActive: boolean };

export function serviceOrderAfterMove(
  services: readonly ServiceRow[],
  service: ServiceRow,
  direction: -1 | 1,
  showInactive: boolean,
) {
  return orderedIdsAfterMove(
    services.filter((row) => row.categoryId === service.categoryId),
    service.id,
    direction,
    (row) => showInactive || row.isActive,
  );
}

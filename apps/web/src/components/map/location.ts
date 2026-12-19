import { MapOrigin, type DistrictMap, type SiteMap } from '@molodost/shared';

// The shape of the bundled extract is fixed even if a future release
// changes the default contact address. Permit only formatting differences.
export function localAddress(address: string) {
  return /^(?:(?:г|город)\.?\s*)?липецк[,\s]+(?:(?:ул|улица)\.?\s*)?пушкина[,\s]+(?:(?:д|дом)\.?\s*)?4$/iu.test(
    address.trim(),
  );
}

export function matchesAddress(
  config: DistrictMap | undefined,
  address: string,
): config is DistrictMap {
  return (
    !!config &&
    config.address === address &&
    (config.origin ? MapOrigin.safeParse(config.origin).success : localAddress(address))
  );
}

export function location(map: SiteMap, address: string) {
  if (!map.hidden && map.provider === 'salon' && matchesAddress(map.district, address))
    return map.district;
}

// A move preserves the visual identity but invalidates entrance details,
// including the old pin offset and any room number.
export function defaultDistrict(
  address: string,
  previous?: DistrictMap,
  origin?: MapOrigin,
): DistrictMap {
  return {
    address,
    x: 0,
    y: 0,
    level: previous?.level ?? 2,
    marker: previous?.marker ?? 'logo',
    imageUrl: previous?.imageUrl ?? '',
    note: '',
    ...(origin && { origin }),
  };
}

export function forAddress(address: string, previous?: DistrictMap) {
  return matchesAddress(previous, address) ? previous : defaultDistrict(address, previous);
}

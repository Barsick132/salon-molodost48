/**
 * Service catalogue types — the minimal shape we need on the public
 * home page for the "services preview" block.
 *
 * Mirrors parts of `Service` and `ServiceCategory` from the public
 * `/api/services` endpoint. We don't import the full Prisma types
 * here because the home page only needs a subset, and over-exposing
 * fields invites accidental admin-only data into the public bundle.
 */

export interface ServiceSummary {
  id: string;
  name: string;
  priceFrom: number | null;
  priceTo: number | null;
  durationMinutes: number | null;
  isPopular: boolean;
}

export interface ServiceCategorySummary {
  id: string;
  name: string;
  slug: string;
  icon: string;
  imageUrl?: string;
  description: string;
  services: ServiceSummary[];
}

const plural = new Intl.PluralRules('ru');

export function countServices(count: number) {
  const form = plural.select(count);
  return `${count} ${form === 'one' ? 'услуга' : form === 'few' ? 'услуги' : 'услуг'}`;
}

export function formatPrice({
  priceFrom: from,
  priceTo: to,
}: Pick<ServiceSummary, 'priceFrom' | 'priceTo'>) {
  if (from == null && to == null) return 'По запросу';
  const fmt = (n: number) => n.toLocaleString('ru-RU');
  if (from == null) return `до ${fmt(to!)} ₽`;
  if (to == null || from === to) return `${fmt(from)} ₽`;
  return `${fmt(from)}–${fmt(to)} ₽`;
}

export function formatDuration({ durationMinutes }: Pick<ServiceSummary, 'durationMinutes'>) {
  if (!durationMinutes) return '';
  const h = Math.floor(durationMinutes / 60);
  const m = durationMinutes % 60;
  return [h && `${h} ч`, m && `${m} мин`].filter(Boolean).join(' ');
}

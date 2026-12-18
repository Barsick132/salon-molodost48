import {
  promotionStatus,
  promotionToday,
  type Promotion,
  type PromotionDetails,
  type PromotionStatus,
} from '@molodost/shared';

export const promotionStatusLabel: Record<PromotionStatus, string> = {
  active: 'Действует',
  scheduled: 'Запланирована',
  expired: 'Завершена',
  archived: 'В архиве',
};

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

// A calendar date in the salon's schedule must stay the same in every visitor's time zone.
function displayDate(value: string) {
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) ? dateFormat.format(date) : '';
}

export function promotionPeriod({
  startDate,
  endDate,
}: Pick<PromotionDetails, 'startDate' | 'endDate'>) {
  const from = displayDate(startDate);
  const until = displayDate(endDate);
  if (from && until) return from === until ? from : 'С ' + from + ' по ' + until;
  if (until) return 'По ' + until;
  return from ? 'С ' + from : '';
}

export function selectedPromotions(
  items: Promotion[],
  selection: string[],
  preview: 'public' | 'page' | 'editor',
) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const today = promotionToday();
  return selection.flatMap((id) => {
    const item = byId.get(id);
    if (!item) return [];
    // Public results are already filtered by the server's clock.
    if (preview === 'public') return [item];
    const status = promotionStatus(item, today);
    return status === 'active' || (preview === 'editor' && status === 'scheduled') ? [item] : [];
  });
}

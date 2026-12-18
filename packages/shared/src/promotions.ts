import { z } from 'zod';
import { PhotoFocus } from './photos.js';

export const MAX_PROMOTIONS = 60;
export const MAX_HOME_PROMOTIONS = 12;
export const PROMOTION_IMAGE_PREFIX = '/api/promotions/images/';
export const PromotionOrder = z
  .object({ ids: z.array(z.string().uuid()).max(MAX_PROMOTIONS) })
  .strict();

const optionalText = (max: number) => z.string().trim().max(max).default('');
const optionalDate = z
  .string()
  .date('Проверьте дату')
  .regex(/^(?!0000)/, 'Проверьте год')
  .or(z.literal(''))
  .default('');

export const PromotionOptions = z
  .object({
    enabled: z.boolean().default(false),
    title: z.string().trim().min(1, 'Укажите название раздела').max(48).default('Акции'),
    description: optionalText(500),
  })
  .strict();
export type PromotionOptions = z.infer<typeof PromotionOptions>;

export const PromotionImageUrl = z
  .string()
  .regex(
    /^\/api\/promotions\/images\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.(jpg|png|webp)$/,
    'Загрузите фотографию акции',
  );

export const PromotionDetails = z
  .object({
    title: z.string().trim().min(1, 'Укажите название акции').max(100),
    description: z.string().trim().min(1, 'Добавьте описание акции').max(3000),
    badge: optionalText(40),
    conditions: optionalText(1600),
    startDate: optionalDate,
    endDate: optionalDate,
    imageUrl: PromotionImageUrl.or(z.literal('')).default(''),
    photoFocus: PhotoFocus,
    alt: optionalText(200),
    archived: z.boolean().default(false),
  })
  .strict()
  .refine((item) => !item.endDate || item.endDate >= item.startDate, {
    message: 'Дата окончания не может быть раньше даты начала',
    path: ['endDate'],
  });
export type PromotionDetails = z.infer<typeof PromotionDetails>;
export interface Promotion extends PromotionDetails {
  id: string;
}
export interface Promotions {
  options: PromotionOptions;
  items: Promotion[];
}

export const PromotionBlock = z
  .object({
    motion: z.boolean().optional(),
    title: optionalText(120),
    description: optionalText(500),
    selection: z
      .array(z.string().uuid())
      .max(MAX_HOME_PROMOTIONS)
      .refine((ids) => ids.length === new Set(ids).size, 'Выберите акции без повторов')
      .default([]),
    showLink: z.boolean().default(true),
  })
  .strict();
export type PromotionBlock = z.infer<typeof PromotionBlock>;

const salonDate = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Moscow',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The whole salon uses Lipetsk calendar days, regardless of a visitor's time zone. */
export function promotionToday(now = new Date()): string {
  const parts = Object.fromEntries(
    salonDate.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export type PromotionStatus = 'active' | 'scheduled' | 'expired' | 'archived';
export function promotionStatus(
  item: Pick<PromotionDetails, 'archived' | 'startDate' | 'endDate'>,
  today = promotionToday(),
): PromotionStatus {
  if (item.archived) return 'archived';
  if (item.startDate > today) return 'scheduled';
  if (item.endDate && item.endDate < today) return 'expired';
  return 'active';
}

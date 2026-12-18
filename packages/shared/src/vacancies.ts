import { z } from 'zod';

export const MAX_VACANCIES = 60;
export const VACANCY_IMAGE_PREFIX = '/api/vacancies/images/';
export const VacancyOrder = z
  .object({ ids: z.array(z.string().uuid()).max(MAX_VACANCIES) })
  .strict();

export const VacancyOptions = z
  .object({
    enabled: z.boolean().default(false),
    title: z.string().trim().min(1, 'Укажите название раздела').max(48).default('Вакансии'),
    description: z.string().trim().max(500).default(''),
  })
  .strict();
export type VacancyOptions = z.infer<typeof VacancyOptions>;

function validContact(value: string) {
  if (!value) return true;
  if (/^\+?[\d ()-]+$/.test(value)) {
    const digits = value.replace(/\D/g, '');
    return value.length <= 40 && digits.length >= 7 && digits.length <= 15;
  }
  if (/^https:\/\//i.test(value)) {
    if (/[\s\\\u0000-\u001f]/.test(value) || !/^https:\/\/[^/?#@]+(?:[/?#]|$)/i.test(value))
      return false;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password;
    } catch {
      return false;
    }
  }
  return z.string().email().max(254).safeParse(value).success && !/[?#%]/.test(value);
}

export const VacancyImageUrl = z
  .string()
  .regex(
    /^\/api\/vacancies\/images\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.(jpg|png|webp)$/,
    'Загрузите фотографию вакансии',
  );

const optionalText = (max: number) => z.string().trim().max(max).default('');
export const VacancyDetails = z
  .object({
    title: z.string().trim().min(1, 'Укажите должность').max(100),
    description: z.string().trim().min(1, 'Добавьте описание вакансии').max(3000),
    salary: optionalText(100),
    schedule: optionalText(100),
    experience: optionalText(100),
    responsibilities: optionalText(2000),
    requirements: optionalText(2000),
    conditions: optionalText(2000),
    applyTo: optionalText(500).refine(
      validContact,
      'Введите телефон, email или HTTPS-ссылку без логина и пароля',
    ),
    imageUrl: VacancyImageUrl.or(z.literal('')).default(''),
    photoFocus: z
      .enum([
        'left top',
        'center top',
        'right top',
        'left center',
        'center',
        'right center',
        'left bottom',
        'center bottom',
        'right bottom',
      ])
      .default('center'),
    alt: optionalText(200),
    archived: z.boolean().default(false),
  })
  .strict();
export type VacancyDetails = z.infer<typeof VacancyDetails>;

export interface Vacancy extends VacancyDetails {
  id: string;
}
export interface Vacancies {
  options: VacancyOptions;
  items: Vacancy[];
}

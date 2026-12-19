// Only catalogue identifiers and these keys may be sent. Never collect the
// full address of a page, referrer, search text or the contents of a form.
export const pageLabels = {
  home: 'Главная',
  services: 'Услуги и цены',
  contacts: 'Контакты',
  gallery: 'Наши работы',
  promotions: 'Акции',
  products: 'Товары',
  promotion: 'Карточка акции',
  product: 'Карточка товара',
  vacancies: 'Вакансии',
  vacancy: 'Карточка вакансии',
} as const;
export const areaLabels = {
  header: 'Шапка',
  menu: 'Мобильное меню',
  cover: 'Обложка',
  footer: 'Подвал',
  services: 'Прайс',
  gallery: 'Галерея',
  promotions: 'Акции',
  products: 'Товары',
  contacts: 'Контакты',
  booking: 'Блок записи',
  content: 'Содержание страницы',
} as const;
export const actionLabels = {
  view: 'Просмотр',
  book: 'Онлайн-запись',
  phone: 'Нажатие на телефон',
  directions: 'Маршрут в Картах',
  email: 'Электронная почта',
  social: 'Переход в соцсеть',
  navigate: 'Переход на страницу',
  category: 'Категория услуг',
  work: 'Просмотр работы',
  promotion: 'Открытие акции',
  product: 'Открытие товара',
  vacancy: 'Открытие вакансии',
  apply: 'Отклик на вакансию',
  routeDialog: 'Как проехать',
  share: 'Копирование ссылки',
  faq: 'Раскрытие вопроса',
  galleryFilter: 'Фильтр работ',
  carousel: 'Листание фото',
  moreWorks: 'Ещё работы',
  theme: 'Выбор темы',
  menu: 'Открытие меню',
  search: 'Поиск по прайсу',
} as const;
export const sourceLabels = {
  direct: 'Прямой или неизвестный',
  google: 'Google',
  yandex: 'Яндекс',
  search: 'Другие поисковики',
  vk: 'ВКонтакте',
  telegram: 'Telegram',
  social: 'Другие соцсети',
  maps: 'Карты',
  referral: 'Другие сайты',
  ads: 'Реклама',
} as const;
export const deviceLabels = { mobile: 'Телефон', tablet: 'Планшет', desktop: 'Компьютер' } as const;

export type MetricPage = keyof typeof pageLabels;
export type MetricAction = keyof typeof actionLabels;
export type MetricArea = keyof typeof areaLabels;
export type MetricSource = keyof typeof sourceLabels;
export type MetricDevice = keyof typeof deviceLabels;
export const goalActions = ['book', 'phone', 'directions', 'email', 'social'] as const;
export type GoalAction = (typeof goalActions)[number];

export interface Measurement {
  consent: true;
  id: string;
  visitor: string;
  session: string;
  page: MetricPage;
  action: MetricAction;
  area: MetricArea;
  target?: string;
  source: MetricSource;
  device: MetricDevice;
}

export interface MetricTotals {
  visitors: number;
  visits: number;
  views: number;
  clicks: number;
  converted: number; // Distinct visits with one or more goal actions.
  convertedVisitors: number;
  bookings: number; // Visits with a booking click. No DIKIDI appointment data.
}
export interface MetricPoint extends MetricTotals {
  label: string; // Local YYYY-MM-DD or HH:00 for one day.
}
export interface MetricGoal {
  action: GoalAction;
  clicks: number;
  visits: number;
  visitors: number;
}
export interface MetricPageRow extends MetricTotals {
  page: MetricPage;
}
export interface MetricClick {
  action: MetricAction;
  page: MetricPage;
  area: MetricArea;
  target: string;
  targetId?: string; // Public content ID only. Absent or empty for older events and static links.
  clicks: number;
  visits: number;
  visitors: number;
}
export interface MetricSegment extends MetricTotals {
  label: string;
}
export interface MetricHour {
  weekday: number; // 1 = Monday ... 7 = Sunday.
  hour: number;
  visits: number;
  views: number;
  clicks: number;
  converted: number;
}
export interface AnalyticsReport {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  generatedAt: string;
  firstDay: string | null;
  current: MetricTotals;
  previous: MetricTotals;
  trend: MetricPoint[];
  goals: MetricGoal[];
  pages: MetricPageRow[];
  clicks: MetricClick[];
  sources: MetricSegment[];
  devices: MetricSegment[];
  entries: MetricSegment[];
  activity: MetricHour[];
}
export { promotionToday as analyticsToday } from '@molodost/shared';

import {
  BlockPayloadByType,
  BrandDto,
  SitesContactDto,
  CreateBlock,
  CtaDto,
  DEFAULT_SITE_SETTINGS,
  formatWorkingHours,
  SitesMapDto,
  ReorderBlocks,
  resolvePalettes,
  UpdatePalettes,
  ServicesSectionDto,
  UpdateBlock,
  VisibilityDto,
} from '@molodost/shared';
import type { BlockBase, PublicSettings as Settings } from '@molodost/shared';
import { HttpError } from './http';
import { defaultDistrict, forAddress, matchesAddress } from '../src/components/map/location';

export function defaultSettings(): Settings {
  const d = DEFAULT_SITE_SETTINGS;
  return {
    brand: { name: d.brandName, tagline: d.brandTagline },
    contact: {
      address: d.address,
      phones: [...d.phones],
      servicesPhone: '',
      email: d.email,
      workingHours: structuredClone(d.workingHours),
      workingHoursDisplay: formatWorkingHours(d.workingHours),
      socials: {},
    },
    map: {
      provider: d.mapProvider,
      iframeUrl: d.mapIframeUrl || null,
      zoom: d.mapZoom,
      hidden: d.mapHidden,
    },
    cta: {
      label: d.ctaLabel,
      url: d.ctaUrl,
      showInToolbar: d.ctaShowInToolbar,
      showInHero: d.ctaShowInHero,
      showInCtaStripBlock: d.ctaShowInCtaStripBlock,
      showInFooter: d.ctaShowInFooter,
    },
    pages: {
      servicesEnabled: d.servicesPageEnabled,
      homeServicesSectionEnabled: d.homeServicesSectionEnabled,
      servicesInNavEnabled: d.servicesPageEnabled,
    },
    servicesSection: { ...d.servicesSection },
    seo: { title: d.seoTitle, description: d.seoDescription },
    accentColor: d.accentColor,
    palettes: resolvePalettes(d),
    logoUrl: '/images/mark.svg',
    faviconUrl: '/images/mark.svg',
  };
}

// Preserve the flat admin endpoint while the stored settings use the public DTO.
function adminSettings(s: Settings) {
  const { workingHoursDisplay, ...contact } = s.contact;
  return {
    id: 'singleton',
    ...contact,
    brandName: s.brand.name,
    brandTagline: s.brand.tagline,
    logoUrl: s.logoUrl ?? '',
    faviconUrl: s.faviconUrl ?? '',
    accentColor: s.accentColor,
    palettes: s.palettes,
    seoTitle: s.seo.title,
    seoDescription: s.seo.description,
    servicesPageEnabled: s.pages.servicesEnabled,
    homeServicesSectionEnabled: s.pages.homeServicesSectionEnabled,
    servicesInNavEnabled: s.pages.servicesEnabled,
    servicesSectionTitle: s.servicesSection.title,
    servicesSectionSubtitle: s.servicesSection.subtitle,
    servicesSectionDescription: s.servicesSection.description,
    mapProvider: s.map.provider,
    mapIframeUrl: s.map.iframeUrl ?? '',
    mapZoom: s.map.zoom,
    mapDistrict: s.map.district,
    mapHidden: s.map.hidden,
    ctaLabel: s.cta.label,
    ctaUrl: s.cta.url,
    ctaShowInToolbar: s.cta.showInToolbar,
    ctaShowInHero: s.cta.showInHero,
    ctaShowInCtaStripBlock: s.cta.showInCtaStripBlock,
    ctaShowInFooter: s.cta.showInFooter,
  };
}

export function checkUrl(value: string | undefined, kind: 'link' | 'media' | 'external') {
  if (!value) return;
  if (kind === 'media' && /^\/images\/[\w-]+\.(?:webp|svg)$/.test(value)) return;
  if (kind === 'media' && /^\/media\/[\w-]+\.[a-z0-9]+$/i.test(value)) return;
  if (
    kind === 'link' &&
    /^(?:#|\/(?![\\/])|tel:\+?[\d ()-]+$|mailto:[^\s@]+@[^\s@]+$)/i.test(value) &&
    !/[\u0000-\u001f]/.test(value)
  )
    return;
  if (/^https:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      if (!url.username && !url.password) return;
    } catch {
      // Invalid URLs get the same validation response as unsupported protocols.
    }
  }
  throw new HttpError(400, 'invalid_url', 'Проверьте адрес ссылки или изображения');
}

export function settingsRoute(
  settings: Settings,
  url: URL,
  method: string,
  body: unknown,
): unknown {
  const path = url.pathname;
  settings.palettes = resolvePalettes(settings);
  // Do not expose a stale address, pin or room number from a pre-migration row.
  if (method === 'GET' && settings.map.district)
    settings.map.district = forAddress(settings.contact.address, settings.map.district);
  if (method === 'GET' && path === '/api/settings') {
    // Older clients read this field. Ignore any independent value left in D1.
    settings.pages.servicesInNavEnabled = settings.pages.servicesEnabled;
    return settings;
  }
  if (method === 'GET' && path === '/api/admin/site') return adminSettings(settings);
  if (method !== 'PUT') throw new HttpError(405, 'method_not_allowed', 'Метод не поддерживается');

  switch (path) {
    case '/api/admin/site/contact': {
      const parsed = SitesContactDto.safeParse(body);
      if (!parsed.success) {
        if (parsed.error.issues[0]?.path[0] === 'socials') {
          throw new HttpError(400, 'invalid_url', 'Проверьте соцсеть и адрес профиля.');
        }
        throw parsed.error;
      }
      const { mapOrigin, ...patch } = parsed.data;
      const contact = { ...settings.contact, ...patch };
      contact.socials = Object.fromEntries(
        Object.entries(contact.socials).filter(([, href]) => href),
      );
      if (!contact.phones.includes(contact.servicesPhone)) contact.servicesPhone = '';
      if (
        contact.workingHours.mode === 'weekly' &&
        contact.workingHours.weekly.some((d, i) => d.day !== i)
      ) {
        throw new HttpError(
          400,
          'invalid_days',
          'Укажите дни недели с понедельника по воскресенье',
        );
      }
      contact.workingHoursDisplay = formatWorkingHours(contact.workingHours);
      if (contact.address !== settings.contact.address && settings.map.district) {
        settings.map.district = defaultDistrict(
          contact.address,
          settings.map.district,
          settings.map.provider === 'salon' ? mapOrigin : undefined,
        );
      }
      settings.contact = contact;
      return { ok: true, contact };
    }
    case '/api/admin/site/map': {
      const patch = SitesMapDto.parse(body);
      checkUrl(patch.iframeUrl, 'external');
      const map = { ...settings.map, ...patch };
      if (patch.provider !== undefined) map.hidden = patch.hidden ?? patch.provider === 'hidden';
      map.iframeUrl ||= null;
      if (map.provider === 'custom' && !map.iframeUrl) {
        throw new HttpError(400, 'invalid_map', 'Укажите ссылку на карту');
      }
      if (map.provider === 'salon') {
        if (!matchesAddress(map.district, settings.contact.address))
          throw new HttpError(
            409,
            'map_location',
            'Проверьте адрес в контактах и укажите точку для него на карте.',
          );
        if (map.district.marker === 'image' && !map.district.imageUrl)
          throw new HttpError(400, 'invalid_map', 'Загрузите изображение метки.');
      }
      settings.map = map;
      return { ok: true, map };
    }
    case '/api/admin/site/visibility': {
      const { servicesPageEnabled, ...patch } = VisibilityDto.parse(body);
      Object.assign(settings.pages, patch);
      if (servicesPageEnabled !== undefined) {
        settings.pages.servicesEnabled = servicesPageEnabled;
        settings.pages.servicesInNavEnabled = servicesPageEnabled;
      }
      return { ok: true };
    }
    case '/api/admin/site/services-section': {
      Object.assign(settings.servicesSection, ServicesSectionDto.parse(body));
      return { ok: true, servicesSection: settings.servicesSection };
    }
    case '/api/admin/site/palettes': {
      const { palettes } = UpdatePalettes.parse(body);
      settings.palettes = palettes;
      settings.accentColor = palettes.light.accent;
      return { ok: true, palettes };
    }
    case '/api/admin/site/brand': {
      const p = BrandDto.parse(body);
      checkUrl(p.logoUrl, 'media');
      checkUrl(p.faviconUrl, 'media');
      settings.brand.name = p.brandName ?? settings.brand.name;
      settings.brand.tagline = p.brandTagline ?? settings.brand.tagline;
      settings.seo.title = p.seoTitle ?? settings.seo.title;
      settings.seo.description = p.seoDescription ?? settings.seo.description;
      if (p.accentColor !== undefined) {
        settings.accentColor = p.accentColor;
        settings.palettes.light.accent = resolvePalettes(p).light.accent;
      }
      if (p.logoUrl !== undefined) settings.logoUrl = p.logoUrl || null;
      if (p.faviconUrl !== undefined) settings.faviconUrl = p.faviconUrl || null;
      return { ok: true };
    }
    case '/api/admin/site/cta': {
      const p = CtaDto.parse(body);
      checkUrl(p.ctaUrl, 'link');
      const current = settings.cta;
      const c = {
        label: p.ctaLabel ?? current.label,
        url: p.ctaUrl ?? current.url,
        showInToolbar: p.ctaShowInToolbar ?? current.showInToolbar,
        showInHero: p.ctaShowInHero ?? current.showInHero,
        showInCtaStripBlock: p.ctaShowInCtaStripBlock ?? current.showInCtaStripBlock,
        showInFooter: p.ctaShowInFooter ?? current.showInFooter,
      };
      if (
        (c.showInToolbar || c.showInHero || c.showInCtaStripBlock || c.showInFooter) &&
        (!c.label || !c.url || c.url.startsWith('#'))
      ) {
        throw new HttpError(
          400,
          'invalid_cta',
          'Укажите текст и ссылку для записи или отключите все кнопки',
        );
      }
      settings.cta = c;
      return { ok: true };
    }
    default:
      throw new HttpError(404, 'not_found', 'Раздел не найден');
  }
}

function makeBlock(id: string, data: CreateBlock): BlockBase {
  const { type, payload, enabled, order } = data;
  const meta = { id, enabled, order };
  switch (type) {
    case 'hero': {
      const hero = BlockPayloadByType.hero.parse(payload);
      checkUrl(hero.secondaryCtaHref, 'link');
      checkUrl(hero.imageUrl, 'media');
      for (const slide of hero.slides ?? []) checkUrl(slide, 'media');
      return { ...meta, type, payload: hero };
    }
    case 'gallery': {
      const gallery = BlockPayloadByType.gallery.parse(payload);
      if (
        new Set(gallery.selection).size !== gallery.selection.length ||
        (gallery.source === 'manual' && !gallery.selection.length)
      ) {
        throw new HttpError(400, 'invalid_selection', 'Выберите работы без повторов.');
      }
      return { ...meta, type, payload: gallery };
    }
    case 'promotions':
      return { ...meta, type, payload: BlockPayloadByType.promotions.parse(payload) };
    case 'products':
      return { ...meta, type, payload: BlockPayloadByType.products.parse(payload) };
    case 'faq':
      return { ...meta, type, payload: BlockPayloadByType.faq.parse(payload) };
    case 'catalogue':
      return { ...meta, type, enabled: true, payload: BlockPayloadByType.catalogue.parse(payload) };
    case 'stats':
      return { ...meta, type, payload: BlockPayloadByType.stats.parse(payload) };
    case 'advantages':
      return { ...meta, type, payload: BlockPayloadByType.advantages.parse(payload) };
    case 'cta-strip':
      return { ...meta, type, payload: BlockPayloadByType['cta-strip'].parse(payload) };
  }
}

// Stable IDs allow editing an initial block before the first write to D1.
export function defaultBlocks(): BlockBase[] {
  const initial: Pick<CreateBlock, 'type' | 'payload'>[] = [
    {
      type: 'hero',
      payload: {
        eyebrow: 'Салон красоты в Липецке',
        lead: 'Стрижки, окрашивание, маникюр и уход за бровями и ресницами в центре Липецка.',
        secondaryCtaLabel: 'Услуги и цены',
        secondaryCtaHref: '/services',
        imageUrl: '/images/cover.webp',
        slides: ['/images/manicure.webp', '/images/copper.webp'],
        showOverlay: false,
        showScrollCue: false,
        textAlignHorizontal: 'left',
      },
    },
    {
      type: 'stats',
      payload: {
        items: [
          { value: '12+', label: 'лет на рынке' },
          { value: '15 000+', label: 'довольных клиентов' },
          { value: '8', label: 'мастеров' },
          { value: '4.9', label: 'средний рейтинг' },
        ],
      },
    },
    {
      type: 'advantages',
      payload: {
        title: 'Время для себя',
        items: [
          {
            icon: 'scissors',
            title: 'Твой стиль',
            description:
              'Освежить чёлку, сменить длину или попробовать медный оттенок? Покажи мастеру фото, которое тебя вдохновило.',
          },
          {
            icon: 'sparkles',
            title: 'Тонкие детали',
            description:
              'Подбери форму бровей, завиток ресниц и оттенок маникюра под своё настроение.',
          },
          {
            icon: 'clock',
            title: 'Твой ритм',
            description:
              'Сверь цены и длительность в прайсе. Выбери мастера и свободное время онлайн.',
          },
        ],
      },
    },
    {
      type: 'cta-strip',
      payload: {
        title: 'Встретимся в салоне?',
        lead: 'Выбери услугу, мастера и удобное время.',
      },
    },
  ];
  return initial.map((item, order) =>
    makeBlock('default-' + item.type, { ...item, enabled: item.type !== 'stats', order }),
  );
}

// Existing pages had a catalogue inserted after the first visible cover at render time.
// Store its position on the first edit. Its presence also distinguishes upgraded lists
// from legacy pages, so intentionally removed galleries never reappear.
export function ensureModuleSlots(blocks: BlockBase[]) {
  if (blocks.some((b) => b.type === 'catalogue')) return;
  blocks.sort((a, b) => a.order - b.order);
  const index = blocks.findIndex((b) => b.enabled && b.type === 'hero') + 1;
  blocks.splice(
    index,
    0,
    makeBlock('catalogue', { type: 'catalogue', order: index, enabled: true, payload: {} }),
  );
  if (!blocks.some((b) => b.type === 'gallery')) {
    blocks.splice(
      index + 1,
      0,
      makeBlock('default-gallery', {
        type: 'gallery',
        order: index + 1,
        enabled: true,
        payload: {},
      }),
    );
  }
  blocks.forEach((b, i) => {
    b.order = i;
  });
}

const adminBlocks = '/api/admin/blocks';

export function blocksRoute(blocks: BlockBase[], url: URL, method: string, body: unknown): unknown {
  const path = url.pathname;
  if (method === 'GET' && (path === '/api/blocks' || path === adminBlocks)) {
    const sorted = [...blocks].sort((a, b) => a.order - b.order);
    if (path === adminBlocks) return { blocks: sorted };
    return { blocks: sorted.filter((b) => b.enabled).map(({ enabled, ...block }) => block) };
  }
  if (method === 'POST' && path === adminBlocks) {
    const block = makeBlock(crypto.randomUUID(), CreateBlock.parse(body));
    if (block.type === 'catalogue') throw new HttpError(400, 'duplicate', 'Витрина уже добавлена.');
    blocks.push(block);
    return { block };
  }
  if (method === 'POST' && path === adminBlocks + '/reset-defaults') {
    const upgraded = blocks.some((b) => b.type === 'catalogue');
    blocks.splice(0, blocks.length, ...defaultBlocks());
    if (upgraded) ensureModuleSlots(blocks);
    return { ok: true, blocks };
  }
  if (method === 'POST' && path === adminBlocks + '/reorder') {
    const { orderedIds } = ReorderBlocks.parse(body);
    const order = new Map(orderedIds.map((id, index) => [id, index]));
    if (
      orderedIds.length !== blocks.length ||
      order.size !== blocks.length ||
      blocks.some((b) => !order.has(b.id))
    ) {
      throw new HttpError(400, 'invalid_order', 'Укажите каждый блок ровно один раз');
    }
    for (const block of blocks) block.order = order.get(block.id)!;
    return { ok: true };
  }

  const id = path.match(/^\/api\/admin\/blocks\/([^/]+)$/)?.[1];
  const index = blocks.findIndex((b) => b.id === id);
  const current = blocks[index];
  if (!current) throw new HttpError(404, 'not_found', 'Блок не найден');
  if (method === 'DELETE') {
    if (current.type === 'catalogue')
      throw new HttpError(
        400,
        'catalogue',
        'Скройте блок услуг переключателем на главной странице.',
      );
    blocks.splice(index, 1);
    return { ok: true };
  }
  if (method !== 'PATCH') throw new HttpError(405, 'method_not_allowed', 'Метод не поддерживается');

  const patch = UpdateBlock.parse(body);
  const type = patch.type ?? current.type;
  if (type !== current.type && (type === 'catalogue' || current.type === 'catalogue')) {
    throw new HttpError(400, 'catalogue', 'Нельзя заменить витрину услуг.');
  }
  const payload = patch.payload;
  // Deleting the last selected work can leave a hidden, empty manual collection.
  // Toggling visibility or moving it must not require choosing a replacement.
  if (current.type === 'gallery' && type === current.type && payload === undefined) {
    current.enabled = patch.enabled ?? current.enabled;
    current.order = patch.order ?? current.order;
    return { block: current };
  }
  if (
    payload !== undefined &&
    (!payload || typeof payload !== 'object' || Array.isArray(payload))
  ) {
    throw new HttpError(400, 'invalid_payload', 'Неверный формат блока');
  }
  // Merge before applying schema defaults so a partial edit never clears the image.
  const block = makeBlock(current.id, {
    type,
    enabled: patch.enabled ?? current.enabled,
    order: patch.order ?? current.order,
    payload: type === current.type ? { ...current.payload, ...payload } : payload,
  });
  blocks[index] = block;
  return { block };
}

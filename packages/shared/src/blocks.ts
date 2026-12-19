import { z } from 'zod';
import { DEFAULT_BRAND_NAME } from './constants.js';
import { GalleryBlock } from './gallery.js';
import { PromotionBlock } from './promotions.js';
import { ProductBlock } from './products.js';

/**
 * Landing-page block type discriminator.
 */
export const BlockType = z.enum([
  'hero',
  'stats',
  'advantages',
  'cta-strip',
  'catalogue',
  'gallery',
  'promotions',
  'products',
  'faq',
]);
export type BlockType = z.infer<typeof BlockType>;

// ─────────────────────────────────────────────────────────────
// Payload shapes (validated per type at the API boundary;
// reused on the web side for typed forms / default seeding).
// ─────────────────────────────────────────────────────────────

const ItemIconTitleDesc = z.object({
  icon: z.string().max(20).default(''),
  title: z.string().max(120),
  description: z.string().max(400),
});

const ItemValueLabel = z.object({
  value: z.string().max(20),
  label: z.string().max(120),
});

// Existing saved blocks have no flag. Only explicit false suppresses motion.
const motion = z.boolean().optional();
export const MAX_HERO_PHOTOS = 5;

/**
 * Hero / banner block.
 *
 * New covers use a single title. Keep the two legacy parts readable
 * until the owner saves each existing cover in the new editor.
 *
 * The primary CTA (label + URL) is NOT carried here — it reads from
 * the centralised SiteSettings.cta (single source of truth). The hero
 * block only owns the secondary "Как нас найти" link, which is
 * page-specific and not part of the global CTA config.
 */
export const HeroBlock = z.object({
  motion,
  eyebrow: z.string().max(80).default(''),
  titleBefore: z.string().max(120).default(''),
  titleAccent: z.string().max(120).default(''),
  title: z.string().max(300).default(DEFAULT_BRAND_NAME),
  lead: z.string().max(500).default(''),
  /** Secondary CTA — points to /contacts by default. Not part of the
   *  global booking CTA, which lives in SiteSettings.cta. */
  secondaryCtaLabel: z.string().max(40).default(''),
  secondaryCtaHref: z.string().max(500).default(''),
  imageUrl: z.string().max(1000).default(''),
  /** Additional photos in display order, after imageUrl. */
  slides: z
    .array(z.string().trim().min(1).max(1000))
    .max(MAX_HERO_PHOTOS - 1)
    .optional(),
  /** Vertical anchor for the foreground block. */
  textAlign: z.enum(['top', 'center', 'bottom']).default('center'),
  /** Horizontal anchor for the foreground block. */
  textAlignHorizontal: z.enum(['left', 'center', 'right']).default('center'),
  /** Show the sticky-bottom "↓" scroll cue. */
  showScrollCue: z.boolean().default(true),
  /** Show the colour-tinted gradient overlay over the hero photo. */
  showOverlay: z.boolean().default(true),
});
export type HeroBlock = z.infer<typeof HeroBlock>;

export function heroTitle(cover: HeroBlock, brandName: string): string {
  const legacy = [cover.titleBefore?.trim(), cover.titleAccent?.trim()].filter(Boolean).join(' ');
  // Only correct the old lowercase brand. Keep the spelling of future edits.
  if (legacy === DEFAULT_BRAND_NAME.toLowerCase()) return DEFAULT_BRAND_NAME;
  return legacy || cover.title?.trim() || brandName || DEFAULT_BRAND_NAME;
}

export const StatsBlock = z.object({
  motion,
  items: z.array(ItemValueLabel).min(1).max(8),
});
export type StatsBlock = z.infer<typeof StatsBlock>;

/**
 * Block of advantages (the "Why us" row under the hero).
 *
 * `title`, `subtitle` and `description` mirror the same trio the
 * services / stats sections use, so the operator can give the
 * section a heading, an optional secondary line, and a longer
 * paragraph explaining what the advantages are about. The `items`
 * array is the same as before — short icon + headline + body for
 * each card.
 */
export const AdvantagesBlock = z.object({
  motion,
  title: z.string().max(200).default(''),
  subtitle: z.string().max(200).default(''),
  description: z.string().max(800).default(''),
  items: z.array(ItemIconTitleDesc).min(1).max(8),
});
export type AdvantagesBlock = z.infer<typeof AdvantagesBlock>;

/**
 * CTA strip block.
 *
 * Owns the *strip copy* (eyebrow / title / lead). The actual button
 * label + URL are read from SiteSettings.cta at render time so the
 * booking destination stays a single source of truth.
 */
export const CtaStripBlock = z.object({
  motion,
  eyebrow: z.string().max(80).default(''),
  title: z.string().max(200),
  lead: z.string().max(400).default(''),
});
export type CtaStripBlock = z.infer<typeof CtaStripBlock>;

/**
 * Per-type payload map. Use `BlockPayloadUnion` to validate a payload whose
 * shape depends on `BlockType`.
 */
export const BlockPayloadByType = {
  hero: HeroBlock,
  stats: StatsBlock,
  advantages: AdvantagesBlock,
  'cta-strip': CtaStripBlock,
  catalogue: z.object({ motion }),
  gallery: GalleryBlock,
  promotions: PromotionBlock,
  products: ProductBlock,
  faq: z.object({
    motion,
    title: z.string().trim().min(1).max(120).default('Перед визитом'),
    items: z
      .array(
        z.object({
          question: z.string().trim().min(1).max(200),
          answer: z.string().trim().min(1).max(1000),
        }),
      )
      .min(1)
      .max(12),
  }),
} as const;

export type BlockPayloadByType = {
  [K in BlockType]: z.infer<(typeof BlockPayloadByType)[K]>;
};

// ─────────────────────────────────────────────────────────────
// Block envelope (admin CRUD: type + enabled + order + payload).
// ─────────────────────────────────────────────────────────────

export const BlockMeta = z.object({
  type: BlockType,
  enabled: z.boolean().default(true),
  order: z.number().int().min(0).default(0),
});

/** Payload is validated per `type` at the route layer (see `validatePayload`). */
export const CreateBlock = BlockMeta.extend({
  payload: z.unknown(),
});
export type CreateBlock = z.infer<typeof CreateBlock>;

export const UpdateBlock = BlockMeta.partial().extend({
  payload: z.unknown().optional(),
});
export type UpdateBlock = z.infer<typeof UpdateBlock>;

export const ReorderBlocks = z.object({
  orderedIds: z.array(z.string()).min(1),
});
export type ReorderBlocks = z.infer<typeof ReorderBlocks>;

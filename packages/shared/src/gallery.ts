import { z } from 'zod';

export const MAX_GALLERY_ITEMS = 400;
export const PHOTO_MB = 12;
export const VIDEO_MB = 50;
export const MAX_SELECTION = 24;
export const galleryFormats = {
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/png': 'png',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
} as const;
export type GalleryMime = keyof typeof galleryFormats;

export const GalleryOptions = z.object({
  title: z.string().trim().min(1).max(48).default('Наши работы'),
  description: z.string().trim().max(500).default(''),
  enabled: z.boolean().default(false),
  inNav: z.boolean().default(true),
  showTitles: z.boolean().default(true),
  showDescriptions: z.boolean().default(true),
});
export type GalleryOptions = z.infer<typeof GalleryOptions>;

export const WorkDetails = z.object({
  title: z.string().trim().max(120).default(''),
  description: z.string().trim().max(600).default(''),
  alt: z.string().trim().max(200).default(''),
  showTitle: z.boolean().default(true),
  showDescription: z.boolean().default(true),
  categoryId: z.string().max(120).default(''),
  archived: z.boolean().default(false),
});
export type WorkDetails = z.infer<typeof WorkDetails>;
export interface Work extends WorkDetails {
  id: string;
  /** Server-only state until storage and the gallery index have both been cleared. */
  deletionPending?: boolean;
  mime: GalleryMime;
  size: number;
  thumbnail: boolean;
  createdAt: string;
  publishedAt: string | null;
}
export interface Gallery {
  options: GalleryOptions;
  items: Work[];
}
export const GalleryBlock = z.object({
  motion: z.boolean().optional(),
  title: z.string().trim().max(120).default(''),
  description: z.string().trim().max(500).default(''),
  layout: z.enum(['mosaic', 'grid', 'carousel']).default('mosaic'),
  source: z.enum(['latest', 'manual']).default('latest'),
  count: z.number().int().min(1).max(MAX_SELECTION).default(5),
  selection: z.array(z.string().uuid()).max(MAX_SELECTION).default([]),
  kind: z.enum(['all', 'photo', 'video']).default('all'),
  showTitles: z.boolean().default(true),
  showDescriptions: z.boolean().default(false),
  showLink: z.boolean().default(true),
});
export type GalleryBlock = z.infer<typeof GalleryBlock>;

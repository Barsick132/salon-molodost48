import { z } from 'zod';

export const listingOptions = (title: string) =>
  z
    .object({
      enabled: z.boolean().default(false),
      title: z.string().trim().min(1, 'Укажите название раздела').max(48).default(title),
      description: z.string().trim().max(500).default(''),
    })
    .strict();

// A collection has an independent display order. Archiving an item must not
// delete its saved position, so the public API filters unavailable IDs on read.
export const listingBlock = (limit: number, duplicateMessage: string) =>
  z
    .object({
      motion: z.boolean().optional(),
      title: z.string().trim().max(120).default(''),
      description: z.string().trim().max(500).default(''),
      selection: z
        .array(z.string().uuid())
        .max(limit)
        .refine((ids) => ids.length === new Set(ids).size, duplicateMessage)
        .default([]),
      showLink: z.boolean().default(true),
    })
    .strict();

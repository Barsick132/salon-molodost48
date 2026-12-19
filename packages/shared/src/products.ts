import { z } from 'zod';
import { listingBlock, listingOptions } from './listings.js';
import { PhotoFocus } from './photos.js';

export const MAX_PRODUCTS = 100;
export const MAX_HOME_PRODUCTS = 12;
export const PRODUCT_IMAGE_PREFIX = '/api/products/images/';
export const ProductOrder = z
  .object({ ids: z.array(z.string().uuid()).max(MAX_PRODUCTS) })
  .strict();

export const ProductOptions = listingOptions('Товары');
export type ProductOptions = z.infer<typeof ProductOptions>;

export const ProductImageUrl = z
  .string()
  .regex(
    /^\/api\/products\/images\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.(jpg|png|webp)$/,
    'Загрузите фотографию товара',
  );

const optionalText = (max: number) => z.string().trim().max(max).default('');
export const ProductDetails = z
  .object({
    title: z.string().trim().min(1, 'Укажите название товара').max(100),
    description: z.string().trim().min(1, 'Добавьте описание товара').max(3000),
    price: z.number().int().min(1).max(9_999_999),
    brand: optionalText(80),
    category: optionalText(60),
    volume: optionalText(40),
    badge: optionalText(40),
    usage: optionalText(1600),
    // Initial categories use a slug as ID. Newly created categories have a UUID.
    serviceCategoryId: z
      .string()
      .trim()
      .max(128)
      .regex(/^[a-z0-9-]*$/)
      .default(''),
    imageUrl: ProductImageUrl.or(z.literal('')).default(''),
    photoFocus: PhotoFocus,
    alt: optionalText(200),
    archived: z.boolean().default(false),
    demo: z.boolean().default(false),
  })
  .strict();
export type ProductDetails = z.infer<typeof ProductDetails>;
export interface Product extends ProductDetails {
  id: string;
}
export interface Products {
  options: ProductOptions;
  items: Product[];
}

export const ProductBlock = listingBlock(MAX_HOME_PRODUCTS, 'Выберите товары без повторов');
export type ProductBlock = z.infer<typeof ProductBlock>;

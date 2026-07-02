import { z } from 'zod';

/**
 * Admin user (one role only for v1: admin; expand to admin/editor later).
 */
export const AdminUser = z.object({
  id: z.string(),
  email: z.string().email(),
  displayName: z.string().max(80),
  role: z.enum(['admin', 'editor']).default('admin'),
  isActive: z.boolean(),
  createdAt: z.string(),
  lastLoginAt: z.string().nullable(),
});

export const AdminLoginRequest = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(200),
});

export const AdminLoginResponse = z.object({
  user: AdminUser,
  expiresAt: z.string(),
});

export type AdminUser = z.infer<typeof AdminUser>;
export type AdminLoginRequest = z.infer<typeof AdminLoginRequest>;
export type AdminLoginResponse = z.infer<typeof AdminLoginResponse>;
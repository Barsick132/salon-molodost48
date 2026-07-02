/**
 * Service catalogue types — the minimal shape we need on the public
 * home page for the "services preview" block.
 *
 * Mirrors parts of `Service` and `ServiceCategory` from the public
 * `/api/services` endpoint. We don't import the full Prisma types
 * here because the home page only needs a subset, and over-exposing
 * fields invites accidental admin-only data into the public bundle.
 */

export interface ServiceSummary {
  id: string;
  name: string;
  priceFrom: number | null;
  priceTo: number | null;
  durationMinutes: number | null;
  isPopular: boolean;
}

export interface ServiceCategorySummary {
  id: string;
  name: string;
  slug: string;
  icon: string;
  services: ServiceSummary[];
}
-- Add `servicesPhone` column to SiteSettings: one of the phones is shown
-- as the booking phone in the public services module CTA. Empty means
-- "use the first non-empty phone".
ALTER TABLE "SiteSettings"
  ADD COLUMN "servicesPhone" TEXT NOT NULL DEFAULT '';
-- Drop ctaShowInBanner — the field was plumbed through schema → admin form →
-- public projection but no frontend surface (Hero banner, toolbar, footer)
-- ever consulted it. The Hero CTA just uses site.settings.cta.url.
--
-- Removing the column simplifies the SiteSettings row and the admin
-- CTA editor; the toolbar already has its own ctaShowInToolbar toggle
-- and the footer has ctaShowInCtaStrip, so "banner" was an orphan.
ALTER TABLE "SiteSettings"
  DROP COLUMN IF EXISTS "ctaShowInBanner";
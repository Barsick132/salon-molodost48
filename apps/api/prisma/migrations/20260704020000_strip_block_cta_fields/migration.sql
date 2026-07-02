-- Strip the dead CTA fields from hero + cta-strip block payloads.
--
-- These fields used to be the per-block copy of the booking CTA, but
-- SiteSettings.cta is now the single source of truth. The frontend
-- ignores them; the admin form no longer exposes them; the Zod schema
-- strips them on PATCH. Removing them here cleans up the rows so
-- nothing in /api/blocks looks like it has a duplicate CTA anymore.
--
-- The JSONB '-' operator removes the key from the object. We use a
-- jsonb_set trick to handle the missing-key case gracefully.

UPDATE "Block"
SET payload = (payload
               - 'primaryCtaLabel'
               - 'primaryCtaHref'
               - 'ctaLabel'
               - 'ctaHref')
WHERE type IN ('hero', 'cta-strip');
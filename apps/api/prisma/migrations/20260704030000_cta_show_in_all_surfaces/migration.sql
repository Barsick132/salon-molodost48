-- CTA visibility flags: 4 surfaces instead of 2.
--
-- Before this migration the admin had two toggles:
--   ctaShowInToolbar  — site header (top)
--   ctaShowInCtaStrip — site footer (bottom)
--
-- The label "Блок «Готовы записаться» (если включён)" was misleading:
-- the field actually gated the FOOTER's CTA column, not the cta-strip
-- landing block. The Hero (banner) and the cta-strip landing block
-- ("Готовы записаться") on the home page always showed the CTA,
-- with no admin control.
--
-- After this migration there are 4 surfaces, each with its own
-- toggle, so the admin can switch the booking button on or off in
-- any combination of:
--   1. Toolbar (site header)
--   2. Banner block (hero on the home page)
--   3. CTA strip block ("Готовы записаться" on the home page)
--   4. Footer (site footer)
--
-- Steps:
--   1. Rename ctaShowInCtaStrip → ctaShowInFooter (it gated the
--      footer; the new ctaShowInCtaStripBlock takes over the name
--      for the actual landing block).
--   2. Add ctaShowInHero and ctaShowInCtaStripBlock, both default
--      true so existing rows keep showing the CTA everywhere they
--      already did (and gain the option to turn it off).

ALTER TABLE "SiteSettings" RENAME COLUMN "ctaShowInCtaStrip" TO "ctaShowInFooter";

ALTER TABLE "SiteSettings"
  ADD COLUMN IF NOT EXISTS "ctaShowInHero"          Boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "ctaShowInCtaStripBlock" Boolean NOT NULL DEFAULT true;
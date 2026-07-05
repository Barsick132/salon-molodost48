-- Add `servicesSection` heading copy to SiteSettings. The "Услуги" block
-- on the landing page previously hard-coded its title / subtitle /
-- description; the operator wanted to edit all three from the admin
-- "Услуги и цены" page.
--
-- Three optional text columns (empty string = use the hard-coded
-- default in the renderer, so existing rows still render). The
-- admin form will write real values on first save.
ALTER TABLE "SiteSettings"
  ADD COLUMN "servicesSectionSubtitle"   TEXT NOT NULL DEFAULT '',
  ADD COLUMN "servicesSectionTitle"      TEXT NOT NULL DEFAULT '',
  ADD COLUMN "servicesSectionDescription" TEXT NOT NULL DEFAULT '';
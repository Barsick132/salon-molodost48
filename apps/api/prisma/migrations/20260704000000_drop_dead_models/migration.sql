-- Drop dead Prisma tables that were left over from the v1 spec
-- (masters, gallery, reviews, promotions, rooms, vacancies, FAQ,
-- static pages, media library, navigation). None are reachable
-- from the public site or admin UI in v1; the corresponding
-- Zod schemas were removed from packages/shared/src/admin.ts in
-- Phase 2 task 2.2 and the admin routes/pages were dropped in
-- the cleanup phase earlier.
--
-- Media uploads are still supported (POST /api/admin/media), but
-- the file is written directly to the disk via fs.writeFile — the
-- Prisma Media table was unused. The seed/web/api paths all rely
-- only on the URL string stored inside SiteSettings, so dropping
-- the table is safe.
--
-- NavItem is also unused (navigation is hard-coded in the public
-- SiteHeader). Removed for symmetry with the cleanup.

DROP TABLE IF EXISTS "Master" CASCADE;
DROP TABLE IF EXISTS "Promotion" CASCADE;
DROP TABLE IF EXISTS "GalleryCategory" CASCADE;
DROP TABLE IF EXISTS "GalleryItem" CASCADE;
DROP TABLE IF EXISTS "Room" CASCADE;
DROP TABLE IF EXISTS "Review" CASCADE;
DROP TABLE IF EXISTS "Faq" CASCADE;
DROP TABLE IF EXISTS "Vacancy" CASCADE;
DROP TABLE IF EXISTS "StaticPage" CASCADE;
DROP TABLE IF EXISTS "Media" CASCADE;
DROP TABLE IF EXISTS "NavItem" CASCADE;
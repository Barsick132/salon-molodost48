-- Replace the free-form `workingHoursText` column with a structured
-- `workingHours` JSONB column. The new shape is described by
-- WorkingHours in @molodost/shared (discriminated union: 'daily' with
-- a single {start,end} pair, or 'weekly' with 7 per-day entries).
--
-- For an existing "пн-пт 10:00–20:00, сб-вс выходной"-style string we
-- can't reliably parse it back, so we seed everyone with the
-- historical "10:00-20:00 daily" default. The admin form will let
-- the operator pick weekly hours after deploy.

ALTER TABLE "SiteSettings"
  ADD COLUMN "workingHours" JSONB NOT NULL DEFAULT
    '{"mode":"daily","daily":{"start":"10:00","end":"20:00"}}'::jsonb;

-- `workingHoursText` is kept (no destructive drop) so the API can
-- still serve a fallback string during a hot-deploy window where
-- old code might read it. The follow-up cleanup migration will drop
-- it once we're confident no code references it.

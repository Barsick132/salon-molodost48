-- Existing events only have a display label. Keep that history separate from
-- verified catalogue IDs rather than guessing which item a label referred to.
ALTER TABLE analytics_events ADD COLUMN target_id TEXT NOT NULL DEFAULT '';

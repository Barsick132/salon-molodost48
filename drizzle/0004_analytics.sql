-- One deduplicated, consented interaction. The published site sends no
-- account, address, URL, referrer string or free-form visitor input.
CREATE TABLE analytics_events (
  id TEXT PRIMARY KEY NOT NULL,
  recorded_at INTEGER NOT NULL,
  day TEXT NOT NULL,
  hour INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23),
  visitor TEXT NOT NULL,
  session TEXT NOT NULL,
  page TEXT NOT NULL,
  action TEXT NOT NULL,
  area TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL,
  device TEXT NOT NULL
);

CREATE INDEX analytics_day ON analytics_events (day);
CREATE INDEX analytics_visit ON analytics_events (session, recorded_at);
CREATE INDEX analytics_recent ON analytics_events (visitor, recorded_at);

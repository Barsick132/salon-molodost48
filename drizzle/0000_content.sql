CREATE TABLE content (
  section TEXT PRIMARY KEY CHECK (section IN ('settings', 'blocks', 'services')),
  document TEXT NOT NULL CHECK (json_valid(document)),
  revision INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

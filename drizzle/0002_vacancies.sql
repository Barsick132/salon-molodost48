CREATE TABLE vacancies (
  section TEXT PRIMARY KEY CHECK (section = 'vacancies'),
  document TEXT NOT NULL CHECK (json_valid(document)),
  revision INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

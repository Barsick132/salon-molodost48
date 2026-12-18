-- A pending invitation becomes a member with a single conditional UPDATE.
-- The configured owner is outside this table and cannot be changed from Team.
CREATE TABLE team_memberships (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  provider TEXT NOT NULL CHECK (provider IN ('google','sites')),
  role TEXT NOT NULL CHECK (role IN ('admin','editor','analyst')),
  invited_role TEXT CHECK (invited_role IN ('admin','editor','analyst')),
  hours INTEGER NOT NULL CHECK (hours IN (24,48,168)),
  invited_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  token_hash TEXT UNIQUE,
  revoked_at TEXT,
  accepted_at TEXT,
  subject TEXT UNIQUE,
  display_name TEXT,
  last_login TEXT,
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0,1)),
  auth_epoch INTEGER NOT NULL DEFAULT 1,
  event_id TEXT NOT NULL UNIQUE,
  CHECK (
    (subject IS NULL AND accepted_at IS NULL AND active = 0 AND
      ((token_hash IS NULL) = (revoked_at IS NOT NULL))) OR
    (subject IS NOT NULL AND accepted_at IS NOT NULL AND token_hash IS NULL AND revoked_at IS NULL)
  )
);

CREATE UNIQUE INDEX team_current_email ON team_memberships (email) WHERE revoked_at IS NULL;

CREATE TABLE team_audit (
  id TEXT PRIMARY KEY NOT NULL,
  actor TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX team_audit_time ON team_audit (created_at DESC);

-- Signed Google credentials are checked once and never stored. Keep the used
-- nonce until expiry, even if logout clears the corresponding session hash.
CREATE TABLE team_google_logins (
  nonce_hash TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL,
  client_id TEXT NOT NULL,
  session_hash TEXT UNIQUE,
  member_id TEXT,
  auth_epoch INTEGER
);

CREATE INDEX team_google_expiry ON team_google_logins (expires_at);

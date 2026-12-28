-- Opt-in interaction analytics. No address, location, user agent or visitor identifier.
-- Times inside a session count from its start.
CREATE TABLE insight_sessions (
  sid TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL,
  device TEXT NOT NULL,
  started INTEGER NOT NULL,
  last INTEGER NOT NULL,
  ended INTEGER,
  clock INTEGER NOT NULL,
  page TEXT NOT NULL DEFAULT '/',
  w INTEGER NOT NULL DEFAULT 0,
  h INTEGER NOT NULL DEFAULT 0,
  layout TEXT,
  bytes INTEGER NOT NULL DEFAULT 0,
  raw INTEGER NOT NULL DEFAULT 1,
  summary TEXT
) WITHOUT ROWID;
CREATE INDEX insight_sessions_started ON insight_sessions(started);
-- One row per batch. The key makes a repeated delivery harmless.
CREATE TABLE insight_chunks (
  sid TEXT NOT NULL REFERENCES insight_sessions(sid) ON DELETE CASCADE,
  load TEXT NOT NULL,
  n INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY(sid,load,n)
) WITHOUT ROWID;
CREATE TRIGGER insight_chunk_size AFTER INSERT ON insight_chunks BEGIN
  UPDATE insight_sessions SET bytes=bytes+length(NEW.data) WHERE sid=NEW.sid;
END;
-- Identical layouts are shared between sessions.
CREATE TABLE insight_layouts (
  id TEXT PRIMARY KEY,
  build TEXT NOT NULL,
  data TEXT NOT NULL,
  used INTEGER NOT NULL
) WITHOUT ROWID;
-- Deleted sessions, so a late batch cannot bring one back.
CREATE TABLE insight_deleted (
  sid TEXT PRIMARY KEY,
  at INTEGER NOT NULL
) WITHOUT ROWID;

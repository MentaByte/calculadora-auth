-- Tabla de licencias: misma estructura que la tabla `licenses` de Supabase,
-- adaptada a SQLite/D1. La comparten varias apps (columna "APP").
CREATE TABLE IF NOT EXISTS licenses (
  code              TEXT COLLATE NOCASE DEFAULT (
                      'MF-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2))
                    ),
  is_activated      INTEGER NOT NULL DEFAULT 0,
  last_opened       TEXT,
  device_id         TEXT,
  session_token     TEXT,
  status            TEXT NOT NULL DEFAULT 'active',
  activated_at      TEXT,
  "APP"             TEXT,
  "numero asignado" NUMERIC
);
CREATE INDEX IF NOT EXISTS licenses_code_idx ON licenses (code);
CREATE INDEX IF NOT EXISTS licenses_session_token_idx ON licenses (session_token);

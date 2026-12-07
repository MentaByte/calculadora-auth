-- Tabla de licencias (equivalente a la de Supabase, adaptada a SQLite/D1)
CREATE TABLE IF NOT EXISTS licenses (
  id             TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  -- Código tipo MF-XXXX-XXXX-XXXX generado automáticamente
  code           TEXT UNIQUE NOT NULL COLLATE NOCASE DEFAULT (
                   'MF-' || hex(randomblob(2)) || '-' || hex(randomblob(2)) || '-' || hex(randomblob(2))
                 ),
  device_id      TEXT,
  session_token  TEXT UNIQUE,
  activated_at   TEXT,
  last_validated TEXT,
  revoked        INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

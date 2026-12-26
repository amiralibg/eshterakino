import { createHash, randomUUID } from 'node:crypto'

export const hash = (value) => createHash('sha256').update(value).digest('hex')

// All writes in a transaction are synchronous, including the read before a merge.
export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function addColumns(db, table, columns) {
  const names = new Set(
    db
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .map((row) => row.name),
  )
  for (const column of columns) {
    if (!names.has(column.split(' ')[0])) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column}`)
  }
}

export function migrate(db) {
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;')
  transaction(db, () => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS spaces (
        id TEXT PRIMARY KEY, key TEXT UNIQUE NOT NULL, share_id TEXT UNIQUE,
        telegram_chat_id TEXT, subscriptions TEXT NOT NULL DEFAULT '[]'
      );
      CREATE TABLE IF NOT EXISTS muted_chats (chat_id TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS devices (
        token TEXT PRIMARY KEY, space_id TEXT NOT NULL REFERENCES spaces(id), created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT, google_sub TEXT UNIQUE,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS auth_sessions (
        token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), label TEXT,
        created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS email_otps (
        id TEXT PRIMARY KEY, email TEXT NOT NULL, code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0, used_at INTEGER, created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS oauth_states (
        state TEXT PRIMARY KEY, code_verifier TEXT NOT NULL, return_to TEXT, expires_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS backups (
        id TEXT PRIMARY KEY, space_id TEXT NOT NULL REFERENCES spaces(id), version INTEGER NOT NULL,
        reason TEXT NOT NULL, subscriptions TEXT NOT NULL, payments TEXT NOT NULL,
        sub_count INTEGER NOT NULL, payment_count INTEGER NOT NULL, created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS move_codes (
        code_hash TEXT PRIMARY KEY, space_id TEXT NOT NULL REFERENCES spaces(id), expires_at INTEGER NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS backups_version ON backups(space_id, version DESC);
      CREATE INDEX IF NOT EXISTS devices_space ON devices(space_id);
      CREATE INDEX IF NOT EXISTS auth_user ON auth_sessions(user_id);
      CREATE INDEX IF NOT EXISTS otps_email ON email_otps(email, created_at);
    `)
    addColumns(db, 'spaces', [
      "reminder_times TEXT NOT NULL DEFAULT '09:00'",
      'last_reminder_key TEXT',
      'telegram_link TEXT',
      'telegram_link_expiry INTEGER',
      "payments TEXT NOT NULL DEFAULT '[]'",
      'owner_user_id TEXT',
      'last_backup_at INTEGER',
    ])
    addColumns(db, 'devices', [
      'id TEXT',
      'label TEXT',
      'last_seen_at INTEGER',
      'revoked_at INTEGER',
    ])
    // Remember the device for a repeated attach when the original response was lost.
    addColumns(db, 'auth_sessions', ['device_id TEXT'])
    const backfill = db.prepare('UPDATE devices SET id=? WHERE rowid=?')
    for (const row of db.prepare('SELECT rowid,token FROM devices WHERE id IS NULL').all()) {
      backfill.run(row.token ? hash(row.token).slice(0, 12) : randomUUID(), row.rowid)
    }
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS devices_id ON devices(id);
      CREATE UNIQUE INDEX IF NOT EXISTS spaces_owner ON spaces(owner_user_id);
    `)
  })
}

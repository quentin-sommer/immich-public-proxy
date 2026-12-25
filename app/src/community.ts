import { createHash, randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { language } from './shared/locale'
import express, { Request, Response } from 'express'
import { abortOnClose, isId, isKey, KeyType, decodeCookie, asyncHandler, SharedLink, SharedLinkResult } from '@ipp/core'
import { fetchShareByKey } from './immich'

function reject (res: Response, code: number) { res.sendStatus(code) }

const month = 30 * 86400000
const reactions = ['❤️', '😂', '😍', '😮', '😢', '👍']
const digest = (s: string) => createHash('sha256').update(s).digest('hex')
const segmenter = new Intl.Segmenter()
export function validText (text: unknown, max: number): text is string {
  return typeof text === 'string' && !!text.trim() && text.length <= 4096 &&
    Array.from(segmenter.segment(text.trim())).length <= max
}

export function openStore (file: string) {
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=3000;
    PRAGMA secure_delete=ON;
    BEGIN;
    CREATE TABLE IF NOT EXISTS links(
      id TEXT PRIMARY KEY, album TEXT, lastSeen INTEGER, removed INTEGER,
      visits INTEGER DEFAULT 0, files INTEGER DEFAULT 0, archives INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS link_keys(
      link TEXT PRIMARY KEY REFERENCES links ON DELETE CASCADE,
      digest TEXT UNIQUE NOT NULL, unavailable INTEGER
    );
    CREATE TABLE IF NOT EXISTS missing_links(
      link TEXT PRIMARY KEY REFERENCES links ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS visitors(
      link TEXT REFERENCES links ON DELETE CASCADE, author TEXT, PRIMARY KEY(link,author)
    );
    CREATE TABLE IF NOT EXISTS posts(
      id TEXT PRIMARY KEY, link TEXT REFERENCES links ON DELETE CASCADE, photo TEXT,
      author TEXT, nickname TEXT, created INTEGER, kind TEXT, body TEXT
    );
    CREATE TABLE IF NOT EXISTS deleted_submissions(
      id TEXT PRIMARY KEY, link TEXT REFERENCES links ON DELETE CASCADE
    );
    CREATE TRIGGER IF NOT EXISTS remember_submission AFTER DELETE ON posts
      WHEN OLD.kind='comment' AND length(OLD.id)=64
      BEGIN
        INSERT OR IGNORE INTO deleted_submissions SELECT OLD.id,id FROM links WHERE id=OLD.link;
      END;
    CREATE UNIQUE INDEX IF NOT EXISTS one_reaction ON posts(link,photo,author) WHERE kind='reaction';
    CREATE INDEX IF NOT EXISTS thread ON posts(link,photo,created);
    CREATE TABLE IF NOT EXISTS blocked(author TEXT PRIMARY KEY, created INTEGER);
    CREATE TABLE IF NOT EXISTS events(created INTEGER, ip TEXT, agent TEXT, reason TEXT);
    CREATE INDEX IF NOT EXISTS expiry ON events(created);
    PRAGMA user_version=1;
    COMMIT;
  `)
  return db
}

// Only fresh Immich responses count. An expired key can return the same 401 as a deleted one.
export function observeShare (db: DatabaseSync, key: string, result: SharedLinkResult, days: number, now = Date.now()) {
  const bytes = Buffer.from(key, key.length === 100 ? 'hex' : 'base64url')
  if (bytes.length !== 50) return
  const hash = createHash('sha256').update(bytes).digest('hex')
  if (result.keyRejected) {
    if (days > 0) {
      db.prepare(`DELETE FROM links WHERE removed IS NULL AND id IN
        (SELECT link FROM link_keys WHERE digest=? AND unavailable<=?)`).run(hash, now - days * 86400000)
    }
    db.prepare('UPDATE link_keys SET unavailable=? WHERE digest=? AND unavailable IS NULL').run(now, hash)
  } else if (result.passwordRequired) {
    db.prepare('UPDATE link_keys SET unavailable=NULL WHERE digest=?').run(hash)
  } else if (result.valid && result.link?.id) {
    const { id, album } = result.link
    db.prepare('INSERT OR IGNORE INTO links(id,album) VALUES(?,?)').run(id, album?.id || null)
    db.prepare(`INSERT INTO link_keys(link,digest) VALUES(?,?)
      ON CONFLICT(link) DO UPDATE SET digest=excluded.digest, unavailable=NULL
      WHERE digest<>excluded.digest OR unavailable IS NOT NULL`).run(id, hash)
  }
}

export function purge (db: DatabaseSync, now: number) {
  db.prepare('DELETE FROM events WHERE created<=?').run(now - month)
  db.prepare('DELETE FROM links WHERE removed<=?').run(now - month)
}

function visitor (req: Request, res: Response) {
  const existing = req.headers.cookie?.match(/(?:^|; *)__Host-gallery=([a-f0-9-]{36})(?:;|$)/)?.[1]
  const token = existing || randomUUID()
  if (!existing) {
    res.cookie('__Host-gallery', token, {
      httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 365 * 86400000
    })
  }
  return digest(token)
}

function event (db: DatabaseSync, req: Request, reason: string) {
  db.prepare('INSERT INTO events VALUES(?,?,?,?)').run(Date.now(), req.ip || '', (req.get('user-agent') || '').slice(0, 256), reason)
}

function retentionDays () {
  const days = Number(process.env.UNAVAILABLE_DAYS || 0)
  if (!Number.isSafeInteger(days) || days < 0 || days > 36500) throw new Error('UNAVAILABLE_DAYS must be an integer from 0 to 36500')
  return days
}

export function registerCommunity (app: express.Express, db: DatabaseSync, origin: string) {
  const days = retentionDays()
  const observe = (key: string, result: SharedLinkResult) => {
    try { observeShare(db, key, result, days) } catch { console.error('Share availability update failed') }
  }
  purge(db, Date.now())
  const timer = setInterval(() => {
    try { purge(db, Date.now()) } catch { console.error('Retention cleanup failed') }
  }, 60000)
  timer.unref()
  app.use((req, res, next) => {
    res.locals.observeShare = observe
    res.locals.record = (link: SharedLink, kind: 'visits' | 'files' | 'archives') => {
      if (!link.id || req.method === 'HEAD' || req.headers.range) return
      const author = visitor(req, res)
      res.once('finish', () => {
        if (res.statusCode !== 200 || !link.id) return
        try {
          db.prepare('INSERT OR IGNORE INTO links(id,album) VALUES(?,?)').run(link.id, link.album?.id || null)
          db.prepare('UPDATE links SET ' + kind + '=' + kind + '+1, lastSeen=? WHERE id=? AND removed IS NULL').run(Date.now(), link.id)
          if (kind === 'visits') db.prepare('INSERT OR IGNORE INTO visitors VALUES(?,?)').run(link.id, author)
        } catch { console.error('Gallery metrics unavailable') }
      })
    }
    next()
  })

  app.all('/social/:key/:id', decodeCookie, asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'private, no-store')
    const write = req.method === 'POST'
    if (req.method !== 'GET' && !write) return reject(res, 405)
    if (write && (req.get('origin') !== origin || !req.is('application/json'))) return reject(res, 403)
    const { key, id } = req.params
    if (!isKey(key) || !isId(id)) return reject(res, 404)
    // Bypass the gallery cache, even on reads. Removed photos lose their threads immediately.
    const signal = abortOnClose(res)
    const { bucket } = req.query
    if (bucket !== undefined && (typeof bucket !== 'string' || !/^\d{4}-\d{2}-\d{2}(T[0-9:.+-]+Z?)?$/.test(bucket))) return reject(res, 400)
    let result = await fetchShareByKey(key, req.password, KeyType.key, signal, bucket)
    // A capture-date correction can move a shared photo while the gallery is open.
    if (bucket && !signal.aborted && result.link?.album && !result.link.assets.some(a => a.id === id)) {
      result = await fetchShareByKey(key, req.password, KeyType.key, signal)
    }
    if (signal.aborted) return
    observe(key, result)
    const link = result.link
    if (!result.valid || result.passwordRequired || !link?.id || !link.assets.some(a => a.id === id)) {
      event(db, req, 'denied')
      return reject(res, 404)
    }
    const author = visitor(req, res)
    db.prepare('INSERT OR IGNORE INTO links(id,album) VALUES(?,?)').run(link.id, link.album?.id || null)
    if (db.prepare('SELECT 1 FROM links WHERE id=? AND removed IS NOT NULL').get(link.id)) return reject(res, 404)
    if (write) {
      if (db.prepare('SELECT 1 FROM blocked WHERE author=?').get(author)) {
        event(db, req, 'blocked')
        return reject(res, 403)
      }
      const { kind, text, nickname = '', post, submission } = req.body || {}
      if (nickname !== '' && !validText(nickname, 32)) return reject(res, 400)
      if (kind === 'delete') {
        if (typeof post !== 'string') return reject(res, 400)
        db.prepare('DELETE FROM posts WHERE id=? AND link=? AND photo=? AND author=?').run(post, link.id, id, author)
      } else {
        if (kind === 'reaction' ? !reactions.includes(text) : kind !== 'comment' || !validText(text, 120)) return reject(res, 400)
        if (submission !== undefined && (typeof submission !== 'string' || !isId(submission))) return reject(res, 400)
        const retry = kind === 'comment' && submission
        const postId = retry ? digest(JSON.stringify([link.id, id, author, submission])) : randomUUID()
        db.prepare('INSERT OR ' + (retry ? 'IGNORE' : 'REPLACE') + ' INTO posts SELECT ?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM deleted_submissions WHERE id=?)')
          .run(postId, link.id, id, author, nickname.trim(), Date.now(), kind, text.trim(), postId)
      }
      event(db, req, kind)
    }
    const rows = db.prepare('SELECT id, nickname, created, kind, body, author=? AS mine FROM posts WHERE link=? AND photo=? ORDER BY created').all(author, link.id, id)
    res.json(rows)
  }))
  return () => clearInterval(timer)
}

// Run only on a separate, privately routed port. The operator proxy authenticates readers.
export function administration (db: DatabaseSync, origin: string) {
  const days = retentionDays()
  const admin = express()
  admin.disable('x-powered-by')
  admin.use(express.json({ limit: '4kb' }))
  admin.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    res.set('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'")
    if (req.hostname !== new URL(origin).hostname) return reject(res, 403)
    next()
  })
  admin.get('/', (req, res) => {
    const lang = language(req.get('accept-language'))
    res.send('<!doctype html><html lang="' + lang + '"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Gallery</title><link rel="stylesheet" href="/admin.css"><main></main><script src="/admin.js"></script></html>')
  })
  admin.get('/admin.js', (_req, res) => res.sendFile('admin.js', { root: 'public' }))
  admin.get('/admin.css', (_req, res) => res.sendFile('admin.css', { root: 'public' }))
  admin.get('/data', (_req, res) => {
    res.json({
      albums: db.prepare(`WITH visible AS (
        SELECT * FROM links WHERE album IS NOT NULL AND removed IS NULL AND id NOT IN (SELECT link FROM missing_links UNION SELECT link FROM link_keys WHERE unavailable IS NOT NULL)
      ) SELECT album, SUM(visits) visits, SUM(files) files, SUM(archives) archives, MAX(lastSeen) lastSeen,
        (SELECT COUNT(DISTINCT author) FROM visitors JOIN visible v ON v.id=link WHERE v.album=a.album) browsers
        FROM visible a GROUP BY album HAVING COUNT(*)>1 ORDER BY lastSeen DESC`).all(),
      links: db.prepare(`SELECT links.*, k.unavailable,
        CASE WHEN links.removed IS NOT NULL THEN links.removed + ?
             WHEN ? > 0 THEN k.unavailable + ? END AS cleanupAt,
        EXISTS(SELECT 1 FROM missing_links WHERE link=links.id) AS missing,
        (SELECT count(*) FROM visitors WHERE link=links.id) AS browsers FROM links LEFT JOIN link_keys k ON k.link=links.id ORDER BY lastSeen DESC`).all(month, days, days * 86400000),
      posts: db.prepare('SELECT * FROM posts ORDER BY created DESC').all(),
      blocked: db.prepare('SELECT * FROM blocked').all(),
      events: db.prepare(`SELECT COUNT(*) AS total,
        COUNT(*) FILTER (WHERE reason IN ('denied', 'blocked')) AS rejected
        FROM events WHERE created > ?`).get(Date.now() - month)
    })
  })
  // Fetch technical details only when the operator opens the journal.
  admin.get('/events', (req, res) => {
    const page = Number(req.query.page ?? 0)
    if (!Number.isSafeInteger(page) || page < 0 || page > 1000000) return reject(res, 400)
    const limit = 10
    const rows = db.prepare(`SELECT reason, ip, agent, COUNT(*) AS n,
      MIN(created) AS first, MAX(created) AS last
      FROM events WHERE created > ? AND (? = 0 OR reason IN ('denied', 'blocked'))
      GROUP BY created / 3600000, reason, ip, agent
      ORDER BY last DESC, reason, ip, agent LIMIT ? OFFSET ?`)
      .all(Date.now() - month, req.query.rejected === '1' ? 1 : 0, limit + 1, page * limit)
    res.json({ rows: rows.slice(0, limit), more: rows.length > limit })
  })
  admin.post('/moderate', (req, res) => {
    if (req.get('origin') !== origin || !req.is('application/json')) return reject(res, 403)
    const { action, id } = req.body || {}
    if (typeof id !== 'string') return reject(res, 400)
    switch (action) {
      case 'block': db.prepare('INSERT OR IGNORE INTO blocked VALUES(?,?)').run(id, Date.now()); break
      case 'unblock': db.prepare('DELETE FROM blocked WHERE author=?').run(id); break
      case 'delete': db.prepare('DELETE FROM posts WHERE id=?').run(id); break
      case 'archive':
        if (!db.prepare('UPDATE links SET removed=? WHERE id=? AND removed IS NULL').run(Date.now(), id).changes) return reject(res, 409)
        break
      case 'restore': db.prepare('UPDATE links SET removed=NULL WHERE id=?').run(id); break
      default: return reject(res, 400)
    }
    res.sendStatus(204)
  })
  return admin
}

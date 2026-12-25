import { expect, it, vi } from 'vitest'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { administration, registerCommunity, openStore, observeShare, purge, validText } from '../src/community'
import { fetchShareByKey } from '../src/immich'
import { KeyType } from '@ipp/core'

vi.mock('../src/immich', () => ({ fetchShareByKey: vi.fn() }))

it('counts graphemes and rejects empty comments', () => {
  expect(validText('  ', 120)).toBe(false)
  expect(validText('❤️'.repeat(120), 120)).toBe(true)
  expect(validText('❤️'.repeat(121), 120)).toBe(false)
})

it('expires only confirmed deletions and short-lived logs', () => {
  const db = openStore(':memory:')
  db.exec("INSERT INTO links(id,removed) VALUES('keep',null),('gone',1); INSERT INTO events(created) VALUES(1)")
  purge(db, 30 * 86400000)
  expect(db.prepare('SELECT id FROM links').all()).toHaveLength(2)
  purge(db, 30 * 86400000 + 1)
  expect(db.prepare('SELECT id FROM links').all()).toEqual([{ id: 'keep' }])
  expect(db.prepare('SELECT * FROM events').all()).toEqual([])
  db.close()
})

it('isolates threads, authors and the moderation listener', async () => {
  const db = openStore(':memory:')
  const app = express()
  const photo = 'f96cc129-56de-46f0-8aa4-0a792aa045c3'
  const origin = 'https://example.com'
  app.use(express.json())
  const stop = registerCommunity(app, db, origin)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  const admin = administration(db, 'https://127.0.0.1').listen(0, '127.0.0.1')
  await once(admin, 'listening')
  const privateUrl = 'http://127.0.0.1:' + (admin.address() as AddressInfo).port
  const endpoint = (key: string) => base + '/social/' + key + '/' + photo
  const cookie = '__Host-gallery=' + photo
  const write = (body: object, identity = cookie, from = origin) => fetch(endpoint('first'), {
    method: 'POST', headers: { 'content-type': 'application/json', cookie: identity, origin: from }, body: JSON.stringify(body)
  })
  try {
    vi.mocked(fetchShareByKey).mockImplementation(async key => ({
      valid: true, link: { key, id: key, assets: [{ id: photo }], expiresAt: null, keyType: KeyType.key, type: 'INDIVIDUAL' }
    } as Awaited<ReturnType<typeof fetchShareByKey>>))
    expect((await fetch(base + '/data')).status).toBe(404)
    expect((await fetch(privateUrl + '/data')).status).toBe(200)
    expect((await write({}, cookie, 'https://other.example.com')).status).toBe(403)
    expect((await write({ kind: 'comment', text: 'x'.repeat(121) })).status).toBe(400)
    const comment = { kind: 'comment', text: 'hello', submission: photo }
    const rows = await (await write(comment)).json()
    expect(await (await write(comment)).json()).toEqual(rows)
    expect(rows[0].mine).toBe(1)
    expect(rows[0].author).toBeUndefined()
    expect(await (await fetch(endpoint('second'))).json()).toEqual([])
    const archive = () => fetch(privateUrl + '/moderate', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://127.0.0.1' },
      body: JSON.stringify({ action: 'archive', id: 'first' })
    })
    expect((await archive()).status).toBe(204)
    expect((await fetch(endpoint('first'))).status).toBe(404)
    expect((await archive()).status).toBe(409)
    db.exec('UPDATE links SET removed=NULL')
    db.prepare('INSERT INTO missing_links VALUES(?)').run('first')
    const snapshot = await (await fetch(privateUrl + '/data')).json()
    expect(snapshot.links).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'first', missing: 1, removed: null }),
      expect.objectContaining({ id: 'second', missing: 0, removed: null })
    ]))
    expect(snapshot.posts).toHaveLength(1)
    expect((await archive()).status).toBe(204)
    db.exec('DELETE FROM missing_links; UPDATE links SET removed=NULL')
    const del = { kind: 'delete', post: rows[0].id }
    expect(await (await write(del, '')).json()).toHaveLength(1)
    expect(await (await write(del)).json()).toHaveLength(0)
    expect(await (await write(comment)).json()).toEqual([])
    for (const text of ['❤️', '👍']) expect(await (await write({ kind: 'reaction', text })).json()).toHaveLength(1)
    vi.mocked(fetchShareByKey).mockResolvedValue({ valid: false })
    expect((await fetch(endpoint('first'))).status).toBe(404)
    expect(db.prepare('SELECT * FROM posts').all()).toHaveLength(1)
  } finally {
    admin.close()
    server.close()
    db.close()
    stop()
  }
})

it('summarizes the full retention window and pages only the requested event groups', async () => {
  const db = openStore(':memory:')
  const server = administration(db, 'https://127.0.0.1').listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  try {
    const insert = db.prepare('INSERT INTO events VALUES(?,?,?,?)')
    const now = Math.floor(Date.now() / 3600000) * 3600000 - 10000
    for (let i = 0; i < 300; i++) insert.run(now + i, '192.0.2.1', 'example', 'blocked')
    for (let i = 1; i <= 11; i++) insert.run(now - i * 3600000, '192.0.2.1', 'example', 'reaction')
    insert.run(now, '192.0.2.2', 'example', 'denied')
    insert.run(now - 31 * 86400000, '192.0.2.3', 'expired', 'blocked')
    const data = await (await fetch(base + '/data')).json()
    expect(data.events).toEqual({ total: 312, rejected: 301 })
    const first = await (await fetch(base + '/events')).json()
    expect(first.rows).toHaveLength(10)
    expect(first.more).toBe(true)
    expect(first.rows[0]).toMatchObject({ reason: 'blocked', n: 300, first: now, last: now + 299 })
    const second = await (await fetch(base + '/events?page=1')).json()
    expect(second.rows).toHaveLength(3)
    expect(second.more).toBe(false)
    const filtered = await (await fetch(base + '/events?rejected=1')).json()
    expect(filtered.rows.map((r: { reason: string }) => r.reason)).toEqual(['blocked', 'denied'])
    expect((await fetch(base + '/events?page=-1')).status).toBe(400)
  } finally {
    server.close()
    db.close()
  }
})

it('recognizes a returning key without storing it and requires fresh evidence to purge', () => {
  const db = openStore(':memory:')
  const key = Buffer.alloc(50, 17)
  const text = key.toString('base64url')
  const available = { valid: true, link: { id: 'link1', key: text, assets: [], keyType: KeyType.key, type: 'INDIVIDUAL', expiresAt: null } }
  const rejected = { valid: false, keyRejected: true }
  const day = 86400000
  const observe = (result: import('@ipp/core').SharedLinkResult, days: number, retention = 30) => observeShare(db, text, result, retention, days * day)
  const state = () => db.prepare('SELECT * FROM link_keys').get()
  try {
    observe(rejected, 1)
    expect(state()).toBeUndefined()
    observe(available, 2)
    expect(JSON.stringify(state())).not.toContain(text)
    db.exec("INSERT INTO posts(id,link,body) VALUES('post','link1','keep')")
    observe({ valid: false }, 3)
    expect(state()?.unavailable).toBeNull()
    observeShare(db, key.toString('hex'), rejected, 30, 4 * day)
    expect(state()?.unavailable).toBe(4 * day)
    purge(db, 40 * day)
    observe({ valid: false }, 40)
    expect(state()?.unavailable).toBe(4 * day)
    observe(available, 41)
    expect(state()?.unavailable).toBeNull()
    observe(rejected, 42)
    observe({ valid: true, passwordRequired: true }, 73)
    expect(state()?.unavailable).toBeNull()
    observe(rejected, 74)
    observe(rejected, 105, 0)
    expect(db.prepare('SELECT body FROM posts').get()?.body).toBe('keep')
    observe(rejected, 106, 33)
    expect(state()).toBeDefined()
    observe(rejected, 107, 33)
    expect(state()).toBeUndefined()
    expect(db.prepare('SELECT * FROM posts').get()).toBeUndefined()
  } finally { db.close() }
})

import { expect, it, vi } from 'vitest'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { administration, registerCommunity, openStore, purge, validText } from '../src/community'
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
    const rows = await (await write({ kind: 'comment', text: 'hello' })).json()
    expect(rows[0].mine).toBe(1)
    expect(rows[0].author).toBeUndefined()
    expect(await (await fetch(endpoint('second'))).json()).toEqual([])
    db.prepare('INSERT INTO missing_links VALUES(?)').run('first')
    const snapshot = await (await fetch(privateUrl + '/data')).json()
    expect(snapshot.links).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'first', missing: 1, removed: null }),
      expect.objectContaining({ id: 'second', missing: 0, removed: null })
    ]))
    expect(snapshot.posts).toHaveLength(1)
    db.exec('DELETE FROM missing_links')
    const del = { kind: 'delete', post: rows[0].id }
    expect(await (await write(del, '')).json()).toHaveLength(1)
    expect(await (await write(del)).json()).toHaveLength(0)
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

import { expect, it, vi, afterEach } from 'vitest'
import { Asset, AssetType } from '@ipp/core'
import { resolveDownloadEndpoint, resolveImageEndpoint } from '../src/gallery/sizing'
import { ImageSize } from '../src/types'

afterEach(() => { vi.unstubAllEnvs() })
it('sends a stored GIF in preview-only mode only when the share allows downloads', () => {
  vi.stubEnv('PREVIEW_ONLY', '1')
  const gif = { originalMimeType: 'image/gif', type: AssetType.image } as Asset
  expect(resolveImageEndpoint(ImageSize.preview, gif)).toMatchObject({ subpath: '/original', attachment: false })
  expect(resolveImageEndpoint(ImageSize.thumbnail, gif).subpath).toBe('/thumbnail')
  expect(resolveDownloadEndpoint(gif, true)).toMatchObject({ subpath: '/original', attachment: true })
  expect(resolveImageEndpoint(ImageSize.preview, gif, false).subpath).toBe('/thumbnail')
  expect(resolveDownloadEndpoint(gif, false).subpath).toBe('/thumbnail')
})

it('never selects original endpoints for other files in preview-only mode', () => {
  vi.stubEnv('PREVIEW_ONLY', '1')
  for (const mime of ['image/jpeg', 'image/png', 'video/mp4']) {
    const video = mime.startsWith('video/')
    const asset = { originalMimeType: mime, type: video ? AssetType.video : AssetType.image } as Asset
    for (const size of Object.values(ImageSize)) {
      expect(resolveImageEndpoint(size, asset).subpath).not.toBe('/original')
    }
    for (const allow of [true, false]) {
      expect(resolveDownloadEndpoint(asset, allow).subpath).toBe(video ? '/video/playback' : '/thumbnail')
    }
  }
})

import { expect, it, vi, afterEach } from 'vitest'
import { Asset, AssetType } from '@ipp/core'
import { resolveDownloadEndpoint, resolveImageEndpoint } from '../src/gallery/sizing'
import { ImageSize } from '../src/types'

afterEach(() => { vi.unstubAllEnvs() })
it('never selects original endpoints in preview-only mode', () => {
  vi.stubEnv('PREVIEW_ONLY', '1')
  for (const mime of ['image/jpeg', 'image/gif', 'image/png', 'video/mp4']) {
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

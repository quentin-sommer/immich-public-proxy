import { Asset, log, readableFromWeb, respondToInvalidRequest, sanitize, SharedLink, title } from '@ipp/core'
import { assetFetchUrl, authHeadersForAsset } from '../immich'
import { Response } from 'express-serve-static-core'
import ZipStream from 'zip-stream'
import { setTimeout as delay } from 'node:timers/promises'
import { pipeline } from 'node:stream/promises'
import { resolveDownloadEndpoint } from '../gallery/sizing'
import { attachmentDisposition, enrichFromHeaders, getFilename, servedMimeFrom, sharePositions } from '../gallery/filename'

/** Attempts to get response headers from Immich for one asset before giving up. */
const MAX_ATTEMPTS = 3
/** How long to wait for Immich's response headers on each attempt. */
const HEADER_TIMEOUT_MS = 20_000

/**
 * Download all assets in a share as a zip file.
 */
export async function downloadAll (res: Response, share: SharedLink) {
  await downloadAssets(res, share, share.assets)
}

// Start the response only once the first file arrives. After that, any failure
// must interrupt the download so a partial album never looks complete.
export async function downloadAssets (res: Response, share: SharedLink, assets: Asset[]) {
  res.locals?.record?.(share, 'archives')
  if (res.closed) return
  const archive = new ZipStream({ store: true })
  const controller = new AbortController()
  const { signal } = controller
  const positions = sharePositions(share)
  let output: Promise<void> | undefined

  function start () {
    res.setHeader('Content-Type', 'application/zip')
    res.setHeader('Content-Disposition', attachmentDisposition((sanitize(title(share)) || 'photos') + '.zip'))
    res.setHeader('X-Accel-Buffering', 'no')
    res.setHeader('Cache-Control', 'no-store')
    return pipeline(archive, res).catch(() => controller.abort())
  }

  res.once('close', () => { if (!res.writableFinished) controller.abort() })
  try {
    for (const asset of assets) {
      signal.throwIfAborted()
      const endpoint = resolveDownloadEndpoint(asset, share.allowDownload !== false)
      const url = assetFetchUrl(asset, endpoint.subpath, endpoint.sizeQueryParam)
      const response = await fetchFile(url, await authHeadersForAsset(asset), signal)
      if (!response.body) throw new Error('Missing asset body')
      signal.throwIfAborted()
      const named = asset.originalFileName ? asset : enrichFromHeaders(asset, response)
      const name = getFilename(named, endpoint.servedSize, servedMimeFrom(endpoint.subpath, response), positions.get(asset.id))
      output ??= start()
      const body = readableFromWeb(response.body)
      await new Promise<void>((resolve, reject) => {
        const stop = () => { body.destroy(); reject(signal.reason) }
        signal.addEventListener('abort', stop, { once: true })
        archive.entry(body, { name }, error => {
          signal.removeEventListener('abort', stop)
          if (error) reject(error)
          else resolve()
        })
      })
    }
    output ??= start()
    archive.finalize()
    await output
  } catch (error) {
    if (signal.aborted) return
    controller.abort()
    if (!output) respondToInvalidRequest(res, 404, String(error))
    else {
      log(String(error))
      res.destroy()
    }
  } finally {
    archive.destroy()
  }
}

// Only retry before streaming. A timeout left active after headers would
// interrupt a healthy download on a slow connection.
async function fetchFile (url: string, headers: Record<string, string>, signal: AbortSignal) {
  for (let attempt = 1; ; attempt++) {
    signal.throwIfAborted()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), HEADER_TIMEOUT_MS)
    let response: globalThis.Response | undefined
    try {
      response = await fetch(url, { signal: AbortSignal.any([controller.signal, signal]), headers })
    } catch (error) {
      if (signal.aborted || attempt === MAX_ATTEMPTS) throw error
    } finally {
      clearTimeout(timer)
    }
    if (response) {
      if (response.ok) return response
      await response.body?.cancel()
      if (response.status < 500 || attempt === MAX_ATTEMPTS) {
        throw new Error('Immich returned HTTP ' + response.status)
      }
    }
    await delay(500 * attempt, undefined, { signal })
  }
}

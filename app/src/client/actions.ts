import { mimeToExt } from '../shared/mime.js'
import { state } from './state.js'
import { translate } from '../shared/locale.js'
import type { GalleryItem } from '../shared/types.js'

interface Post {
  id: string
  nickname: string
  body: string
  created: number
  kind: 'reaction' | 'comment'
  mine: number
}

const tr = translate(document.documentElement.lang)
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '') => {
  const el = document.createElement(tag)
  if (tag === 'dialog') el.onkeydown = event => event.stopPropagation()
  el.textContent = text
  return el
}
function button (label: string, click: () => void) {
  const el = node('button', label)
  el.type = 'button'
  el.onclick = click
  return el
}

async function prepare (items: GalleryItem[], owner: HTMLButtonElement) {
  if (!items.length || owner.disabled) return
  const previous = owner.textContent
  owner.disabled = true
  owner.textContent = tr('Preparing…')
  const files: File[] = []
  try {
    let remaining = 100 * 1024 * 1024
    for (const item of items) {
      if (!item.downloadUrl) throw Error()
      const response = await fetch(item.downloadUrl, { redirect: 'error' })
      const type = response.headers.get('content-type')?.split(';')[0].trim() || ''
      const reader = response.body?.getReader()
      if (!reader || !response.ok || !/^(image|video)\/[a-z0-9.+_-]+$/i.test(type)) throw Error()
      const parts: ArrayBuffer[] = []
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        remaining -= value.length
        if (remaining < 0) { await reader.cancel(); throw Error() }
        parts.push(value.slice().buffer)
      }
      files.push(new File(parts, 'media-' + (files.length + 1) + mimeToExt(type), { type }))
    }
    if (!navigator.canShare?.({ files }) || !owner.isConnected) throw Error()
    const sheet = node('dialog')
    sheet.className = 'gallery-sheet'
    sheet.append(button(tr('Share files'), async () => {
      try { await navigator.share({ files }) } catch (err) {
        if ((err as Error).name !== 'AbortError') window.alert(tr('Use Download instead'))
      } finally { sheet.close() }
    }), button(tr('Close'), () => sheet.close()))
    document.body.append(sheet)
    sheet.onclose = () => sheet.remove()
    sheet.showModal()
  } catch { window.alert(tr('Use Download instead')) } finally {
    owner.disabled = false
    owner.textContent = previous
  }
}

function thread (root: HTMLElement, url: string, signal: AbortSignal) {
  const dialog = node('dialog')
  dialog.className = 'gallery-sheet'
  dialog.setAttribute('aria-label', tr('Comments'))
  const list = node('section')
  const status = node('small')
  status.setAttribute('role', 'status')
  const name = node('input')
  name.placeholder = tr('Nickname (optional)')
  name.setAttribute('aria-label', tr('Nickname (optional)'))
  name.maxLength = 32
  try { name.value = localStorage.getItem('nickname') || '' } catch {}
  const draft = node('textarea')
  draft.placeholder = tr('Your comment')
  draft.setAttribute('aria-label', tr('Your comment'))
  const count = node('small', '0 / 120')
  const length = () => Array.from(new Intl.Segmenter().segment(draft.value.trim())).length
  let submission = ''
  draft.oninput = () => { submission = ''; count.textContent = length() + ' / 120' }
  const open = button('💬', () => { dialog.showModal(); update() })
  open.setAttribute('aria-label', tr('Comments'))
  const bar = node('div')
  root.append(bar, open)
  const send = button(tr('Send'), () => {
    if (!draft.value.trim() || length() > 120) { status.textContent = tr('120 characters maximum'); return }
    submission ||= crypto.randomUUID()
    update({ kind: 'comment', submission, text: draft.value, nickname: name.value })
  })
  dialog.append(button(tr('Close'), () => dialog.close()), node('h2', tr('Comments')), list, name, draft, count,
    send, status, node('p', tr('Visible to everyone with access. This browser remembers you. IP and browser logs expire in 30 days.')))
  document.body.append(dialog)
  signal.addEventListener('abort', () => { dialog.close(); dialog.remove() })
  async function update (data?: Record<string, string>) {
    if (send.disabled || signal.aborted) return
    send.disabled = true
    list.replaceChildren()
    open.textContent = '💬'
    status.textContent = tr('Loading…')
    try {
      const response = await fetch(url, {
        signal,
        cache: 'no-store',
        method: data ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      })
      if (!response.ok) {
        throw Error(tr(response.status === 429
          ? 'Too many requests'
          : response.status === 403
            ? 'You can no longer comment here'
            : response.status === 404 ? 'This photo is no longer shared' : 'Please retry'))
      }
      const rows: Post[] = await response.json()
      if (signal.aborted) return
      status.textContent = ''
      if (data?.kind === 'comment') {
        submission = ''
        if (draft.value === data.text) { draft.value = ''; count.textContent = '0 / 120' }
        try { localStorage.setItem('nickname', name.value) } catch {}
      }
      bar.replaceChildren()
      for (const emoji of ['❤️', '😂', '😍', '😮', '😢', '👍']) {
        const matches = rows.filter(r => r.kind === 'reaction' && r.body === emoji)
        const mine = matches.find(r => r.mine)
        const react = button(emoji + (matches.length ? ' ' + matches.length : ''), () =>
          update(mine ? { kind: 'delete', post: mine.id } : { kind: 'reaction', text: emoji, nickname: name.value }))
        react.setAttribute('aria-pressed', String(!!mine))
        bar.append(react)
      }
      const comments = rows.filter(r => r.kind === 'comment')
      open.textContent = '💬 ' + comments.length
      for (const row of comments) {
        const block = node('article')
        block.append(node('strong', row.nickname || tr('Anonymous')), node('small', new Date(row.created).toLocaleString(document.documentElement.lang)), node('p', row.body))
        if (row.mine) block.append(button(tr('Remove'), () => update({ kind: 'delete', post: row.id })))
        list.append(block)
      }
    } catch (err) {
      if (!signal.aborted) {
        status.textContent = (err as Error).message
        bar.replaceChildren(button(tr('Please retry'), () => update()))
      }
    } finally { send.disabled = false }
  }
  // Swiping quickly through an album must not spend the visitor's request allowance.
  const settled = setTimeout(update, 500)
  signal.addEventListener('abort', () => clearTimeout(settled))
}

export function installActions () {
  const download = document.querySelector('#select-download')
  if (download && typeof navigator.share === 'function') {
    const share = button(tr('Share'), () => prepare(state.items.filter(item => state.selected.has(item.id)), share))
    share.className = 'toolbar-btn-text'
    download.before(share)
  }
  let controller: AbortController | undefined
  let root: HTMLElement | undefined
  const reset = () => { controller?.abort(); root?.remove() }
  state.lightbox.on('destroy', reset)
  state.lightbox.on('change', () => {
    reset()
    const slide = state.lightbox.pswp
    const item = state.items[slide.currIndex]
    if (!item) return
    controller = new AbortController()
    root = node('div')
    root.className = 'gallery-actions'
    root.onpointerdown = root.onclick = e => e.stopPropagation()
    slide.element.append(root)
    const key = document.body.dataset.social
    if (key) thread(root, '/social/' + encodeURIComponent(key) + '/' + item.id + (item.timeBucket ? '?bucket=' + encodeURIComponent(item.timeBucket) : ''), controller.signal)
    if (state.lightboxConfig.showDownload && item.downloadUrl && typeof navigator.share === 'function') {
      const share = button(tr('Share'), () => prepare([item], share))
      root.append(share)
    }
  })
}

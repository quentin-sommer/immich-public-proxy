const fr = document.documentElement.lang === 'fr'
const labels = {
  albums: ['Totals across available shares by album', 'Totaux des partages disponibles par album'],
  links: ['Shares', 'Partages'], posts: ['Activity', 'Interactions'], blocked: ['Blocked browsers', 'Navigateurs bloqués'],
  events: ['Events', 'Événements'], block: ['Block browser', 'Bloquer ce navigateur'],
  unblock: ['Unblock', 'Débloquer'], delete: ['Delete', 'Supprimer'], restore: ['Restore', 'Restaurer'],
  archive: ['Archive', 'Archiver'],
  visits: ['Visits', 'Visites'], browsers: ['Browsers', 'Navigateurs'],
  files: ['File downloads', 'Fichiers'], archives: ['ZIP downloads', 'Archives téléchargées'],
  lastSeen: ['Last activity', 'Dernière activité'], album: ['Album', 'Album'], author: ['Browser', 'Navigateur'],
  created: ['Date', 'Date'], agent: ['User agent', 'Agent utilisateur'], reason: ['Event', 'Événement'],
  photo: ['Photo', 'Photo'], link: ['Share', 'Partage'], removed: ['Archived', 'Archivé'], unavailable: ['Unavailable since', 'Indisponible depuis'], nickname: ['Name', 'Pseudo'],
  body: ['Content', 'Contenu'], id: ['ID', 'ID'], ip: ['IP', 'IP'], kind: ['Type', 'Type']
}
const t = key => labels[key]?.[fr ? 1 : 0] || key
const main = document.querySelector('main')
const add = (parent, tag, text) => {
  const el = document.createElement(tag)
  el.textContent = text
  parent.append(el)
  return el
}
const failure = () => window.alert(fr ? 'Opération impossible' : 'Operation failed')
function action (parent, name, id) {
  add(parent, 'button', t(name)).onclick = async () => {
    const prompt = name === 'archive'
      ? (fr ? 'Masquer les interactions et les supprimer dans 30 jours ? Le lien Immich restera inchangé.' : 'Hide discussions and erase this share’s history in 30 days? The Immich link is unchanged.')
      : t(name) + ' ?'
    if (!confirm(prompt)) return
    try {
      const res = await fetch('/moderate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: name, id })
      })
      if (!res.ok) throw Error()
      await load()
    } catch { failure() }
  }
}
let showHidden = false
function render (data) {
  const hidden = new Set(data.links.filter(row => row.missing || row.unavailable != null || row.removed != null).map(row => row.id))
  const visible = new Set(data.links.filter(row => !hidden.has(row.id)).map(row => row.id))
  main.replaceChildren()
  add(main, 'h1', fr ? 'Administration des galeries' : 'Gallery administration')
  const pending = data.links.filter(row => row.cleanupAt != null)
  if (pending.length) {
    const summary = fr ? 'Historique en attente de suppression' : 'Share history at risk of deletion'
    add(main, 'p', summary + ' · ' + pending.length).className = 'warning'
  }
  if (hidden.size) {
    const label = showHidden
      ? (fr ? 'Revenir aux partages disponibles' : 'Show available shares')
      : (fr ? 'Voir les partages masqués' : 'Show hidden shares')
    const toggle = add(main, 'button', label + ' (' + hidden.size + ')')
    toggle.onclick = () => { showHidden = !showHidden; render(data) }
  } else {
    showHidden = false
  }
  const ids = showHidden ? hidden : visible
  renderGroups({
    ...(!showHidden && data.albums.length && { albums: data.albums }),
    links: data.links.filter(row => ids.has(row.id)),
    posts: data.posts.filter(row => ids.has(row.link)),
    ...(!showHidden && { blocked: data.blocked })
  })
  if (!showHidden) renderEvents(data.events)
}

async function load () {
  const response = await fetch('/data', { cache: 'no-store' })
  if (!response.ok) throw Error()
  render(await response.json())
}

function renderGroups (data) {
  for (const [group, rows] of Object.entries(data)) {
    const panel = add(main, 'section', '')
    add(panel, 'h2', t(group) + ' · ' + rows.length)
    for (const row of rows) {
      const card = add(panel, 'article', '')
      if (group === 'links' && row.missing) add(card, 'strong', fr ? 'Supprimé dans Immich' : 'Deleted in Immich')
      if (group === 'links' && row.cleanupAt != null) {
        const date = new Date(row.cleanupAt).toLocaleString(document.documentElement.lang)
        const message = row.removed != null
          ? (fr ? 'Suppression le ' : 'Scheduled deletion on ') + date
          : (fr ? 'L’historique sera effacé si Immich refuse à nouveau le lien à partir du ' : 'History will be deleted if Immich rejects the link again on or after ') + date
        add(card, 'p', message).className = 'warning'
      }
      for (const [key, value] of Object.entries(row)) {
        if (key === 'cleanupAt' || key === 'missing' || value == null) continue
        const line = add(card, 'div', '')
        add(line, 'strong', t(key))
        add(line, 'span', ['lastSeen', 'created', 'removed', 'unavailable'].includes(key) ? new Date(value).toLocaleString(document.documentElement.lang) : value)
      }
      if (group === 'links') action(card, row.removed ? 'restore' : 'archive', row.id)
      if (group === 'posts') {
        action(card, 'delete', row.id)
        action(card, 'block', row.author)
      }
      if (group === 'blocked') action(card, 'unblock', row.author)
    }
  }
}
load().catch(failure)

function renderEvents ({ total, rejected }) {
  const panel = add(main, 'details', '')
  panel.className = 'journal'
  const heading = add(panel, 'summary', '')
  add(heading, 'strong', t('events') + ' · ' + total)
  add(heading, 'span', fr ? '30 derniers jours' : 'Last 30 days')
  if (rejected) add(heading, 'b', (fr ? 'Refus · ' : 'Denied · ') + rejected)
  if (!total) {
    add(panel, 'p', fr ? 'Aucun événement.' : 'No events.')
    return
  }

  const reasons = {
    blocked: fr ? 'Navigateur bloqué' : 'Blocked browser',
    denied: fr ? 'Accès refusé' : 'Access denied',
    comment: fr ? 'Commentaire' : 'Comment',
    delete: fr ? 'Suppression' : 'Deletion',
    reaction: fr ? 'Réaction' : 'Reaction'
  }
  const format = new Intl.DateTimeFormat(document.documentElement.lang, {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  })
  const filter = add(panel, 'label', '')
  const check = add(filter, 'input', '')
  check.type = 'checkbox'
  add(filter, 'span', fr ? 'Refus uniquement' : 'Denied only')
  filter.hidden = !rejected
  const list = add(panel, 'section', '')
  const nav = add(panel, 'footer', '')
  const prev = add(nav, 'button', fr ? 'Précédent' : 'Previous')
  const status = add(nav, 'span', '')
  status.setAttribute('role', 'status')
  const next = add(nav, 'button', fr ? 'Suivant' : 'Next')
  let current = 0
  let pending
  async function display (page) {
    pending?.abort()
    const request = new AbortController()
    pending = request
    list.replaceChildren()
    nav.hidden = false
    prev.disabled = next.disabled = true
    status.textContent = fr ? 'Chargement…' : 'Loading…'
    try {
      const response = await fetch('/events?page=' + page + '&rejected=' + Number(check.checked), {
        cache: 'no-store', signal: request.signal
      })
      if (!response.ok) throw Error()
      const { rows, more } = await response.json()
      if (request.signal.aborted) return
      current = page
      for (const row of rows) {
        const detail = add(list, 'details', '')
        const title = add(detail, 'summary', '')
        add(title, 'strong', reasons[row.reason] || row.reason)
        if (row.n > 1) add(title, 'b', '×' + row.n)
        add(title, 'time', format.format(row.last))
        if (row.n > 1) add(detail, 'p', format.formatRange(row.first, row.last))
        add(detail, 'p', row.ip)
        add(detail, 'p', row.agent)
      }
      if (!rows.length) add(list, 'p', fr ? 'Aucun événement.' : 'No events.')
      nav.hidden = !page && !more
      prev.disabled = !page
      next.disabled = !more
      status.textContent = 'Page ' + (page + 1)
    } catch {
      if (request.signal.aborted) return
      nav.hidden = true
      add(list, 'button', fr ? 'Réessayer' : 'Retry').onclick = () => display(page)
    }
  }
  panel.ontoggle = () => {
    if (panel.open) display(0)
    else { pending?.abort(); list.replaceChildren() }
  }
  check.onchange = () => display(0)
  prev.onclick = () => display(current - 1)
  next.onclick = () => display(current + 1)
}

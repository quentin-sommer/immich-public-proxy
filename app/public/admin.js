const fr = document.documentElement.lang === 'fr'
const labels = {
  links: ['Shares', 'Partages'], posts: ['Activity', 'Interactions'], blocked: ['Blocked browsers', 'Navigateurs bloqués'],
  events: ['Recent events', 'Événements récents'], block: ['Block browser', 'Bloquer ce navigateur'],
  unblock: ['Unblock', 'Débloquer'], delete: ['Delete', 'Supprimer'], restore: ['Restore', 'Restaurer'],
  archive: ['Confirm permanent share deletion', 'Confirmer la suppression définitive du partage'],
  visits: ['Visits', 'Visites'], browsers: ['Approximate visitors', 'Visiteurs approximatifs'],
  files: ['File downloads', 'Fichiers téléchargés'], archives: ['ZIP downloads', 'Archives téléchargées'],
  lastSeen: ['Last activity', 'Dernière activité'], album: ['Album', 'Album'], author: ['Browser', 'Navigateur'],
  created: ['Date', 'Date'], agent: ['User agent', 'Agent utilisateur'], reason: ['Event', 'Événement'],
  photo: ['Photo', 'Photo'], link: ['Share', 'Partage'], removed: ['Archived', 'Archivé'], nickname: ['Name', 'Pseudo'],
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
    if (!confirm(t(name) + ' ?')) return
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
async function load () {
  const response = await fetch('/data', { cache: 'no-store' })
  if (!response.ok) throw Error()
  const data = await response.json()
  main.replaceChildren()
  add(main, 'h1', fr ? 'Administration des galeries' : 'Gallery administration')
  for (const [group, rows] of Object.entries(data)) {
    const panel = add(main, 'section', '')
    add(panel, 'h2', t(group) + ' · ' + rows.length)
    for (const row of rows) {
      const card = add(panel, 'article', '')
      for (const [key, value] of Object.entries(row)) {
        if (value == null) continue
        const line = add(card, 'div', '')
        add(line, 'strong', t(key))
        add(line, 'span', ['lastSeen', 'created', 'removed'].includes(key) ? new Date(value).toLocaleString(document.documentElement.lang) : value)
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

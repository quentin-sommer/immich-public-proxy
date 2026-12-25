const french = {
  'Source code': 'Code source',
  Gallery: 'Galerie',
  'available until': 'disponible jusqu’au',
  'Add photos': 'Ajouter des photos',
  'Download all': 'Tout télécharger',
  'Exit selection mode': 'Quitter la sélection',
  'Select all': 'Tout sélectionner',
  'Deselect all': 'Tout désélectionner',
  'Download selected': 'Télécharger la sélection',
  'Back to gallery': 'Retour à la galerie',
  Download: 'Télécharger',
  Share: 'Partager',
  Close: 'Fermer',
  'Share files': 'Partager les fichiers',
  'Use Download instead': 'Utilisez le téléchargement',
  'Preparing…': 'Préparation…',
  'Loading…': 'Chargement…',
  Comments: 'Commentaires',
  Anonymous: 'Anonyme',
  'Nickname (optional)': 'Pseudo (facultatif)',
  'Your comment': 'Votre commentaire',
  Send: 'Envoyer',
  Remove: 'Supprimer',
  'Please retry': 'Veuillez réessayer',
  'Visible to everyone with access. This browser remembers you. IP and browser logs expire in 30 days.':
    'Visible par tous les visiteurs autorisés. Ce navigateur vous reconnaît. IP et navigateur journalisés pendant 30 jours.',
  '120 characters maximum': '120 caractères maximum',
  'Too many requests': 'Trop de requêtes',
  'Next image': 'Image suivante',
  'Previous image': 'Image précédente',
  'Zoom in/out': 'Zoom avant/arrière',
  'You can no longer comment here': 'Vous ne pouvez plus commenter ici',
  'This photo is no longer shared': 'Cette photo n’est plus partagée',
  'Open photo': 'Ouvrir la photo',
  'Open video': 'Ouvrir la vidéo',
  Undated: 'Sans date',
  Fullscreen: 'Plein écran',
  'Exit fullscreen': 'Quitter le plein écran',
  'Play motion photos': 'Lire les photos animées',
  'Stop playing motion photos': 'Arrêter les photos animées',
  Info: 'Infos',
  'Photo information': 'Informations sur la photo',
  'Close info': 'Fermer les infos',
  'No metadata available': 'Aucune information disponible',
  Details: 'Détails',
  'Open in OpenStreetMap': 'Ouvrir dans OpenStreetMap',
  'Spin speed': 'Vitesse de rotation',
  Off: 'Arrêt',
  Slow: 'Lente',
  Medium: 'Moyenne',
  Fast: 'Rapide',
  'Back to the 360 view': 'Retour à la vue à 360°',
  'Little planet view': 'Vue petite planète'
}
const counted = {
  item: { en: ['item', 'items'], fr: ['élément', 'éléments'] },
  selected: { en: ['selected', 'selected'], fr: ['sélectionné', 'sélectionnés'] }
}
export function translate (lang: string) {
  return (key: keyof typeof french) => lang === 'fr' ? french[key] : key
}

/** "3 items", with the plural rule of the language: French writes "0 élément". */
export function count (lang: string, n: number, noun: keyof typeof counted) {
  const locale = lang === 'fr' ? 'fr' : 'en'
  const [one, other] = counted[noun][locale]
  return n + ' ' + (new Intl.PluralRules(locale).select(n) === 'one' ? one : other)
}

export function language (header = '') {
  const choices = header.toLowerCase().split(',').map(range => {
    const [tag, q = '1'] = range.trim().split(/\s*;\s*q=/)
    return { tag, q: Number(q) }
  }).sort((a, b) => b.q - a.q)
  const available = ['en', 'fr'].filter(lang => !choices.some(c => c.tag === lang && c.q === 0))
  for (const { tag, q } of choices) {
    if (!(q > 0 && q <= 1)) continue
    const lang = tag === '*' ? available.find(l => !choices.some(c => c.tag.split('-')[0] === l)) : tag.split('-')[0]
    if (lang && available.includes(lang)) return lang
  }
  return available[0] || 'en'
}

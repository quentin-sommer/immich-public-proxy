import { expect, it } from 'vitest'
import { Password, renderPage, KeyType } from '@ipp/core'
import { h } from 'preact'
import { count } from '../src/shared/locale'
import { Gallery, type GalleryProps } from '../src/view/gallery'

const page = (lang: string) => renderPage(h(Gallery, {
  lang, items: [], title: 'Gallery', path: '/share/key', showTitle: true, showDownloadZip: true
} as unknown as GalleryProps))

it('counts with the plural rule of each language', () => {
  expect([0, 1, 2].map(n => count('fr', n, 'item'))).toEqual(['0 élément', '1 élément', '2 éléments'])
  expect([0, 1, 2].map(n => count('en', n, 'item'))).toEqual(['0 items', '1 item', '2 items'])
  expect([1, 2].map(n => count('fr', n, 'selected'))).toEqual(['1 sélectionné', '2 sélectionnés'])
})

it('keeps each visitor in one language when pages alternate', () => {
  const english = /Gallery|Download all|Select all|Exit selection mode|Password|Unlock/
  const french = /Galerie|Tout télécharger|Tout sélectionner|Quitter la sélection|Mot de passe|Déverrouiller/
  const password = (lang: string) => renderPage(h(Password, { lang, shareKey: 'k', keyType: KeyType.key, notifyInvalidPassword: true }))
  const visible = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, '')
  for (const render of [page, password]) {
    for (const lang of ['fr', 'en', 'fr']) {
      const html = visible(render(lang))
      expect(html).toContain('lang="' + lang + '"')
      expect(html).toMatch(lang === 'fr' ? french : english)
      expect(html).not.toMatch(lang === 'fr' ? english : french)
    }
  }
})

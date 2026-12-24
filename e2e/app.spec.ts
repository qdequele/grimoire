import { createServer, type Server } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { expect, test } from '@playwright/test'
import { DRAFT_FORMAT_HEADING, fakeAnswer } from '../supabase/tests/fake-creator.ts'
import { createJournalist, signUp } from './helpers.ts'

// The new app against the local Supabase stack (`supabase start`, plus
// `supabase functions serve --env-file supabase/tests/functions.env` for the import test).

const errors: string[] = []

test.beforeEach(({ page }) => {
  errors.length = 0
  page.on('pageerror', (e) => errors.push(e.message))
})

test.afterEach(() => {
  expect(errors, 'uncaught page errors').toEqual([])
})

test('signed-out visitors are sent to the login page, and back once signed in', async ({ page }) => {
  await page.goto('/characters')
  await expect(page).toHaveURL(/\/login\?next=%2Fcharacters$/)
  await page.getByRole('tab', { name: 'Créer un compte' }).click()
  await page.getByLabel('E-mail').fill(`e2e-${crypto.randomUUID()}@example.com`)
  await page.getByLabel('Mot de passe').fill('correct-horse-battery')
  await page.getByRole('button', { name: 'Créer mon compte' }).click()
  await expect(page).toHaveURL(/\/characters$/)
  // Only paths on this site: another origin falls back to the home page.
  await page.goto('/login?next=%2F%2Fexample.com')
  await expect(page).toHaveURL(/localhost:5173\/$/)
})

test('signed-out visitors get the landing page at the root, with its live demos', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Grimoire')
  // The ambiance screen's drawn décor, live, and its places
  await expect(page.locator('.scr-root')).toBeVisible()
  await page.getByRole('button', { name: 'Forêt' }).click()
  await expect(page.getByRole('button', { name: 'Forêt' })).toHaveAttribute('aria-pressed', 'true')
  // The phone demo rolls a d100 with the 3D dice, then says the level
  await page.getByRole('button', { name: /^Bibliothèque/ }).first().click() // the phone's (the progression demo has one too)
  await expect(page.getByTestId('dice-tray')).toBeVisible()
  await expect(page.getByText(/^\d+ — (Réussite|Échec)/)).toBeVisible()
  // Combat: the creature attacks until nobody is standing, through the damage rules
  const attack = page.getByRole('button', { name: /^Griffes sur/ })
  await attack.click()
  await expect(page.getByText(/^Round 1 · Griffes/)).toBeVisible()
  for (let i = 0; i < 30 && await attack.count(); i++) await attack.click()
  await expect(page.getByRole('button', { name: 'Plus personne debout' })).toBeDisabled()
  // Creation: eight characteristics rolled, multiples of 5
  await page.getByRole('button', { name: 'Tirer les caractéristiques' }).click()
  await expect(page.locator('dd.font-mono.text-xl')).toHaveCount(8)
  for (const v of await page.locator('dd.font-mono.text-xl').allTextContents()) expect(Number(v) % 5).toBe(0)
  // Progression: the three ticked skills each roll once
  await page.getByRole('button', { name: 'Phase d’amélioration' }).click()
  await expect(page.getByText(/ : jet \d+/)).toHaveCount(3)
  await expect(page.getByRole('button', { name: 'Phase d’amélioration' })).toBeDisabled()
  // Sounds: an ambience on, then everything off
  await page.getByRole('button', { name: 'Pluie' }).click()
  await expect(page.getByText('1 ambiance en cours')).toBeVisible()
  await page.getByRole('button', { name: 'Tout arrêter' }).click()
  await expect(page.getByText('Silence.')).toBeVisible()
  // English, then back
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('link', { name: 'Create an account' }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Français' }).click()
  await page.getByRole('banner').getByRole('link', { name: 'Se connecter' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('tab', { name: 'Se connecter' })).toHaveAttribute('aria-selected', 'true')
})

test('login form validates input', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill('not-an-email')
  await page.getByLabel('Mot de passe').fill('short')
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await expect(page.getByText('Adresse e-mail invalide')).toBeVisible()
  await expect(page.getByText('Au moins 8 caractères')).toBeVisible()
})

test('privacy policy, terms and connector help are public, in the language of their address', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('navigation', { name: 'Informations légales' }).getByRole('link', { name: 'Confidentialité' }).click()
  await expect(page).toHaveURL(/\/confidentialite$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Politique de confidentialité')
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
  await expect(page.getByRole('link', { name: /@/ }).first()).toHaveAttribute('href', /^mailto:/)
  // The language switch goes to the English address: what the ChatGPT and Claude directories link to.
  await page.getByRole('link', { name: 'English' }).click()
  await expect(page).toHaveURL(/\/privacy$/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  for (const [path, title] of [['/terms', 'Terms of use'], ['/help', 'Grimoire in ChatGPT and Claude'], ['/conditions', 'Conditions d’utilisation'], ['/aide', 'Grimoire dans ChatGPT et Claude']]) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
  }
  await expect(page.getByText('/functions/v1/mcp')).toBeVisible() // the connector's address, filled in
})

test('the Google button follows the provider being enabled in Supabase Auth', async ({ page }) => {
  // Local config has it off: no button.
  await page.goto('/login')
  await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continuer avec Google' })).toHaveCount(0)

  // On (as the hosted project reports it): the button leads to Auth's authorize URL.
  await page.route('**/auth/v1/settings', async (route) => {
    const res = await route.fetch()
    const settings = await res.json()
    await route.fulfill({ response: res, json: { ...settings, external: { ...settings.external, google: true } } })
  })
  await page.route('**/auth/v1/authorize**', (route) => route.fulfill({ body: 'provider page' }))
  await page.reload()
  await page.getByRole('button', { name: 'Continuer avec Google' }).click()
  await expect(page).toHaveURL(/\/auth\/v1\/authorize\?provider=google&redirect_to=/)

  // Back from Google with an error (e.g. cancelled): shown on the login page.
  await page.goto('/?error=access_denied&error_description=Cancelled%20by%20user')
  await expect(page).toHaveURL(/\/login$/)
  // In the app's own words: the address's text is never shown (anyone can write an address).
  await expect(page.getByText('La connexion a échoué ou a été annulée. Réessaie.')).toBeVisible()
  await expect(page.getByText('Cancelled by user')).toHaveCount(0)
  await page.goto('/?error_description=Cancelled%20by%20user')
  await expect(page.getByRole('link', { name: 'Créer un compte' }).first()).toBeVisible()
  await expect(page.getByText('Cancelled by user')).toHaveCount(0)
})

test('keeper creates an investigator, then plays a marketplace story', async ({ page }) => {
  test.setTimeout(90_000) // long flow: wizard, then game(s)
  await signUp(page)

  await page.getByRole('link', { name: /^Investigateurs/ }).click()
  await page.getByRole('button', { name: 'Nouvel investigateur' }).click()
  await createJournalist(page, 'Ada Lark')
  await expect(page.getByRole('link', { name: 'Ada Lark' })).toBeVisible()
  await expect(page.getByText('PV 13')).toBeVisible() // (CON 60 + SIZ 70) / 10
  await expect(page.getByText('SAN 60')).toBeVisible() // = POW

  // Marketplace story → start a game with that investigator
  await page.getByRole('link', { name: 'Histoires', exact: true }).click()
  await page.getByRole('link', { name: 'Bibliothèque' }).click()
  await expect(page.getByRole('link', { name: 'Bibliothèque' })).toHaveAttribute('aria-current', 'page')
  // The library shows French stories first (the app's language); The Silent Light is in English.
  await page.getByLabel("Langue de l'histoire").selectOption('en')
  const card = page.getByRole('link', { name: 'The Silent Light' })
  await expect(card).toBeVisible()
  await card.click()
  await expect(page.getByRole('heading', { name: 'The Silent Light', level: 1 })).toBeVisible()
  await page.getByLabel(/Ada Lark/).check()
  await page.getByRole('button', { name: 'Lancer la partie' }).click()
  await expect(page).toHaveURL(/\/games\//)
  // The original game engine, full screen, on this story
  await expect(page.frameLocator('iframe[title="Partie"]').locator('#scene h2')).toBeVisible()

  // …and the game shows up as in progress on the home page
  await page.goto('/')
  await expect(page.getByRole('link', { name: /Reprendre la partie/ })).toBeVisible()
})

test('keeper adds a ready-made investigator, which then opens in the wizard like their own', async ({ page }) => {
  await signUp(page)
  // The old collection URL still opens the ready-made investigators.
  await page.goto('/characters')
  const tabs = page.getByRole('navigation', { name: 'Investigateurs' })
  await expect(tabs.getByRole('link')).toHaveText(['Mes personnages', 'Joueurs', 'Prétirés'])
  await tabs.getByRole('link', { name: 'Mes personnages' }).click()
  await tabs.getByRole('link', { name: 'Prétirés' }).click()
  await expect(page).toHaveURL(/\/characters$/)
  const cards = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: /^Ajouter .+ à mes personnages$/ }) })
  await expect(cards).toHaveCount(12)

  // The sheet opens before adding; adding from it turns the button into a link to the keeper's copy
  const first = cards.first()
  const name = (await first.getByRole('heading').or(first.locator('[data-slot="card-title"]')).first().textContent())!.trim()
  await first.locator('[data-slot="card-title"] button').click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('heading', { name, level: 2 })).toBeVisible()
  await expect(sheet.getByRole('heading', { name: 'Compétences' })).toBeVisible()
  await sheet.getByRole('button', { name: `Ajouter ${name} à mes personnages` }).click()
  await sheet.getByRole('button', { name: 'Dans tes personnages' }).click()
  await expect(page).toHaveURL(/\/characters\/[\w-]+$/)
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()

  // An ordinary investigator now: listed, and its wizard reopens with every step done
  await page.goto('/characters/mine')
  await expect(page.getByRole('link', { name, exact: true })).toBeVisible()
  // …with its portrait as its photo
  const card = page.locator('[data-slot="card"]').filter({ has: page.getByRole('link', { name, exact: true }) })
  await expect(card.locator('img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/)
  await page.getByRole('link', { name, exact: true }).click()
  await page.goto(`${page.url()}/edit?etape=7`)
  await expect(page.getByRole('button', { name: /Enregistrer/ })).toBeEnabled()
})

test('creation draft survives a reload, and editing reopens the wizard', async ({ page }) => {
  test.setTimeout(90_000) // long flow: wizard, then game(s)
  await signUp(page)
  await page.goto('/characters/new')
  await page.getByLabel('Nom', { exact: true }).fill('Brouillon Test')
  await page.getByLabel('Occupation').selectOption({ label: 'Médecin' })
  await page.reload()
  await expect(page.getByLabel('Nom', { exact: true })).toHaveValue('Brouillon Test')
  await expect(page.getByLabel('Occupation')).toHaveValue('doctor')

  // Saving is blocked until everything is filled in
  await page.getByRole('navigation', { name: 'Étapes de création' }).getByRole('button', { name: /Récapitulatif/ }).click()
  await expect(page.getByText(/À compléter avant d'enregistrer/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Enregistrer le personnage' })).toBeDisabled()
  // …and says where to go: the step list marks Concept done (a name is set), Caractéristiques to do
  const steps = page.getByRole('navigation', { name: 'Étapes de création' })
  await expect(steps.getByRole('button', { name: /Concept/ }).getByLabel('complet')).toBeVisible()
  await expect(steps.getByRole('button', { name: /Caractéristiques/ }).getByLabel('à compléter')).toBeVisible()
  await page.getByRole('button', { name: 'Chance manquante → Caractéristiques' }).click()
  await expect(page.getByRole('heading', { name: 'Caractéristiques', level: 1 })).toBeVisible()

  await page.getByRole('navigation', { name: 'Étapes de création' }).getByRole('button', { name: /Concept/ }).click()
  await page.getByLabel('Occupation').selectOption({ label: 'Journaliste' })
  await createJournalist(page, 'Edith Vale')
  await page.getByRole('link', { name: 'Edith Vale' }).click()
  // The presentation sheet, then the wizard to edit it.
  await expect(page.getByRole('heading', { name: 'Edith Vale', level: 1 })).toBeVisible()
  await expect(page.getByText('Curieuse, têtue')).toBeVisible()
  await page.getByRole('button', { name: 'Modifier' }).click()
  await expect(page.getByRole('heading', { name: 'Modifier un investigateur' })).toBeVisible()
  await expect(page.getByLabel('Nom', { exact: true })).toHaveValue('Edith Vale')
  await expect(page.getByRole('combobox', { name: 'Joueur' }).locator('option:checked')).toHaveText('Camille')
})

test('game screen: the original engine runs a story, rolls, saves to the account and returns to the menu', async ({ page }) => {
  test.setTimeout(90_000) // long flow: wizard, then game(s)
  await signUp(page)
  await page.goto('/characters/new')
  await createJournalist(page, 'Vera Holt')
  await page.goto('/stories?lang=en') // The Silent Light is in English, the library shows the app's language first
  await page.getByRole('link', { name: 'The Silent Light' }).click()
  await page.getByLabel(/Vera Holt/).check()
  await page.getByRole('button', { name: 'Lancer la partie' }).click()
  await expect(page).toHaveURL(/\/games\//)
  const gameId = page.url().split('/games/')[1]

  const game = page.frameLocator('iframe[title="Partie"]')
  await expect(game.locator('#scene h2')).toHaveText('The harbour')
  // The investigator from the account, with the player name from the wizard
  await expect(game.locator('#invView .nm')).toHaveText('Vera Holt')
  await expect(game.locator('#invView .player')).toHaveText('Camille')

  // A roll line of the story becomes buttons; rolling logs the result in the journal
  await game.locator('#scene .chip[data-kind="test"]').first().click()
  await expect(game.locator('#pick')).toBeVisible()
  await game.locator('#pkGo').click()
  await expect(game.locator('#pick .pres li').first()).toBeVisible()
  await game.locator('#pkClose').click()
  await expect(game.locator('#jList li').first()).toBeVisible()

  // The narrator is a floating window from the toolbar, like the dice and the sounds
  const narrator = game.locator('#narrPanel')
  await expect(narrator).toBeHidden()
  await game.locator('#qaNarr').click()
  await expect(narrator).toBeVisible()
  await expect(game.locator('#qaNarr')).toHaveAttribute('aria-pressed', 'true')
  await game.locator('#narrClose').click()
  await expect(narrator).toBeHidden()
  await game.locator('#scene').press('a') // keyboard shortcut
  await expect(narrator).toBeVisible()
  await game.locator('body').press('Escape')
  await expect(narrator).toBeHidden()

  // Investigators fold like the journal and the notes
  await game.locator('[data-ptog="investigateurs"]').click()
  await expect(game.locator('#invView')).toBeHidden()
  await game.locator('[data-ptog="investigateurs"]').click()
  await expect(game.locator('#invView .nm')).toHaveText('Vera Holt')

  // Phones update points and notebooks while the keeper types: focus, caret and text stay; notes are text
  await game.locator('#invView .tog').first().click()
  const note = game.locator('#invView textarea').first()
  await note.click()
  await note.pressSequentially('hello')
  const live = page.frames().find((f) => f.url().includes('play.html'))!
  await live.evaluate(() => {
    const g = eval as (s: string) => unknown
    const S = g('S') as { chars: Array<{ id: string }> }
    const api = (window as unknown as { GRIMOIRE_ENGINE: { setPoints: (c: string, v: object) => void; setNotebooks: (n: object) => void } }).GRIMOIRE_ENGINE
    const cid = S.chars[0].id
    api.setPoints(cid, { pv: 3, san: 20, chance: 30, pm: 4 })
    api.setNotebooks({ [cid]: [{ id: 'n1', body: '<img src=x onerror=window.__xss=1>', createdAt: new Date().toISOString() }] })
  })
  await expect(note).toBeFocused()
  await expect(note).toHaveValue('hello')
  await expect(game.locator('#invView .stat .v').first()).toContainText('3')
  await expect(game.locator('#invView .carnet')).toContainText('<img src=x onerror=window.__xss=1>')
  await expect(game.locator('#invView .carnet img')).toHaveCount(0)
  expect(await live.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()

  // An investigator whose values hold markup (as a hostile phone sheet would, past the database's
  // checks and toLegacyCharacter): the engine's own renders escape them.
  const bad = '<img src=x onerror=window.__xss=2>'
  const leaked = await live.evaluate((bad) => {
    const g = eval as (s: string) => unknown
    const api = (window as unknown as { GRIMOIRE_ENGINE: { addMember: (c: object, player: string) => void } }).GRIMOIRE_ENGINE
    const c = { id: 'hostile', custom: true, n: 'Hostile', job: 'x', pv: 10, san: 50, chance: 50, pm: 10, dex: bad, imp: bad,
      car: { FOR: bad, CON: bad, TAI: bad, DEX: bad, APP: bad, INT: bad, POU: bad, ÉDU: bad }, sk: '', bg: {} }
    api.addMember(c, '')
    // The investigator's sheet (home list and card), rendered off-screen: an <img> would load and fire.
    const box = document.createElement('div')
    box.innerHTML = (g('charCard') as (c: object) => string)(c)
    ;(g('renderHome') as () => void)()
    return box.querySelectorAll('img').length + document.querySelectorAll('img[src="x"]').length
  }, bad)
  expect(leaked).toBe(0)
  const hostileCard = game.locator('#invView .inv').filter({ hasText: 'Hostile' })
  await hostileCard.locator('.tog').click()
  await expect(hostileCard.locator('.job')).toContainText(bad)
  await expect(game.locator('img[src="x"]')).toHaveCount(0)
  await page.waitForTimeout(200) // an onerror handler would have run by now
  expect(await live.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()

  // Next scene, then reload without the browser copy: the account copy brings it back
  const gameSaved = page.waitForResponse((r) => r.url().includes('/rest/v1/rpc/save_game_state') && r.ok())
  await game.locator('#scene .scene-foot .btn.prim[data-go]').click()
  await expect(game.locator('#scene h2')).not.toHaveText('The harbour')
  const second = (await game.locator('#scene h2').textContent()) ?? ''
  await gameSaved // the delayed save reached the account
  await page.evaluate((id) => localStorage.removeItem(`grimoire-game-${id}`), gameId)
  await page.reload()
  await expect(page.frameLocator('iframe[title="Partie"]').locator('#scene h2')).toHaveText(second)

  // Progression is the investigator's: written in this game…
  const frame = () => page.frames().find((f) => f.url().includes('play.html'))!
  const progressSaved = page.waitForResponse((r) => r.url().includes('/rest/v1/rpc/save_play_progress') && r.ok())
  await frame().evaluate(() => {
    const g = eval as (s: string) => unknown
    const S = g('S') as { chars: Array<{ id: string }> }
    const P_ = g('P_') as (id: string) => { hist: Array<{ at: number; txt: string }> }
    P_(S.chars[0].id).hist.unshift({ at: Date.now(), txt: 'Survived the lighthouse' })
    ;(g('save') as () => void)()
  })
  await progressSaved

  // The game menu's quit goes back to the app, where the game can be resumed
  const again = page.frameLocator('iframe[title="Partie"]')
  await again.locator('#menuBtn').click()
  // (its less frequent entries are in sub-menus; Escape goes back to the main list)
  await expect(again.locator('#gmEdit')).toBeHidden()
  await again.locator('[data-gm-go="partie"]').click()
  await expect(again.locator('#gmEdit')).toBeVisible()
  await expect(again.locator('#gmQuit')).toBeHidden()
  await again.locator('#gmEdit').press('Escape')
  await expect(again.locator('[data-gm-go="partie"]')).toBeFocused()
  await again.locator('[data-gm-go="affichage"]').click()
  await again.locator('[data-gm-back]:visible').click()
  await expect(again.locator('#gmLang')).toBeHidden()
  await again.locator('#gmQuit').click()
  await expect(page.getByRole('link', { name: /Reprendre la partie/ })).toBeVisible()

  // …and found again when the same investigator starts another game.
  await page.goto('/stories?lang=en') // The Silent Light is in English, the library shows the app's language first
  await page.getByRole('link', { name: 'The Silent Light' }).click()
  await page.getByLabel(/Vera Holt/).check()
  await page.getByRole('button', { name: 'Lancer la partie' }).click()
  await expect(page.frameLocator('iframe[title="Partie"]').locator('#scene h2')).toHaveText('The harbour')
  const history = await frame().evaluate(() => {
    const g = eval as (s: string) => unknown
    const S = g('S') as { chars: Array<{ id: string }> }
    return (g('P_') as (id: string) => { hist: Array<{ txt: string }> })(S.chars[0].id).hist.map((h) => h.txt)
  })
  expect(history).toContain('Survived the lighthouse')
})

test('game screen: documents, choices, the ambiance preview, a toolbar on top and investigator sheets', async ({ page }) => {
  test.setTimeout(90_000)
  await signUp(page)
  await page.goto('/characters/new')
  await createJournalist(page, 'Vera Holt')
  // La Dame de trois heures dix has documents, choices in its last scene and ambiance screens.
  await page.goto('/stories')
  await page.getByRole('link', { name: 'La Dame de trois heures dix' }).click()
  await page.getByLabel(/Vera Holt/).check()
  await page.getByRole('button', { name: 'Lancer la partie' }).click()
  const game = page.frameLocator('iframe[title="Partie"]')
  await expect(game.locator('#scene h2')).toBeVisible()

  // The toolbar has no story title, and stays on top when the page scrolls (below 1181 px wide).
  await expect(game.locator('header.top .ctx-title')).toBeHidden()
  await page.setViewportSize({ width: 1000, height: 700 })
  const engine = page.frames().find((f) => f.url().includes('/play.html'))!
  const top = await engine.evaluate(() => {
    scrollTo(0, 1500)
    return document.querySelector('header.top')!.getBoundingClientRect().top
  })
  expect(Math.round(top)).toBe(0)
  await engine.evaluate(() => scrollTo(0, 0))

  // The ambiance screen's preview for this scene, beside its sounds.
  await expect(game.locator('.scr-prev iframe')).toHaveAttribute('src', /^\/screen-preview\?preset=/)
  await expect(game.locator('.scr-prev .scr-lbl')).toContainText('Écran :')

  // A document opens on paper and goes to the ambiance screen.
  await game.locator('.hdc').first().click()
  await expect(game.locator('#hdDlg')).toBeVisible()
  await expect(game.locator('#hdDlg .hd-txt')).not.toBeEmpty()
  await game.locator('#hdShow').click()
  await expect(game.locator('#toast')).toContainText("Document montré sur l'écran d'ambiance.")
  await page.keyboard.press('Escape')
  await expect(game.locator('#hdDlg')).toBeHidden()
  // …and the scene flow links to it.
  await game.locator('a.hdlink').first().click()
  await expect(game.locator('#hdDlg')).toBeVisible()
  await game.locator('#hdClose').click()

  // The last scene's choices, lettered under the step that sets them up.
  await game.locator('nav.acts button[data-s]').last().click()
  const choices = game.locator('.flw .flb > li')
  expect(await choices.count()).toBeGreaterThanOrEqual(2)
  await expect(choices.first()).toHaveAttribute('data-l', 'A')
  await expect(choices.nth(1)).toHaveAttribute('data-l', 'B')

  // An investigator's name opens their full sheet above the game.
  await game.locator('[data-sheet]').first().click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('heading', { name: 'Vera Holt' })).toBeVisible()
  await expect(sheet.getByText('Curieuse, têtue')).toBeVisible()
  await sheet.getByRole('button', { name: 'Fermer' }).click()
  await expect(sheet).toBeHidden()
})

test('ambiance screen: follows the scene, shows the handouts the keeper pushes, link revocable', async ({ page, context }) => {
  test.setTimeout(120_000)
  await signUp(page)
  await page.goto('/characters/new')
  await createJournalist(page, 'Vera Holt')
  await page.goto('/stories?lang=en') // The Silent Light is in English, the library shows the app's language first
  await page.getByRole('link', { name: 'The Silent Light' }).click()
  await page.getByLabel(/Vera Holt/).check()
  await page.getByRole('button', { name: 'Lancer la partie' }).click()
  const game = page.frameLocator('iframe[title="Partie"]')
  await expect(game.locator('#scene h2')).toBeVisible()

  // The toolbar opens the screen dialog: create the link the TV opens
  await game.locator('#qaScreen').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: "L'écran de la table" })).toBeVisible()
  await dialog.getByRole('button', { name: "Créer le lien de l'écran" }).click()
  const url = (await dialog.getByTestId('screen-url').textContent())!
  expect(url).toMatch(/\/screen\/[A-Za-z0-9_-]{32,}$/)

  // A second window, no account: the first scene's ambiance (its sounds say wind: fog)
  const tv = await context.newPage()
  tv.on('pageerror', (e) => errors.push(e.message))
  await tv.goto(url)
  const stage = tv.locator('[data-scene-key]')
  await expect(stage).toHaveAttribute('data-scene-key', /^fog\|/)
  await expect(tv.getByRole('button', { name: 'Toucher pour lancer l’écran' })).toBeVisible()

  // The keeper moves on: the screen follows (a fireplace and a clock: the hearth)
  await page.keyboard.press('Escape')
  await game.locator('#scene .scene-foot .btn.prim[data-go]').click()
  await expect(stage).toHaveAttribute('data-scene-key', /^hearth\|/)

  // Push this scene's handout: it appears on the screen, on paper
  await game.locator('#qaScreen').click()
  await dialog.getByRole('button', { name: /^Montrer à l’écran/ }).first().click()
  const handout = tv.locator('figure.scr-handout')
  await expect(handout).toBeVisible()
  await expect(handout.locator('.scr-letter')).not.toBeEmpty()
  await expect(handout.locator('figcaption')).not.toBeEmpty()

  // An ad-hoc picture from the keeper's disk replaces it
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
  await dialog.getByLabel('Image à montrer').setInputFiles({ name: 'map.png', mimeType: 'image/png', buffer: png })
  await expect(handout.locator('img')).toHaveAttribute('src', /\/storage\/v1\/object\/sign\/screen-images\//)
  await expect(dialog.getByText('Images envoyées')).toBeVisible()

  // Clear the screen; pick another preset by hand
  await dialog.getByRole('button', { name: "Effacer l'écran" }).click()
  await expect(handout).toHaveCount(0)
  await dialog.getByLabel('Ambiance', { exact: true }).selectOption('storm')
  await expect(stage).toHaveAttribute('data-scene-key', /^storm\|/)

  // Pinned: the screen stays put when the scene changes
  await dialog.getByRole('checkbox', { name: 'Suivre la scène' }).click()
  await page.keyboard.press('Escape')
  await game.locator('#scene .scene-foot .btn.prim[data-go]').click()
  await expect(game.locator('#jList li').first()).toBeVisible()
  await tv.waitForTimeout(1500)
  await expect(stage).toHaveAttribute('data-scene-key', /^storm\|/)

  // Revoke and replace: the old link stops working
  await game.locator('#qaScreen').click()
  await dialog.getByRole('button', { name: 'Révoquer et remplacer' }).click()
  await expect(dialog.getByTestId('screen-url')).not.toHaveText(url)
  await tv.reload()
  await expect(tv.getByText("Ce lien d'écran n'est plus valide.")).toBeVisible()
})

test('story packs: import a .zip with its files, download it back, re-import updates, folders of packs', async ({ page }, testInfo) => {
  const story = JSON.parse(readFileSync('stories/the-silent-light/story.json', 'utf8'))
  story.meta.id = 'lighthouse-pack'
  story.meta.title = 'Lighthouse Pack'
  const map = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
  const zip = Buffer.from(zipSync({ 'lighthouse/story.json': strToU8(JSON.stringify(story)), 'lighthouse/images/map.png': map }))

  await signUp(page)
  await page.goto('/stories/import')
  await page.getByTestId('pack-zip-input').setInputFiles({ name: 'lighthouse.zip', mimeType: 'application/zip', buffer: zip })
  const list = page.getByRole('list', { name: 'Packs à importer' })
  await expect(list.getByText('Lighthouse Pack')).toBeVisible()
  await expect(list.getByText('6 scènes')).toBeVisible()
  await expect(list.getByText('1 fichier')).toBeVisible()
  await page.getByRole('button', { name: 'Importer 1 histoire' }).click()
  await expect(list.getByText('Importée')).toBeVisible()

  // The story, with its pack in Storage
  await list.getByRole('link', { name: 'Ouvrir' }).click()
  await expect(page.getByRole('heading', { name: 'Lighthouse Pack', level: 1 })).toBeVisible()
  await expect(page.getByText('Pack : story.json + 1 fichier')).toBeVisible()

  // Download gives back the same files
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Télécharger le pack (.zip)' }).click()])
  expect(download.suggestedFilename()).toBe('lighthouse-pack.zip')
  const back = unzipSync(new Uint8Array(readFileSync(await download.path())))
  expect(JSON.parse(strFromU8(back['story.json'])).meta.title).toBe('Lighthouse Pack')
  expect([...back['images/map.png']]).toEqual([...map])

  // Same pack again: updates the story instead of duplicating it
  await page.goto('/stories/import')
  await page.getByTestId('pack-zip-input').setInputFiles({ name: 'lighthouse.zip', mimeType: 'application/zip', buffer: zip })
  await expect(list.getByText('remplacera l’histoire existante')).toBeVisible()
  await page.getByRole('button', { name: 'Importer 1 histoire' }).click()
  await expect(list.getByText('Mise à jour')).toBeVisible()
  await page.goto('/stories/mine')
  await expect(page.getByRole('link', { name: 'Lighthouse Pack' })).toHaveCount(1)

  // A folder holding several pack folders imports them all
  const dir = testInfo.outputPath('scans')
  for (const [id, title] of [['pack-one', 'Pack One'], ['pack-two', 'Pack Two']]) {
    mkdirSync(`${dir}/${id}/images`, { recursive: true })
    writeFileSync(`${dir}/${id}/story.json`, JSON.stringify({ ...story, meta: { ...story.meta, id, title } }))
    writeFileSync(`${dir}/${id}/images/cover.png`, map)
  }
  await page.goto('/stories/import')
  await page.getByTestId('pack-dir-input').setInputFiles(dir)
  await expect(list.getByText('Pack One')).toBeVisible()
  await expect(list.getByText('Pack Two')).toBeVisible()
  await page.getByRole('button', { name: 'Importer 2 histoires' }).click()
  await expect(list.getByText('Importée')).toHaveCount(2)
})

test('keeper copies a marketplace story into their own stories', async ({ page }) => {
  await signUp(page)
  await page.goto('/stories?lang=en') // The Silent Light is in English, the library shows the app's language first
  await page.getByRole('link', { name: 'The Silent Light' }).click()
  await page.getByRole('button', { name: 'Copier dans mes histoires' }).click()
  await expect(page.getByText('Mon histoire')).toBeVisible()
  await page.goto('/stories/mine')
  await expect(page.getByRole('link', { name: 'The Silent Light' })).toBeVisible()
})

test('main menu: stories, investigators with their players, settings', async ({ page }) => {
  test.setTimeout(90_000) // includes the creation wizard
  await signUp(page)
  const menu = page.getByRole('navigation', { name: 'Navigation principale' })
  await expect(menu.getByRole('link')).toHaveText(['Parties', 'Histoires', 'Investigateurs', 'Ressources', 'Réglages'])
  await expect(page.getByRole('link', { name: /^Campagnes/ })).toHaveAttribute('href', '/campaigns')

  // Histoires: library, my stories, import
  await menu.getByRole('link', { name: /^Histoires/ }).click()
  const storyTabs = page.getByRole('navigation', { name: 'Histoires' })
  await expect(storyTabs.getByRole('link')).toHaveText(['Mes histoires', 'Bibliothèque'])
  await expect(storyTabs.getByRole('link', { name: 'Mes histoires' })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('button', { name: 'Nouvelle histoire' }).click()
  await page.getByRole('link', { name: 'Importer une histoire' }).click()
  await expect(page.getByRole('tab', { name: 'Packs Grimoire' })).toBeVisible()

  // Investigateurs → Joueurs: add a player, create their investigator from their card
  await page.getByRole('link', { name: 'Investigateurs', exact: true }).first().click()
  await page.getByRole('navigation', { name: 'Investigateurs' }).getByRole('link', { name: 'Joueurs' }).click()
  await expect(page.getByText('Aucun joueur')).toBeVisible()
  await page.getByRole('textbox', { name: 'Prénom' }).fill('Jo')
  await page.getByRole('button', { name: 'Ajouter un joueur' }).click()
  const jo = page.getByRole('article', { name: 'Jo' })
  await expect(jo.getByText('0 personnage')).toBeVisible()
  await page.getByRole('textbox', { name: 'Prénom' }).fill(' jo ')
  await page.getByRole('button', { name: 'Ajouter un joueur' }).click()
  await expect(page.getByText('Tu as déjà un joueur avec ce prénom.')).toBeVisible()

  await jo.getByRole('button', { name: 'Créer un personnage' }).click()
  await expect(page.getByRole('combobox', { name: 'Joueur' }).locator('option:checked')).toHaveText('Jo')
  await createJournalist(page, 'Nell Price', null)
  await expect(page).toHaveURL(/\/characters\/joueurs$/)
  await expect(jo.getByText('1 personnage')).toBeVisible()
  await jo.getByRole('button', { name: /Nell Price/ }).click()
  await expect(jo.getByText('Pas encore joué.')).toBeVisible()

  // Rename; remove → the investigator stays, without player
  await jo.getByRole('button', { name: 'Renommer' }).click()
  await jo.getByRole('textbox', { name: 'Prénom' }).fill('Joanna')
  await jo.getByRole('button', { name: 'Renommer' }).click()
  const joanna = page.getByRole('article', { name: 'Joanna' })
  await expect(joanna).toBeVisible()
  await page.getByRole('navigation', { name: 'Investigateurs' }).getByRole('link', { name: 'Mes personnages' }).click()
  await expect(page.getByText('joué par Joanna')).toBeVisible()
  await page.getByRole('navigation', { name: 'Investigateurs' }).getByRole('link', { name: 'Joueurs' }).click()
  await joanna.getByRole('button', { name: 'Retirer' }).click()
  await joanna.getByRole('button', { name: 'Oui' }).click()
  await expect(page.getByRole('heading', { name: 'Sans joueur' })).toBeVisible()

  // Réglages: theme and language, remembered
  await page.getByRole('link', { name: 'Réglages' }).click()
  await page.getByRole('tab', { name: 'Classique' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-skin', 'classic')
  await page.getByRole('tab', { name: 'English' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-skin', 'classic')
  await expect(page.getByRole('tab', { name: 'English' })).toHaveAttribute('aria-selected', 'true')
  expect(await page.evaluate(() => localStorage.getItem('gardien-lang'))).toBe('en')
})

test('keeper browses the item cards, searches one, opens it and gives it to an investigator', async ({ page }) => {
  test.setTimeout(90_000) // walks the creation wizard first
  await signUp(page)
  await page.goto('/characters/new')
  await createJournalist(page, 'Iris Vane')

  await page.getByRole('link', { name: 'Ressources' }).click()
  await page.getByRole('link', { name: 'Objets', exact: true }).click()
  await expect(page).toHaveURL(/\/resources\/items$/)
  await expect(page.getByText('96 cartes')).toBeVisible()

  // The search reaches what a card helps with, not only its name.
  await page.getByRole('searchbox', { name: 'Chercher un objet' }).fill('grimper')
  await expect(page.getByText('2 cartes', { exact: true })).toBeVisible() // the rope and the climbing irons
  await page.getByRole('button', { name: 'Corde de chanvre (15 m)' }).click()

  // The card opens big, with "Donner à…" the keeper's investigators.
  const view = page.getByRole('dialog', { name: 'Corde de chanvre (15 m)' })
  await expect(view.getByRole('article', { name: 'Corde de chanvre (15 m)' })).toBeVisible()
  await view.getByRole('button', { name: 'Donner « Corde de chanvre (15 m) » à Iris Vane' }).click()
  await expect(page.getByText('Iris Vane reçoit « Corde de chanvre (15 m) ».')).toBeVisible()
  await expect(view.getByText('1 objet', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(view).toBeHidden()
  await expect(page.getByRole('button', { name: 'Corde de chanvre (15 m)' })).toBeFocused()

  // It is on the investigator's sheet; their "Donner un objet" dialog searches too.
  await page.goto('/characters/mine')
  await page.getByRole('link', { name: 'Iris Vane' }).click()
  await expect(page.getByRole('article', { name: 'Corde de chanvre (15 m)' })).toBeVisible()
  await page.getByRole('button', { name: 'Donner un objet' }).click()
  const give = page.getByRole('dialog', { name: 'Donner un objet à Iris Vane' })
  await give.getByRole('searchbox', { name: 'Chercher un objet' }).fill('lanterne')
  await give.getByRole('searchbox', { name: 'Chercher un objet' }).press('Enter')
  await give.getByRole('button', { name: 'Donner « Lanterne à pétrole »' }).click()
  await expect(page.getByText('Iris Vane reçoit « Lanterne à pétrole ».')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Objets (2)' })).toBeVisible()

  // A weapon's condition: the keeper sets it under the card, which then says what it does.
  await page.getByRole('button', { name: 'Donner un objet' }).click()
  await give.getByRole('searchbox', { name: 'Chercher un objet' }).fill('revolver')
  await give.getByRole('searchbox', { name: 'Chercher un objet' }).press('Enter')
  await give.getByRole('button', { name: 'Donner « Revolver .38 »' }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('combobox', { name: 'État de « Revolver .38 »' }).selectOption('rusty')
  const revolver = page.getByRole('article', { name: 'Revolver .38' })
  await expect(revolver.getByText('Rouillée', { exact: true })).toBeVisible()
  await expect(revolver.getByText('1D10 −1')).toBeVisible()
  await expect(revolver.getByText('dé de malus · −1 aux dégâts · s’enraye sur 90+')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'État de « Revolver .38 »' })).toHaveValue('rusty')

  // A paper template: the keeper writes the letter, the investigator can reread it.
  await page.getByRole('button', { name: 'Donner un objet' }).click()
  await give.getByRole('searchbox', { name: 'Chercher un objet' }).fill('lettre')
  await give.getByRole('searchbox', { name: 'Chercher un objet' }).press('Enter')
  await give.getByLabel('Titre du document').fill('Lettre de la veuve')
  await give.getByLabel('Ce qu’il dit').fill('Venez *vite*.\nIl est revenu.')
  await give.getByRole('button', { name: 'Donner « Lettre de la veuve »' }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Lire « Lettre de la veuve »' }).click()
  const paper = page.getByRole('dialog', { name: 'Lettre de la veuve' })
  await expect(paper.getByText('Il est revenu.')).toBeVisible()
  await expect(paper.locator('i', { hasText: 'vite' })).toBeVisible()
})

test('keeper sends feedback from the account menu', async ({ page }) => {
  await signUp(page)
  await page.goto('/stories')
  await page.getByRole('button', { name: 'Compte' }).click()
  await page.getByRole('menuitem', { name: 'Donner mon avis' }).click()
  const dialog = page.getByRole('dialog', { name: 'Donner mon avis' })
  await expect(dialog.getByRole('button', { name: 'Envoyer' })).toBeDisabled()
  // The label alone: the dialog's description starts with the same words.
  await dialog.getByText('Un problème', { exact: true }).click()
  await expect(dialog.getByRole('radio', { name: 'Un problème' })).toBeChecked()
  await dialog.getByRole('textbox', { name: 'Ton message' }).fill('The fog never lifts.')
  await dialog.getByRole('button', { name: 'Envoyer' }).click()
  await expect(page.getByText('Merci ! Ton avis est bien arrivé.')).toBeVisible()
  await expect(dialog).toBeHidden()

  // The inbox is for admins: no menu entry, and the page says so.
  await page.getByRole('button', { name: 'Compte' }).click()
  await expect(page.getByRole('menuitem', { name: 'Avis reçus' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.goto('/admin/feedback')
  await expect(page.getByText('Cette page est réservée aux administrateurs.')).toBeVisible()
})

test('the whole app follows the language chosen in settings', async ({ page }) => {
  await signUp(page)
  await page.getByRole('link', { name: /^Réglages/ }).click()
  await page.getByRole('tab', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')

  await page.getByRole('link', { name: 'Grimoire', exact: true }).click()
  await expect(page.getByText('Good evening, Keeper')).toBeVisible()
  const menu = page.getByRole('navigation', { name: 'Main navigation' })
  await expect(menu.getByRole('link')).toHaveText(['Games', 'Stories', 'Investigators', 'Resources', 'Settings'])

  await menu.getByRole('link', { name: /^Stories/ }).click()
  await expect(page.getByRole('navigation', { name: 'Stories' }).getByRole('link')).toHaveText(['My stories', 'Library'])
  await page.getByRole('link', { name: 'Library' }).click()
  await page.getByRole('link', { name: 'The Silent Light' }).click()
  await expect(page.getByRole('button', { name: 'Start the game' })).toBeVisible()

  // Creation wizard: rules texts and skill names in English too
  await page.goto('/characters/new')
  await expect(page.getByRole('heading', { name: 'Create an investigator' })).toBeVisible()
  await expect(page.getByLabel('Occupation')).toContainText('Private eye')
  await page.getByRole('navigation', { name: 'Creation steps' }).getByRole('button', { name: /Occupation skills/ }).click()
  await expect(page.getByLabel('Skill to add')).toContainText('Spot Hidden')

  await page.goto('/characters/joueurs')
  await expect(page.getByRole('button', { name: 'Add a player' })).toBeVisible()

  // Back to French
  await page.goto('/settings')
  await page.getByRole('tab', { name: 'Français' }).click()
  await expect(page.getByRole('heading', { name: 'Réglages', level: 1 })).toBeVisible()
})

test.describe('AI features (fake Claude API)', () => {
  // One fake server on port 4010 for every test in here, so they must not run in parallel.
  test.describe.configure({ mode: 'serial' })
  let mock: Server
  const draft = readFileSync('supabase/tests/fixtures/draft-batch.json', 'utf8')

  // Fake Claude API, reached by the Edge Function through ANTHROPIC_BASE_URL (supabase/tests/functions.env).
  test.beforeAll(async () => {
    const events = (text: string) =>
      [
        ['message_start', { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
        ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
        ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }],
        ['content_block_stop', { type: 'content_block_stop', index: 0 }],
        ['message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } }],
        ['message_stop', { type: 'message_stop' }],
      ]
        .map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`)
        .join('')
    const profile = {
      description: 'Grande, imperméable usé', ideology: 'La vérité finit par sortir',
      significantPeople: 'Son frère, Tom', meaningfulLocations: 'La salle de rédaction du Globe',
      treasuredPossessions: 'Un Kodak Brownie', traits: 'Têtue, curieuse',
    }
    mock = createServer((req, res) => {
      let raw = ''
      req.on('data', (c) => (raw += c))
      req.on('end', () => {
        // The story creator and the import stream JSON (the import's draft is asked for with an
        // "ANSWER FORMAT" section); the narrator streams free text; profile suggestions are a plain
        // JSON message.
        const body = JSON.parse(raw || '{}')
        if (body.stream) {
          res.writeHead(200, { 'content-type': 'text/event-stream' })
          res.end(events(fakeAnswer(body) ?? (JSON.stringify(body.messages ?? []).includes(DRAFT_FORMAT_HEADING) ? draft : 'Les vagues battent la jetée.')))
        } else {
          res.writeHead(200, { 'content-type': 'application/json' })
          res.end(JSON.stringify({
            id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5',
            content: [{ type: 'text', text: JSON.stringify(profile) }],
            stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
          }))
        }
      })
    })
    await new Promise<void>((r) => mock.listen(4010, '0.0.0.0', r))
  })

  test.afterAll(() => new Promise<void>((r) => mock.close(() => r())))

  test('AI suggests the profile, keeping what the keeper wrote', async ({ page }) => {
    await signUp(page)
    await page.goto('/characters/new?etape=6')
    await page.getByLabel('Idéologie', { exact: true }).fill('Rien ne vaut un bon scoop')
    await page.getByRole('button', { name: 'Compléter les 5 champs vides' }).click()
    await expect(page.getByLabel('Personne importante', { exact: true })).toHaveValue('Son frère, Tom')
    await expect(page.getByLabel('Idéologie', { exact: true })).toHaveValue('Rien ne vaut un bon scoop')
    await expect(page.getByLabel('Trait', { exact: true })).toHaveValue('Têtue, curieuse')

    // ↻ on one field replaces just that field
    await page.getByLabel('Idéologie', { exact: true }).fill('')
    await page.getByRole('button', { name: 'Autre idée pour Idéologie' }).click()
    await expect(page.getByLabel('Idéologie', { exact: true })).toHaveValue('La vérité finit par sortir')
  })

  test('the narrator answers inside the game, through Claude', async ({ page }) => {
    test.setTimeout(90_000) // long flow: wizard, then game(s)
    await signUp(page)
    await page.goto('/characters/new')
    await createJournalist(page, 'Nora Quill')
    await page.goto('/stories?lang=en') // The Silent Light is in English, the library shows the app's language first
    await page.getByRole('link', { name: 'The Silent Light' }).click()
    await page.getByLabel(/Nora Quill/).check()
    await page.getByRole('button', { name: 'Lancer la partie' }).click()
    const game = page.frameLocator('iframe[title="Partie"]')
    await expect(game.locator('#scene h2')).toHaveText('The harbour')
    await game.locator('#qaNarr').click()
    await game.locator('#ninput').fill('Décris le port pour les joueurs.')
    await game.locator('#ninput').press('Enter')
    await expect(game.locator('#nlog .na').last()).toHaveText('Les vagues battent la jetée.')
  })

  test('keeper imports page images into a private story', async ({ page }) => {
    await signUp(page)
    await page.goto('/stories/import')
    await page.getByRole('tab', { name: 'Pages scannées (IA)' }).click()
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    await page.getByTestId('page-input').setInputFiles([1, 2, 3].map((n) => ({ name: `page-${n}.png`, mimeType: 'image/png', buffer: png })))
    await expect(page.getByAltText('Page 3')).toBeVisible()
    await page.getByLabel('Titre').fill('Clockwork')
    await page.getByRole('tab', { name: 'English' }).click()
    await page.getByRole('button', { name: 'Importer 3 pages' }).click()

    await expect(page.getByText('Import terminé')).toBeVisible({ timeout: 60_000 })
    await page.getByRole('link', { name: "Ouvrir l'histoire" }).click()
    await expect(page.getByRole('heading', { name: 'Clockwork', level: 1 })).toBeVisible()
    await expect(page.getByText('Mon histoire')).toBeVisible()
    await expect(page.getByText('Front room')).toBeVisible()

    await page.goto('/stories/mine')
    await expect(page.getByRole('link', { name: 'Clockwork' })).toBeVisible()
    await expect(page.getByText('Import privé')).toBeVisible()
  })

  test('a lost first response resumes from the committed checkpoint without charging twice', async ({ page }) => {
    await signUp(page)
    await page.goto('/stories/import')
    await page.getByRole('tab', { name: 'Pages scannées (IA)' }).click()
    const calls: number[] = []
    await page.route('**/functions/v1/import-story', async (route) => {
      calls.push(route.request().postDataJSON().firstPage)
      if (calls.length > 1) return route.continue()
      const response = await route.fetch()
      expect(response.ok()).toBe(true)
      await route.fulfill({ status: 504, json: { error: { message: 'Response lost' } } })
    })
    const buffer = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    await page.getByTestId('page-input').setInputFiles([1, 2, 3].map((n) => ({ name: `p${n}.png`, mimeType: 'image/png', buffer })))
    await page.getByRole('button', { name: 'Importer 3 pages' }).click()
    await page.getByRole('button', { name: 'Reprendre à la page 1' }).click()
    await expect(page.getByText('Import terminé')).toBeVisible()
    expect(calls).toEqual([1, 3])
    await expect(page.getByText(/3 pages importées ce mois-ci/)).toBeVisible()
  })

  test('an import that stopped half-way resumes where it was, in the same story', async ({ page }) => {
    test.setTimeout(120_000) // three function calls
    await signUp(page)
    await page.goto('/stories/import')
    await page.getByRole('tab', { name: 'Pages scannées (IA)' }).click()
    // The second call fails as if the function had been cut at its deadline
    const calls: Array<Record<string, unknown>> = []
    await page.route('**/functions/v1/import-story', async (route) => {
      calls.push(route.request().postDataJSON())
      if (calls.length === 2) {
        await route.fulfill({ status: 504, contentType: 'application/json', body: JSON.stringify({ error: { code: 'timeout', message: 'L’IA a mis trop de temps à répondre. Réessaie.' } }) })
      } else await route.continue()
    })
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    await page.getByTestId('page-input').setInputFiles([1, 2, 3, 4].map((n) => ({ name: `page-${n}.png`, mimeType: 'image/png', buffer: png })))
    await page.getByRole('tab', { name: 'English' }).click()
    await page.getByRole('button', { name: 'Importer 4 pages' }).click()

    await expect(page.getByText("L'import s'est arrêté")).toBeVisible({ timeout: 60_000 })
    await page.getByRole('button', { name: 'Reprendre à la page 3' }).click()
    await expect(page.getByText('Import terminé')).toBeVisible({ timeout: 60_000 })

    // Only pages 3-4 were sent again, to the same import: pages 1-2 are neither converted nor counted twice
    expect(calls).toHaveLength(3)
    const [first, , resumed] = calls
    expect(first).toMatchObject({ firstPage: 1, totalPages: 4 })
    expect(first.importId).toBeUndefined()
    expect(resumed).toMatchObject({ firstPage: 3, totalPages: 4, lang: 'en' })
    expect(resumed.importId).toEqual(expect.any(String))
    expect(resumed.pagePaths).toHaveLength(2)
    // Counted once each: pages 1-2 and 3-4
    await expect(page.getByText(/4 pages importées ce mois-ci/)).toBeVisible()
  })

  test('keeper creates an original story from the questionnaire', async ({ page }) => {
    await signUp(page)
    await page.getByRole('link', { name: /^Histoires/ }).click()
    await page.getByRole('button', { name: 'Nouvelle histoire' }).click()
    await page.getByRole('link', { name: 'Générer avec l’IA' }).click()
    await expect(page.getByRole('heading', { name: 'Créer une histoire', level: 1 })).toBeVisible()

    // 1. Setting: English story, a place of our own, the rest from "Inspire me"
    await page.getByRole('tab', { name: 'English' }).click()
    await page.getByLabel('Lieu', { exact: true }).fill('A mill town')
    await page.getByRole('button', { name: 'Inspire-moi' }).click()
    await expect(page.getByLabel('Époque', { exact: true })).toHaveValue('1890s')
    await expect(page.getByLabel('Lieu', { exact: true })).toHaveValue('A mill town')
    await page.getByRole('button', { name: 'Ambiance' }).last().click()

    // 2. Mood, 3. Mystery, 4. Table
    await page.getByRole('radio', { name: /Folklorique/ }).check({ force: true })
    await page.getByRole('button', { name: 'Intrigue' }).last().click()
    await expect(page.getByLabel('Le mystère', { exact: true })).toHaveValue('A bell rings at night.')
    await page.getByRole('button', { name: 'Table' }).last().click()
    await page.getByLabel('Nombre d’investigateurs').selectOption('3')
    await page.getByLabel('À éviter').fill('No spiders')
    await page.getByRole('button', { name: 'Plan' }).last().click()

    // 5. Outline: review, rename, drop a scene, then write
    await page.getByRole('button', { name: 'Écrire le plan' }).click()
    await expect(page.getByLabel('Titre', { exact: true })).toHaveValue('The Quiet Mill')
    // The outline's second call (clues, links) has come in
    await expect(page.getByText('A ribbon')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Compléter le plan' })).toHaveCount(0)
    await page.getByLabel('Titre', { exact: true }).fill('Mill of Silence')
    await page.getByRole('button', { name: 'Retirer la scène 3' }).click()
    await page.getByRole('button', { name: "Écrire l'histoire (2 scènes)" }).click()

    // 6. Written: the story page opens
    await expect(page.getByRole('heading', { name: 'Mill of Silence', level: 1 })).toBeVisible({ timeout: 60_000 })
    await expect(page.getByText('Mon histoire')).toBeVisible()
    await page.goto('/stories/mine')
    await expect(page.getByRole('link', { name: 'Mill of Silence' })).toBeVisible()
    await expect(page.getByText('Création privée')).toBeVisible()
  })

  test('completing a plan whose second call failed keeps the keeper’s edits', async ({ page }) => {
    test.setTimeout(120_000) // outline, scenes and maps through the functions
    await signUp(page)
    // The outline's second call (clues, links) fails once, as on a timeout.
    let failed = false
    await page.route('**/functions/v1/create-story', async (route) => {
      const body = route.request().method() === 'POST' ? route.request().postDataJSON() as { action?: string } | null : null
      if (!failed && body?.action === 'outline-details') {
        failed = true
        return route.fulfill({ status: 504, contentType: 'application/json', body: JSON.stringify({ error: 'timeout', message: 'Réessaie.' }) })
      }
      return route.continue()
    })
    await page.goto('/stories/create?etape=5')
    await page.getByRole('button', { name: 'Écrire le plan' }).click()
    await expect(page.getByRole('button', { name: 'Compléter le plan' })).toBeVisible({ timeout: 60_000 })

    // The frame is there and editable: rename, drop a scene, then ask for the rest.
    await page.getByLabel('Titre', { exact: true }).fill('Mill of Silence')
    await page.getByRole('button', { name: 'Retirer la scène 3' }).click()
    await page.getByRole('button', { name: 'Compléter le plan' }).click()

    await expect(page.getByText('A ribbon')).toBeVisible({ timeout: 60_000 })
    await expect(page.getByRole('button', { name: 'Compléter le plan' })).toHaveCount(0)
    await expect(page.getByLabel('Titre', { exact: true })).toHaveValue('Mill of Silence')
    await expect(page.getByRole('button', { name: "Écrire l'histoire (2 scènes)" })).toBeVisible()
  })

  test('a scene map that fails can be drawn again before the story opens', async ({ page }) => {
    test.setTimeout(120_000) // outline, scenes and maps through the functions
    await signUp(page)
    // The first scene-map call fails, as on a timeout.
    let failed = false
    await page.route('**/functions/v1/create-story', async (route) => {
      const body = route.request().method() === 'POST' ? route.request().postDataJSON() as { action?: string } | null : null
      if (!failed && body?.action === 'scene-map') {
        failed = true
        return route.fulfill({ status: 504, contentType: 'application/json', body: JSON.stringify({ error: 'timeout', message: 'Réessaie.' }) })
      }
      return route.continue()
    })
    await page.goto('/stories/create?etape=5')
    await page.getByRole('button', { name: 'Écrire le plan' }).click()
    await expect(page.getByText('A ribbon')).toBeVisible({ timeout: 60_000 })
    await page.getByRole('button', { name: "Écrire l'histoire (3 scènes)" }).click()

    // The creator stays, with the retry and a link to the story (ready without its map).
    await expect(page.getByRole('button', { name: 'Réessayer les plans' })).toBeVisible({ timeout: 60_000 })
    await expect(page).toHaveURL(/\/stories\/create/)
    await expect(page.getByRole('link', { name: "Ouvrir l'histoire" })).toBeVisible()
    await page.getByRole('button', { name: 'Réessayer les plans' }).click()

    await expect(page.getByRole('heading', { name: 'The Quiet Mill', level: 1 })).toBeVisible({ timeout: 60_000 })
    expect(failed).toBe(true)
  })
})

test('keeper creates reusable maps and items, then gives a copy to an investigator', async ({ page }) => {
  test.setTimeout(60_000)
  await signUp(page)
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const nav = page.getByRole('navigation', { name: 'Navigation principale' })
  await nav.getByText('Ressources').click()
  await expect(page.getByRole('navigation', { name: 'Ressources' }).getByRole('link')).toHaveText(['Plans', 'Objets'])
  await click('Créer un plan')
  const title = page.getByLabel('Titre', { exact: true })
  await title.fill('La maison des gardes')
  await click('Ajouter à mes plans')
  await expect(page.getByText('Plan enregistré.')).toBeVisible()
  await title.fill('Le poste des gardes')
  await click('Enregistrer les modifications')
  await expect(page.getByRole('button', { name: /Le poste des gardes/ })).toBeVisible()
  await page.reload()
  await click('Créer un plan')
  await page.getByRole('button', { name: /Le poste des gardes/ }).click()
  await expect(title).toHaveValue('Le poste des gardes')
  await nav.getByText('Investigateurs').click()
  await page.getByRole('link', { name: 'Prétirés' }).click()
  await click('Ajouter Eleanor Whitcomb à mes personnages')
  await expect(page.getByText('Dans tes personnages')).toBeVisible()
  await nav.getByText('Ressources').click()
  await page.getByRole('link', { name: 'Objets', exact: true }).click()
  await click('Créer un objet')
  await page.getByLabel('Nom', { exact: true }).fill('Clé du poste')
  await page.getByRole('dialog').getByLabel('Type', { exact: true }).selectOption('key')
  await click('Ajouter à mes objets')
  await expect(page.getByRole('button', { name: 'Clé du poste' })).toBeVisible()
  await page.reload()
  await click('Modifier')
  await page.getByLabel('Nom', { exact: true }).fill('Clé des gardes')
  await click('Enregistrer les modifications')
  await click('Clé des gardes')
  await click('Donner « Clé des gardes » à Eleanor Whitcomb')
  await expect(page.getByText(/Eleanor Whitcomb reçoit/)).toBeVisible()
  await page.keyboard.press('Escape')
  await click('Modifier')
  await click('Supprimer')
  await click('Confirmer la suppression')
  await expect(page.getByRole('button', { name: 'Clé des gardes' })).toHaveCount(0)
  await nav.getByText('Investigateurs').click()
  await page.getByRole('link', { name: 'Mes personnages' }).click()
  await page.getByRole('link', { name: 'Eleanor Whitcomb' }).click()
  await expect(page.getByText('Clé des gardes').first()).toBeVisible()
})

test('mobile resources redirects old links and remembers the selected collection and filters', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await signUp(page)
  await page.goto('/stories/maps')
  await expect(page).toHaveURL(/\/resources\/maps$/)
  const nav = page.getByRole('navigation', { name: 'Navigation principale' })
  const resources = nav.getByRole('link', { name: 'Ressources' })
  await expect(resources).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('button', { name: 'Créer un plan' })).toBeVisible()
  expect(await nav.evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(320)
  await page.goto('/characters/objets?q=grimper')
  await expect(page).toHaveURL(/\/resources\/items\?q=grimper$/)
  await nav.getByText('Investigateurs').click()
  await expect(page).toHaveURL(/\/characters\/mine$/)
  await resources.click()
  await expect(page.getByRole('searchbox', { name: 'Chercher un objet' })).toHaveValue('grimper')
  await expect(resources).toHaveAttribute('aria-current', 'page')
})

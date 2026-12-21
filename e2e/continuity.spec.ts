import { expect, test, type Page } from '@playwright/test'
import { joinSession, openSession, signUp } from './helpers.ts'

// Like the other table specs, use only a local stack with synthetic players.
test.beforeEach(() => {
  expect(['localhost', '127.0.0.1', '[::1]']).toContain(
    new URL(process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321').hostname,
  )
})

test('Wrap-up memo survives looking up a roll before confirming', async ({ page, browser }) => {
  const room = await openSession(page)
  const phone = await joinSession(page, browser)
  await room.getByRole('button', { name: 'Commencer la séance' }).click()
  const wrap = room.getByRole('button', { name: 'Fin de séance' })
  await wrap.click()
  const memo = room.getByLabel(/Pistes à reprendre/)
  const sentence = 'Vérifier le témoignage du contrôleur'
  await memo.fill(sentence)
  await room.getByRole('button', { name: 'Jets', exact: true }).click()
  await wrap.click()
  await expect(memo).toHaveValue(sentence)
  await expect(room.getByText(/Modifications non enregistrées/)).toBeVisible()
  await page.keyboard.press('Escape')
  const game = page.frameLocator('iframe[title="Partie"]')
  await game.getByRole('button', { name: 'Séance', exact: true }).click()
  await expect(memo).toHaveValue(sentence)
  await page.keyboard.press('Escape')
  await game.locator('#menuBtn').click()
  await game.locator('#gmQuit').click()
  await page
    .getByRole('dialog', { name: 'Modifications non enregistrées' })
    .getByRole('button', { name: 'Rester' })
    .click()
  await expect(memo).toHaveValue(sentence)
  await expect(phone.getByText(sentence)).toHaveCount(0)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(sentence)
  await room.getByRole('button', { name: 'Terminer la séance' }).click()
  await page.route('**/rpc/keeper_session', async (route) => {
    if (route.request().postDataJSON().p_action === 'end') {
      await route.fulfill({ status: 400, json: { message: 'checkpoint_changed' } })
    } else await route.continue()
  })
  await room.getByRole('button', { name: 'Confirmer la clôture' }).click()
  await expect(room.getByRole('alert')).toBeVisible()
  await expect(memo).toHaveValue(sentence)
  await page.unroute('**/rpc/keeper_session')
  await room.getByRole('button', { name: 'Confirmer la clôture' }).click()
  await expect(room.getByText(sentence, { exact: true })).toBeVisible()
  await expect(room.getByText(/Modifications non enregistrées/)).toHaveCount(0)
  await expect(phone.getByText(sentence)).toHaveCount(0)
  await phone.close()
})
test('closing in another tab keeps its unsent draft separate from the next evening', async ({ page }) => {
  const room = await openSession(page)
  await room.getByRole('button', { name: 'Sur papier', exact: true }).first().click()
  await room.getByRole('button', { name: 'Commencer la séance' }).click()
  const wrap = room.getByRole('button', { name: 'Fin de séance' })
  await wrap.click()
  const memo = room.getByLabel(/Pistes à reprendre/)
  const earlier = 'The first evening’s missing receipt'
  await memo.fill(earlier)
  const other = await page.context().newPage()
  await other.goto(page.url())
  await other
    .frameLocator('iframe[title="Partie"]')
    .getByRole('button', { name: 'Séance', exact: true })
    .click()
  const there = other.getByRole('dialog')
  await there.getByRole('button', { name: 'Fin de séance' }).click()
  await expect(there.getByLabel(/Pistes à reprendre/)).toHaveValue('')
  await there.getByRole('button', { name: 'Terminer la séance' }).click()
  await there.getByRole('button', { name: 'Confirmer la clôture' }).click()
  const savedHere = room.getByLabel('Brouillon', { exact: true })
  await expect(savedHere).toHaveValue(earlier)
  await other.close()
  await room.getByRole('button', { name: 'Ouvrir la séance suivante' }).click()
  await room.getByRole('button', { name: 'Sur papier', exact: true }).first().click()
  await room.getByRole('button', { name: 'Commencer la séance' }).click()
  await wrap.click()
  await expect(memo).toHaveValue('')
  await memo.fill('A new lead')
  await expect(savedHere).toHaveValue(earlier)
  await room.getByRole('button', { name: 'Terminer la séance' }).click()
  await room.getByRole('button', { name: 'Confirmer la clôture' }).click()
  await expect(room.getByText('A new lead', { exact: true })).toBeVisible()
  await expect(savedHere).toHaveValue(earlier)
  const discard = room.getByRole('button', { name: 'Supprimer le brouillon' })
  // Both drafts stay visible until the second close is acknowledged.
  await expect(discard).toHaveCount(1)
  await discard.click()
  await expect(savedHere).toHaveCount(0)
  await expect(room.getByText('A new lead', { exact: true })).toBeVisible()
})

test('A clue edited only in the investigation graph appears in the preparation reader', async ({ page }) => {
  await signUp(page)
  await page.goto('/write')
  await page.getByRole('button', { name: 'Ouvrir mon exemplaire' }).click()
  await page.getByRole('button', { name: /Le chemin des indices/ }).click()
  const sentence = 'Le cadran porte un numéro écrit au charbon'
  await page.getByLabel('Piste de secours').first().fill(sentence)
  await expect(page.getByText('Brouillon enregistré')).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: /Le chemin des indices/ }).click()
  await expect(page.getByLabel('Piste de secours').first()).toHaveValue(sentence)
  await page.getByRole('button', { name: /Scènes/ }).click()
  const opening = page.locator('#office')
  await opening.getByText('Récupérer le billet sans bruit', { exact: false }).first().click()
  await opening.getByRole('combobox', { name: 'Type de jet', exact: true }).first().selectOption('group')
  await opening.getByRole('combobox', { name: 'Compétence', exact: true }).first().selectOption('spot-hidden')
  await opening.getByRole('combobox', { name: 'Difficulté', exact: true }).first().selectOption('extreme')
  await opening.getByRole('combobox', { name: 'Dés bonus ou malus', exact: true }).first().selectOption('2')
  await expect(page.getByText('Brouillon enregistré')).toBeVisible()
  await page.getByRole('button', { name: 'Préparer une version' }).click()
  await page.getByRole('button', { name: 'Créer une version jouable' }).click()
  await page.getByRole('button', { name: 'Confirmer' }).click()
  await page.getByRole('link', { name: /Préparer cette histoire/ }).click()
  await page.getByRole('button', { name: 'Préparer cette histoire' }).click()
  await page.getByRole('button', { name: 'Équipe · 1' }).click()
  await page.getByRole('button', { name: 'Un joueur de plus' }).click()
  await expect(page.getByRole('button', { name: 'Équipe · 2' })).toBeVisible()
  await page.getByRole('button', { name: 'Le dossier', exact: true }).click()
  const views: Record<string, boolean> = {}
  for (const [view, label] of [
    ['short', '5 min'],
    ['long', '20 min'],
    ['full', 'Texte intégral'],
  ]) {
    const button = page.getByRole('button', { name: new RegExp(label) })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    views[view] = await page
      .locator('main')
      .evaluate((node, sentence) => node.textContent?.includes(sentence) ?? false, sentence)
  }
  await page.getByRole('button', { name: 'Lancer la partie' }).click()
  await page.getByRole('button', { name: 'Commencer la partie' }).click()
  await page
    .frameLocator('iframe[title="Partie"]')
    .getByRole('button', { name: 'Séance', exact: true })
    .click()
  const room = page.getByRole('dialog')
  await room.getByRole('button', { name: 'Ouvrir l’accueil' }).click()
  for (const n of [1, 2]) {
    await room.getByRole('button', { name: 'Sur papier', exact: true }).first().click()
    await expect(room.getByRole('button', { name: 'Libérer la place' })).toHaveCount(n)
  }
  await room.getByRole('button', { name: 'Commencer la séance' }).click()
  await room.getByRole('button', { name: 'Indices', exact: true }).click()
  await expect(room).toContainText('Nos noms figurent sur le billet')
  views.live = await room.evaluate(
    (node, sentence) => node.textContent?.includes(sentence) ?? false,
    sentence,
  )
  expect(views).toEqual({ short: true, long: true, full: true, live: true })
  await page.keyboard.press('Escape')
  const game = page.frameLocator('iframe[title="Partie"]')
  const prepared = game.getByRole('button', { name: /Préparer le jet.*extrême.*2 dés bonus/ })
  await expect(game.locator('#scene .flw .ft .chip')).toHaveCount(0)
  await prepared.click()
  await expect(room.getByLabel('Difficulté')).toHaveValue('5')
  await expect(room.getByLabel('Dé bonus ou malus')).toHaveValue('2')
  await expect(room.getByLabel('Visibilité du jet')).toHaveValue('seat')
  await expect(room.getByLabel(/^Seuil de /)).toHaveCount(2)
  await expect(room.getByText('Aucun jet pour l’instant.')).toBeVisible()
  const kitURL = await room.getByRole('link', { name: 'Télécharger pour ce soir' }).getAttribute('href')
  const posted = page.waitForRequest(
    (r) => r.url().endsWith('/rpc/keeper_session') && r.postDataJSON()?.p_action === 'request',
  )
  await room.getByRole('button', { name: 'Demander le jet' }).click()
  const request = await posted
  expect((await request.response())?.ok()).toBe(true)
  expect(request.postDataJSON().p_data).toMatchObject({
    difficulty: 5,
    net: 2,
    kind: 'group',
    audience: 'seat',
    targets: [{ goal: expect.any(Number) }, { goal: expect.any(Number) }],
  })
  await page.goto(kitURL!)
  const clues = await printed(page, 'Indices du gardien')
  expect(clues).toContain(sentence)
  const keeper = await printed(page, 'Dossier privé')
  expect(keeper).toMatch(/Trouver Objet Caché.*extrême.*2 dés bonus/)
  expect(keeper).not.toContain(sentence)
  await expect(page.getByRole('button', { name: 'Documents publics' })).toBeDisabled()
  await unlockOffline(page)
  await expect(page.locator('#text')).toContainText(/Trouver Objet Caché.*extrême.*2 dés bonus/)
  await expect(page.locator('#etc')).toContainText(sentence)
  await page.locator('#text').getByRole('button', { name: /^→/ }).first().click()
  await expect(page.locator('#text')).toContainText('SAN 0/2')
  await expect(page.locator('#log li')).toHaveCount(1)
  await page.context().setOffline(false)
})

test('a failed save can be retried without replacing the scene committed in another tab', async ({
  page,
}) => {
  const saves = '**/rest/v1/rpc/save_game_state**'
  const next = '#scene .scene-foot .btn.prim[data-go]'
  const frame = 'iframe[title="Partie"]'
  await page.route(saves, (route) => route.abort('connectionfailed'))
  await openSession(page)
  await page.keyboard.press('Escape')
  const local = page.frameLocator(frame)
  const warning = page.getByRole('alert').filter({ hasText: 'Sauvegarde impossible' })
  // Wait for the first autosave so a failure banner can never hide the scene controls.
  await expect(warning).toBeVisible()
  await local.locator(next).click()
  const here = await local.locator('#scene h2').innerText()
  await expect(warning).toBeVisible()

  // This tab restores the unconfirmed browser copy and advances the account.
  const other = await page.context().newPage()
  await other.goto(page.url())
  const remote = other.frameLocator(frame)
  await expect(remote.locator('#scene h2')).toHaveText(here)
  const target = await remote.locator(next).getAttribute('data-go')
  const saved = other.waitForResponse(
    (r) =>
      r.url().endsWith('/rpc/save_game_state') &&
      r.ok() &&
      r.request().method() === 'POST' &&
      r.request().postDataJSON().p_state.scene === target,
  )
  await remote.locator(next).click()
  await saved
  const there = await remote.locator('#scene h2').innerText()
  expect(there).not.toEqual(here)

  await page.unroute(saves)
  await warning.getByRole('button', { name: 'Réessayer' }).click()
  const conflict = page.getByRole('alert').filter({ hasText: 'La partie a changé ailleurs' })
  await expect(conflict).toContainText(here)
  await expect(conflict).toContainText(there)
  await conflict.getByRole('button', { name: 'Charger la version distante' }).click()
  await expect(local.locator('#scene h2')).toHaveText(there)
  await expect(conflict).toHaveCount(0)
  await other.close()
})

for (const interrupted of [false, true]) {
  test(
    'Adopted offline scene opens ' +
      (interrupted ? 'after an interrupted first autosave' : 'after a confirmed online save'),
    async ({ page }) => {
      const saves = '**/rest/v1/rpc/save_game_state**'
      if (interrupted) await page.route(saves, (route) => route.abort('connectionfailed'))
      const room = await openSession(page)
      const url = await room.getByRole('link', { name: 'Télécharger pour ce soir' }).getAttribute('href')
      const gameUrl = page.url()
      if (!interrupted) {
        await page.keyboard.press('Escape')
        const game = page.frameLocator('iframe[title="Partie"]')
        const saved = page.waitForResponse(
          (r) =>
            r.url().includes('/rest/v1/rpc/save_game_state') &&
            r.ok() &&
            r.request().method() === 'POST' &&
            !!r.request().postDataJSON().p_state.legacy,
        )
        await game.locator('#scene .scene-foot .btn.prim[data-go]').click()
        await saved
      }
      await page.goto(url!)
      if (interrupted) await page.unroute(saves)
      const pass = 'Local temporary test phrase'
      await page.getByLabel('Phrase secrète').fill(pass)
      await page.getByRole('button', { name: 'Télécharger et vérifier' }).click()
      const offline = await page
        .getByRole('link', { name: 'Ouvrir le carnet hors ligne' })
        .getAttribute('href', { timeout: 10_000 })
      await page.context().setOffline(true)
      await page.goto(offline!)
      await page.getByLabel('Phrase secrète').fill(pass)
      await page.getByRole('button', { name: 'Déverrouiller' }).click()
      await page.getByLabel('Aller à la scène').selectOption({ index: 2 })
      const scene = await page.getByLabel('Aller à la scène').locator('option:checked').innerText()
      const sceneId = await page.getByLabel('Aller à la scène').inputValue()
      await expect(page.locator('#log li')).toHaveCount(1)
      await page.context().setOffline(false)
      await page.getByRole('link', { name: 'Comparer en ligne' }).click()
      await page.getByLabel('Phrase secrète').fill(pass)
      await page.getByRole('button', { name: 'Lire les notes de l’appareil' }).click()
      await page.getByLabel('Reprendre à la scène').check()
      await page.getByLabel('J’ai comparé les deux versions').check()
      await page.getByRole('button', { name: 'Importer les notes' }).click()
      await expect(page.getByText('Notes importées')).toBeVisible()
      const load = page.waitForResponse(
        (r) =>
          r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith('/rest/v1/games') && r.ok(),
      )
      await page.goto(gameUrl)
      const { state } = await (await load).json()
      expect(state.scene).toBe(sceneId)
      const heading = page.frameLocator('iframe[title="Partie"]').locator('#scene h2')
      await expect(heading).toBeVisible()
      expect(state.playRevision).toBeGreaterThan(0)
      expect(!!state.legacy).toBe(!interrupted)
      await expect(heading).toHaveText(scene)
    },
  )
}
test('A participant who joins once play has started can signal readiness', async ({ page, browser }) => {
  const room = await openSession(page)
  const url = await room.locator('code').innerText()
  await room.getByRole('button', { name: 'Commencer la séance' }).click()
  const phone = await browser.newPage({ viewport: { width: 320, height: 680 } })
  await phone.goto(url)
  await phone.getByLabel('Ton prénom ou pseudonyme').fill('Rae')
  await phone.getByLabel('Ton investigateur').selectOption({ index: 1 })
  await phone.getByRole('button', { name: 'Demander cette place' }).click()
  await room.getByRole('button', { name: 'Accepter' }).click()
  await expect(phone.getByRole('button', { name: 'Demander une pause' })).toBeVisible()
  await phone.getByRole('button', { name: 'Je suis prêt' }).click()
  await expect(room.getByText('Prêt', { exact: true })).toBeVisible()
  expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await phone.getByRole('button', { name: 'Prêt · annuler' }).click()
  await expect(room.getByText('Prêt', { exact: true })).toHaveCount(0)
  await phone.close()
})
test('A delayed Keeper adjustment must not undo damage from a resolved phone action', async ({
  page,
  browser,
}) => {
  const room = await openSession(page)
  const phone = await joinSession(page, browser)
  await room.getByRole('button', { name: 'Commencer la séance' }).click()
  await room.getByRole('button', { name: 'Jets', exact: true }).click()
  const radio = room.getByRole('radio').first()
  await radio.check()
  const name = (await radio.locator('..').innerText()).trim()
  await room.getByLabel('Intention du jet').fill('Traverser')
  await room.getByLabel('Perte en cas d’échec').fill('3')
  await room.getByLabel('Points à retirer').selectOption('pv')
  await room.getByRole('button', { name: 'Demander le jet' }).click()
  await expect(phone.getByLabel('Résultat des dés physiques')).toBeVisible()
  const hp = phone.locator('dl').filter({ hasText: 'SAN' }).first().locator('dd').first()
  const start = Number(await hp.innerText())
  await page.keyboard.press('Escape')
  const game = page.frameLocator('iframe[title="Partie"]')
  const card = game.locator('#invView .inv').filter({ has: game.locator('.nm', { hasText: name }) })
  const toggle = card.locator('button.tog')
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  let delay!: () => void, release!: () => void
  const started = new Promise<void>((r) => {
    delay = r
  })
  const held = new Promise<void>((r) => {
    release = r
  })
  await page.route('**/rest/v1/rpc/save_keeper_points**', async (route) => {
    if (route.request().method() === 'POST') {
      delay()
      await held
    }
    await route.continue()
  })
  await card.locator('button[data-k="pv"][data-d="-1"]').click()
  await started
  await phone.getByLabel('Résultat des dés physiques').fill('95')
  await phone.getByRole('button', { name: 'Valider les dés' }).click()
  await expect(hp).toHaveText(String(start - 3))
  const updated = page.waitForResponse(
    (r) => r.url().includes('/rest/v1/rpc/save_keeper_points') && r.request().method() === 'POST',
  )
  release()
  expect(await (await updated).json()).toMatchObject({ message: 'points_changed' })
  await expect(
    page.getByText('Les points ont changé. Vérifie les valeurs avant de recommencer.'),
  ).toBeVisible()
  await expect(card.locator('.stat:has(button[data-k="pv"]) .v')).toHaveText(`${start - 3}/${start}`)
  await phone.reload()
  await expect(hp).toBeVisible()
  const final = Number(await hp.innerText())
  await phone.getByRole('button', { name: 'Jets', exact: true }).click()
  const hasLoss = await phone.getByText('PV ' + start + ' → ' + (start - 3), { exact: false }).count()
  await phone.close()
  expect(hasLoss).toBe(1)
  expect(final).toBe(start - 3)
})

test('The Keeper, a phone and the projection agree on five consecutive scene changes, a pause and a reconnect', async ({
  page,
  browser,
}) => {
  const room = await openSession(page)
  const phone = await joinSession(page, browser)
  const tracks: string[] = []
  phone.on('request', (req) => {
    if (req.url().includes('/sons/')) tracks.push(req.url())
  })
  await room.getByRole('button', { name: 'Commencer la séance' }).click()
  await room.getByRole('button', { name: 'Projection', exact: true }).click()
  await room.getByRole('button', { name: 'Créer un lien de projection' }).click()
  const url = await room.getByRole('link', { name: 'Afficher en grand' }).getAttribute('href')
  const display = await browser.newPage()
  await display.goto(url!)
  await expect(display.getByRole('button', { name: 'Tester et activer le son' })).toBeVisible()
  const times: number[] = []
  for (let i = 1; i <= 6; i++) {
    const label = 'Quai ' + i
    if (i === 6) await phone.context().setOffline(true)
    await room.getByLabel('Titre visible par les joueurs').fill(label)
    await room.getByRole('button', { name: 'Vérifier avant l’envoi' }).click()
    const start = Date.now()
    await room.getByRole('button', { name: 'Montrer à la table' }).click()
    const visible = (client: Page) =>
      client.getByText(label, { exact: true }).first().waitFor({ state: 'visible', timeout: 10000 })
    await visible(display)
    if (i === 6) {
      const reconnect = Date.now()
      await phone.context().setOffline(false)
      await visible(phone)
      expect(Date.now() - reconnect).toBeLessThan(10000)
    } else {
      await visible(phone)
      times.push(Date.now() - start)
    }
  }
  await phone.getByRole('button', { name: 'Demander une pause' }).click()
  await expect(display.getByText('Pause pour la table')).toBeVisible()
  await room.getByRole('button', { name: 'Reprendre la séance' }).click()
  await room.getByLabel('Pluie', { exact: true }).check()
  await room.getByRole('button', { name: 'Diffuser l’ambiance' }).click()
  await expect(phone.getByText('Pluie', { exact: true })).toBeVisible()
  await display.close()
  await phone.close()
  expect(Math.max(...times)).toBeLessThanOrEqual(2000)
  expect(tracks).toEqual([])
})

async function printed(page: Page, name: string) {
  const opening = page.waitForEvent('popup')
  await page.getByRole('button', { name, exact: true }).click()
  const sheet = await opening
  const body = await sheet.locator('body').innerText()
  await sheet.close()
  return body
}

async function unlockOffline(page: Page) {
  const pass = 'Local temporary test phrase'
  await page.getByLabel('Phrase secrète').fill(pass)
  await page.getByRole('button', { name: 'Télécharger et vérifier' }).click()
  const offline = await page
    .getByRole('link', { name: 'Ouvrir le carnet hors ligne' })
    .getAttribute('href', { timeout: 10_000 })
  await page.context().setOffline(true)
  await page.goto(offline!)
  await page.getByLabel('Phrase secrète').fill(pass)
  await page.getByRole('button', { name: 'Déverrouiller' }).click()
  await expect(page.getByLabel('Aller à la scène')).toBeVisible()
}

test('The offline Keeper can retrieve evidence sent to the whole table before downloading', async ({
  page,
  browser,
}) => {
  const room = await openSession(page)
  const phone = await joinSession(page, browser)
  const url = await room.getByRole('link', { name: 'Télécharger pour ce soir' }).getAttribute('href')
  await room.getByRole('button', { name: 'Commencer la séance' }).click()
  await room.getByRole('button', { name: 'Messages' }).click()
  const whisper = 'Une confidence réservée à Morgan'
  await room.getByLabel('Destinataire').selectOption({ index: 1 })
  await room.getByLabel('Titre du message').fill('Confidence')
  await room.getByLabel('Texte à montrer').fill(whisper)
  await room.getByRole('button', { name: 'Vérifier avant l’envoi' }).click()
  await room.getByRole('button', { name: 'Envoyer en privé' }).click()
  await expect(phone.getByText(whisper)).toBeVisible()
  await phone.getByRole('button', { name: 'Marquer comme lu' }).click()
  await room.getByLabel('Destinataire').selectOption({ value: 'all' })
  const fact = 'Le quai du contrôleur porte le numéro quatorze'
  await room.getByLabel('Titre du message').fill('Indice de terrain')
  await room.getByLabel('Texte à montrer').fill(fact)
  await room.getByRole('button', { name: 'Vérifier avant l’envoi' }).click()
  await room.getByRole('button', { name: 'Envoyer à tout le monde' }).click()
  await expect(phone.getByText(fact)).toBeVisible()
  await phone.close()
  await page.goto(url!)
  await expect(page.getByRole('button', { name: 'Documents publics' })).toBeEnabled()
  const cards = await printed(page, 'Documents publics')
  expect(cards).toContain(fact)
  expect(cards).not.toContain(whisper)
  const labels = await page.getByRole('button', { name: /^Fiche de / }).allTextContents()
  expect(labels).toHaveLength(4)
  const sheet = await printed(page, labels[0])
  expect(sheet).toContain(labels[0].slice('Fiche de '.length))
  expect(sheet).toContain('SAN')
  expect(sheet).not.toContain(labels[1].slice('Fiche de '.length))
  expect(sheet).not.toContain(whisper)
  expect(sheet).not.toContain(fact)
  await unlockOffline(page)
  await expect(page.locator('#shared')).toContainText(fact)
  await expect(page.locator('#paper')).not.toContainText(whisper)
  await page.context().setOffline(false)
})

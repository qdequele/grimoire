import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { cleanPicture } from '../supabase/functions/session-image/clean.ts'
import { localCatalog } from './catalog.ts'
import { signUp } from './helpers.ts'

async function openSession(page: Page) {
  await signUp(page)
  await page.goto('/first-game')
  await page.getByText('Folklorique', { exact: true }).click()
  await page.getByRole('button', { name: 'Préparer cette histoire' }).click()
  await page.getByRole('button', { name: 'Lancer la partie' }).click()
  await page.getByRole('button', { name: 'Commencer la partie' }).click()
  const game = page.frameLocator('iframe[title="Partie"]')
  await game.getByRole('button', { name: 'Séance', exact: true }).click()
  const room = page.getByRole('dialog')
  await room.getByRole('button', { name: 'Ouvrir l’accueil' }).click()
  await expect(room.locator('code')).toHaveText(/\/join\//)
  return room
}

async function join(page: Page, browser: Browser, nickname = 'Morgan', readyCount = 1) {
  const room = page.getByRole('dialog')
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await phone.goto(await room.locator('code').innerText())
  await phone.getByLabel('Ton prénom ou pseudonyme').fill(nickname)
  await phone.getByLabel('Ton investigateur').selectOption({ index: 1 })
  await phone.getByRole('button', { name: 'Demander cette place' }).click()
  await expect(phone.getByText('En attente du gardien')).toBeVisible()
  await room.getByRole('button', { name: 'Accepter' }).click()
  await phone.getByRole('button', { name: 'Je suis prêt' }).click()
  await expect(room.getByText('Prêt', { exact: true })).toHaveCount(readyCount)
  expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  return phone
}

test('approves a player, delivers private evidence, resolves a physical roll and saves a checkpoint', async ({
  page,
  browser,
}) => {
  test.setTimeout(75_000)
  const room = await openSession(page)
  const phone = await join(page, browser)
  await room.getByRole('button', { name: 'Commencer la séance' }).click()
  await room.getByRole('button', { name: 'Messages' }).click()
  await room.getByLabel('Destinataire').selectOption({ index: 1 })
  await room.getByLabel('Titre du message').fill('Un billet')
  await room.getByLabel('Texte à montrer').fill('Quai sept')
  await room.getByRole('button', { name: 'Vérifier avant l’envoi' }).click()
  await expect(phone.getByText('Quai sept')).toHaveCount(0)
  await room.getByRole('button', { name: 'Envoyer en privé' }).click()
  await expect(phone.getByText('Quai sept')).toBeVisible()
  await phone.getByRole('button', { name: 'Marquer comme lu' }).click()
  await expect(room.getByText('Lu par 1')).toBeVisible()
  await room.getByRole('button', { name: 'Jets', exact: true }).click()
  await room.getByLabel('Intention du jet').fill('Chercher la clef')
  await room.getByRole('radio').first().check()
  await room.getByRole('button', { name: 'Demander le jet' }).click()
  await phone.getByLabel('Résultat des dés physiques').fill('34')
  await phone.getByRole('button', { name: 'Valider les dés' }).click()
  await expect(room.getByText('Réussite', { exact: false })).toBeVisible()
  await expect(phone.getByText(/Réussite/)).toBeVisible()
  await phone.getByRole('button', { name: 'Masquer le résultat' }).click()
  await expect(phone.getByText(/Tu peux poser ton téléphone/)).toBeVisible()
  await room.getByRole('button', { name: 'Suspendre les demandes de jet' }).click()
  await room.getByRole('button', { name: 'Confirmer la suspension' }).click()
  await expect(phone.getByText(/Jouez avec vos dés/)).toBeVisible()
  await room.getByRole('button', { name: 'Réactiver les demandes' }).click()
  await expect(phone.getByText(/Jouez avec vos dés/)).toHaveCount(0)
  await phone.getByRole('button', { name: 'Demander une pause' }).click()
  await expect(room.getByText('Pause pour la table')).toBeVisible()
  await room.getByRole('button', { name: 'Reprendre la séance' }).click()
  await room.getByRole('button', { name: 'Fin de séance' }).click()
  await room.getByLabel(/Pistes à reprendre/).fill('Interroger le témoin')
  await phone.getByRole('button', { name: 'Carnet', exact: true }).click()
  const notes = phone.getByLabel('Mon carnet privé')
  await notes.fill('Un nom sur le quai')
  let acknowledge!: () => void
  const held = new Promise<void>((resolve) => {
    acknowledge = resolve
  })
  await phone.route('**/rpc/play_together', async (r) => {
    if (r.request().postDataJSON().p_action === 'journal') await held
    await r.continue()
  })
  const save = phone.getByRole('button', { name: 'Enregistrer', exact: true })
  await save.click()
  await expect(save).toBeDisabled()
  await notes.fill('Un nom sur le quai, encore à vérifier')
  acknowledge()
  await expect(save).toBeEnabled()
  await expect(notes).toHaveValue('Un nom sur le quai, encore à vérifier')
  await room.getByRole('button', { name: 'Terminer la séance' }).click()
  await room.getByRole('button', { name: 'Confirmer la clôture' }).click()
  await expect(phone.getByText('Séance terminée')).toBeVisible()
  await expect(phone.getByText('Interroger le témoin')).toHaveCount(0)
  await phone.getByText('Récupérer mes notes privées').click()
  await expect(phone.getByText('Un nom sur le quai, encore à vérifier')).toBeVisible()
  await expect(room).not.toContainText('Un nom sur le quai')
  await phone.reload()
  await expect(phone.getByText('Séance terminée')).toBeVisible()
  await expect(phone.getByText(/Un nom sur le quai|Récupérer mes notes privées/)).toHaveCount(0)
  await room.getByRole('button', { name: 'Ouvrir la séance suivante' }).click()
  await expect(room.getByText('Interroger le témoin')).toBeVisible()
  await phone.close()
})

test('writes a case, keeps changes private until publication, and restores an edition', async ({ page }) => {
  await signUp(page)
  await page.goto('/stories/mine')
  await page.getByRole('link', { name: 'Atelier d’écriture' }).click()
  await page.getByLabel('Nouvelle enquête').fill('Les rails de minuit')
  await page.getByRole('button', { name: 'Commencer à écrire' }).click()
  await page.getByLabel('La vérité').fill('Le gardien de la gare a pris le train.')
  await page.getByRole('button', { name: 'Préparer une version' }).click()
  await page.getByRole('button', { name: 'Créer une version jouable' }).click()
  await page.getByRole('button', { name: 'Confirmer' }).click()
  await expect(page.getByRole('link', { name: /Préparer cette histoire/ })).toContainText('v1')
  await page.getByRole('button', { name: 'Point de départ' }).click()
  await page.getByLabel('Titre de l’enquête').fill('La dernière gare')
  await expect(page.getByText('Brouillon enregistré')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Titre de l’enquête')).toHaveValue('La dernière gare')
  await page.getByRole('button', { name: 'Préparer une version' }).click()
  await page.getByRole('button', { name: 'Lire la version 1' }).click()
  await expect(page.getByRole('dialog')).toContainText('Les rails de minuit')
  await expect(page.getByRole('dialog')).toContainText('Le gardien de la gare a pris le train.')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'La dernière gare' })).toBeVisible()
  await page.getByRole('button', { name: 'Restaurer dans le brouillon' }).click()
  await page.getByRole('button', { name: 'Confirmer' }).click()
  await expect(page.getByRole('heading', { name: 'Les rails de minuit' })).toBeVisible()
  await page.getByRole('button', { name: 'Créer une version jouable' }).click()
  await page.getByRole('button', { name: 'Confirmer' }).click()
  await expect(page.getByRole('link', { name: /Préparer cette histoire/ })).toContainText('v2')
  await page.getByRole('link', { name: /Préparer cette histoire/ }).click()
  await expect(page.getByText('Les rails de minuit').first()).toBeVisible()
  await page.goto('/stories/mine')
  await page.getByRole('link', { name: 'Les rails de minuit' }).click()
  await page.getByRole('button', { name: "Supprimer l'histoire" }).click()
  await expect(page.getByText(/Le brouillon, les versions et les séances/)).toBeVisible()
  const cleaned = page.waitForResponse(
    (r) => r.request().method() === 'DELETE' && r.url().includes('/storage/v1/object/story-packs'),
  )
  await page.getByRole('button', { name: 'Supprimer', exact: true }).click()
  await expect(page).toHaveURL(/\/stories\/mine$/)
  const response = await cleaned
  expect(response.ok()).toBe(true)
  expect(response.request().postDataJSON().prefixes).toHaveLength(2)
  await page.goto('/write')
  await expect(page.getByRole('button', { name: 'Commencer à écrire' })).toBeVisible()
  await expect(page.getByText('Les rails de minuit')).toHaveCount(0)
})

test('rejoins a remote board, recovers a redacted room, and keeps audio opt-in', async ({ page, browser }) => {
  test.setTimeout(75_000)
  const room = await openSession(page)
  const phone = await join(page, browser)
  const audio: string[] = []
  phone.on('request', (req) => {
    if (req.url().includes('/sons/')) audio.push(req.url())
  })
  await room.getByRole('button', { name: 'Commencer la séance' }).click()
  await phone.getByRole('button', { name: 'Tableau', exact: true }).click()
  await phone.getByRole('button', { name: 'Épingler une note' }).click()
  await phone.getByLabel('Titre de la note').fill('Qui a déplacé le phare ?')
  await phone.getByLabel('Détails à partager').fill('Une lumière dans les marais.')
  await phone.getByRole('button', { name: 'Vérifier avant l’envoi' }).click()
  await phone.getByRole('button', { name: 'Envoyer à tout le monde' }).click()
  await room.getByRole('button', { name: 'Tableau', exact: true }).click()
  await expect(room.getByText('Une lumière dans les marais.')).toBeVisible()
  await phone.context().setOffline(true)
  await room.getByRole('button', { name: 'Projection', exact: true }).click()
  await room.getByRole('button', { name: 'Créer un lien de projection' }).click()
  const url = await room.getByRole('link', { name: 'Afficher en grand' }).getAttribute('href')
  const display = await browser.newPage()
  await display.goto(url!)
  await expect(display.getByText('Qui a déplacé le phare ?')).toBeVisible()
  await room.getByLabel('Titre visible par les joueurs').fill('Quai de la gare')
  await room.getByRole('button', { name: 'Vérifier avant l’envoi' }).click()
  await room.getByRole('button', { name: 'Montrer à la table' }).click()
  await expect(display.getByText('Quai de la gare')).toBeVisible()
  await room.getByLabel('Pluie', { exact: true }).check()
  await room.getByRole('button', { name: 'Diffuser l’ambiance' }).click()
  await expect(display.getByText('Pluie', { exact: true })).toBeVisible()
  await room.getByRole('button', { name: 'Plans', exact: true }).click()
  await room.getByLabel('Nom public de la salle').fill('Le guichet')
  await room.getByLabel('Décris ce que les joueurs voient').fill('Trois portes de chêne')
  await room.getByRole('button', { name: 'Vérifier avant l’envoi' }).click()
  await room.getByRole('button', { name: 'Montrer à la table' }).click()
  await expect(display.getByText('Trois portes de chêne')).toBeVisible()
  await phone.context().setOffline(false)
  await expect(phone.getByText('Quai de la gare')).toBeVisible({ timeout: 10_000 })
  await expect(phone.getByText('Trois portes de chêne')).toBeVisible()
  expect(audio).toEqual([])
  await phone.getByRole('button', { name: 'Tester et activer le son' }).click()
  await expect.poll(() => audio.length).toBeGreaterThan(0)
  await phone.getByRole('button', { name: /Précharger les sons/ }).click()
  await expect(phone.getByRole('button', { name: 'Sons prêts' })).toBeVisible({ timeout: 15_000 })
  await phone.getByRole('button', { name: 'Couper le son ici' }).click()
  expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await phone.getByRole('button', { name: 'Désigner une case' }).click()
  await phone.getByLabel('Colonne', { exact: true }).fill('2')
  await phone.getByLabel('Ligne', { exact: true }).fill('3')
  const pointing = display.getByText('Un joueur désigne la colonne 2, ligne 3.')
  await expect(pointing).toHaveCount(0)
  await phone.getByRole('button', { name: 'Montrer du doigt' }).click()
  await expect(pointing).toBeVisible()
  await expect(display.getByRole('button', { name: 'Désigner une case' })).toHaveCount(0)
  await phone.setViewportSize({ width: 1280, height: 840 })
  await phone.getByRole('button', { name: 'Garder le tableau à côté' }).click()
  await phone.getByRole('button', { name: 'Fiche', exact: true }).click()
  const sheet = phone.getByRole('heading', { name: 'Caractéristiques', exact: true })
  const stats = phone.getByRole('table', { name: 'Caractéristiques' })
  const values = (await stats.locator('tbody tr').first().getByRole('cell').allTextContents()).map(Number)
  expect(values).toEqual([values[0], Math.floor(values[0] / 2), Math.floor(values[0] / 5)])
  const station = phone.getByRole('heading', { name: 'Le guichet', exact: true })
  await expect(station).toBeVisible()
  await expect(sheet).toBeVisible()
  expect((await sheet.boundingBox())!.x).toBeLessThan((await station.boundingBox())!.x)
  expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280)
  await phone.setViewportSize({ width: 320, height: 740 })
  await expect(sheet).toBeVisible()
  await expect(station).not.toBeVisible()
  await phone.getByRole('button', { name: 'Tableau', exact: true }).click()
  await expect(station).toBeVisible()
  expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await expect(pointing).toHaveCount(0, { timeout: 10_000 })
  await room.getByRole('button', { name: 'Projection', exact: true }).click()
  await room.getByRole('button', { name: 'Déconnecter l’écran' }).click()
  await room.getByRole('button', { name: 'Confirmer', exact: true }).click()
  await expect(display.getByText('Cet écran n’est plus relié à la table.')).toBeVisible()
  await display.close()
  await phone.close()
})

test('opens a private notebook without a network, persists physical rolls and imports once', async ({ page }) => {
  test.setTimeout(75_000)
  const room = await openSession(page)
  const url = await room.getByRole('link', { name: 'Télécharger pour ce soir' }).getAttribute('href')
  await page.goto(url!)
  const pass = 'locally locked test kit'
  await page.getByLabel('Phrase secrète').fill(pass)
  await page.getByRole('button', { name: 'Télécharger et vérifier' }).click()
  const offline = await page
    .getByRole('link', { name: 'Ouvrir le carnet hors ligne' })
    .getAttribute('href', { timeout: 10_000 })
  await page.context().setOffline(true)
  await page.goto(offline!)
  await page.getByLabel('Phrase secrète').fill('wrong passphrase')
  await page.getByRole('button', { name: 'Déverrouiller' }).click()
  await expect(page.getByRole('status')).toContainText('Vérifie')
  const unlock = async () => {
    await page.getByLabel('Phrase secrète').fill(pass)
    await page.getByRole('button', { name: 'Déverrouiller' }).click()
    await expect(page.getByLabel('Aller à la scène')).toBeVisible()
  }
  await unlock()
  await page.getByLabel('Aller à la scène').selectOption({ index: 1 })
  await expect(page.locator('#log li')).toHaveCount(1)
  await page.getByLabel('Note ou jet physique').fill('Écouter · 42')
  await page.getByRole('button', { name: 'Noter le jet' }).click()
  await expect(page.locator('#log li')).toHaveCount(2)
  await page.getByLabel('Note ou jet physique').fill('Une seconde lampe sur le quai')
  await page.getByRole('button', { name: 'Noter', exact: true }).click()
  await expect(page.locator('#log li')).toHaveCount(3)
  await page.reload()
  await expect(page.getByText('Une seconde lampe sur le quai', { exact: false })).toHaveCount(0)
  await unlock()
  await expect(page.locator('#log li')).toHaveCount(3)
  await page.context().setOffline(false)
  await page.getByRole('link', { name: 'Comparer en ligne' }).click()
  await page.getByLabel('Phrase secrète').fill(pass)
  await page.getByRole('button', { name: 'Lire les notes de l’appareil' }).click()
  await expect(page.getByText(/Écouter · 42/)).toBeVisible()
  await page.getByLabel('J’ai comparé les deux versions').check()
  await page.getByRole('button', { name: 'Importer les notes' }).click()
  await expect(page.getByText('Notes importées')).toBeVisible()
  await expect(page.getByText(/Une seconde lampe sur le quai/)).toHaveCount(1)
  await page.getByRole('button', { name: 'Effacer la copie locale' }).click()
  await page.getByRole('button', { name: 'Effacer aussi les notes locales' }).click()
  await expect(page.getByRole('button', { name: 'Télécharger et vérifier' })).toBeVisible()
  await page.goto(offline!)
  await expect(page.getByRole('status')).toContainText('Copie absente')
})

test('reviews an evening, shares one frozen recap, then attaches the game and schedules the group', async ({
  page,
  browser,
}) => {
  test.setTimeout(75_000)
  const room = await openSession(page)
  const phone = await join(page, browser)
  await room.getByRole('button', { name: 'Commencer la séance' }).click()
  await room.getByRole('button', { name: 'Fin de séance' }).click()
  await room.getByLabel(/Pistes à reprendre/).fill('Secret du gardien')
  await room.getByRole('button', { name: 'Terminer la séance' }).click()
  await room.getByRole('button', { name: 'Confirmer la clôture' }).click()
  await room.getByRole('link', { name: 'Revoir la séance' }).click()
  await expect(page.getByLabel('Résumé privé')).toHaveValue(/Secret du gardien/)
  await expect(page.getByLabel('Résumé du groupe')).toHaveValue('')
  await page.getByLabel('Résumé du groupe').fill('La gare était déserte.')
  await page.getByRole('button', { name: 'Enregistrer les résumés' }).click()
  await page.getByRole('button', { name: 'Aperçu pour les joueurs' }).click()
  await page.getByRole('button', { name: 'Approuver cette version' }).click()
  await page.getByRole('button', { name: 'Créer un lien temporaire' }).click()
  await page.getByRole('button', { name: 'Confirmer', exact: true }).click()
  const url = await page.getByRole('link', { name: /Lire jusqu’au/ }).getAttribute('href')
  await phone.goto(url!)
  await expect(phone.getByText('La gare était déserte.')).toBeVisible()
  await expect(phone.getByText('Secret du gardien')).toHaveCount(0)
  await page.getByRole('button', { name: 'Révoquer le lien' }).click()
  await expect(page.getByRole('link', { name: /Lire jusqu’au/ })).toHaveCount(0)
  await phone.reload()
  await expect(phone.getByText(/plus disponible/)).toBeVisible()
  await page.getByRole('link', { name: 'Préparer la suite' }).click()
  await page.getByLabel('Titre de la campagne').fill('Les dernières lumières')
  await page.getByLabel('Nom du groupe').fill('Les amis du mercredi')
  await page.getByRole('button', { name: 'Créer la campagne' }).click()
  await page.getByLabel('Associer une partie').selectOption({ index: 1 })
  await page.getByRole('button', { name: 'Associer cet historique' }).click()
  await page.getByRole('button', { name: 'Groupe', exact: true }).click()
  await page.getByLabel('Pseudonyme du joueur').fill('Morgan')
  await page.getByLabel('Fiche à associer').selectOption({ index: 1 })
  await page.getByRole('button', { name: 'Ajouter au groupe' }).click()
  await expect(page.getByText(/· Morgan/)).toBeVisible()
  await page.getByRole('button', { name: 'Calendrier' }).click()
  await page.getByRole('button', { name: 'Planifier une séance' }).click()
  await page.getByLabel('Titre de l’invitation').fill('Mercredi au club')
  await page.getByLabel('Date proposée 1').fill('2030-05-15T20:00')
  await page.getByRole('button', { name: 'Proposer ces dates' }).click()
  const meeting = await page.getByRole('link', { name: 'Voir comme invité' }).getAttribute('href')
  await phone.goto(meeting!)
  await phone.getByLabel('Ton prénom ou pseudonyme').fill('Morgan')
  await phone.getByRole('checkbox').check()
  await phone.getByRole('button', { name: 'Enregistrer mes disponibilités' }).click()
  await expect(phone.getByText(/Réponse enregistrée/)).toBeVisible()
  await page.getByRole('button', { name: 'Actualiser' }).click()
  await expect(page.getByText('Morgan', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Retenir cette date' }).click()
  await expect(page.getByRole('button', { name: /Télécharger le calendrier/ })).toBeVisible()
  await phone.reload()
  const download = phone.waitForEvent('download')
  await phone.getByRole('button', { name: /Télécharger le calendrier/ }).click()
  expect((await download).suggestedFilename()).toBe('grimoire.ics')
  await phone.close()
})

test('keeps curated discovery available while community submissions are closed', async ({ page, browser }) => {
  await signUp(page)
  await page.goto('/community')
  await expect(page.getByText(/Les soumissions communautaires sont fermées/)).toBeVisible()
  await page.getByRole('combobox', { name: 'Langue', exact: true }).selectOption('en')
  await expect(page.locator('article').getByRole('heading', { name: /The Silent Light/i })).toBeVisible()
  await page.getByLabel('Thèmes à éviter').fill('drowning')
  await page.getByRole('button', { name: 'Effacer', exact: true }).click()
  await page.getByRole('combobox', { name: 'Ambiance', exact: true }).selectOption('folk')
  await page.getByRole('link', { name: 'Préparer cette histoire' }).first().click()
  await expect(page).toHaveURL(/first-game\?story=/)
  await page.goBack()
  await page.getByRole('button', { name: 'Mes soumissions' }).click()
  await expect(page.getByText(/Tes versions restent privées/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Modération' })).toHaveCount(0)
  if (process.env.GRIMOIRE_LOCAL_CATALOG_E2E === '1') await localCatalog(page, browser)
})

test('keeps new media private through upload and exports a portable credited edition', async ({ page }) => {
  await signUp(page)
  await page.goto('/write')
  await page.getByLabel('Nouvelle enquête').fill('Le billet')
  await page.getByRole('button', { name: 'Commencer à écrire' }).click()
  await page.getByRole('button', { name: /Documents/ }).click()
  await page.getByRole('button', { name: 'Ajouter un document' }).click()
  await page.getByLabel('Crédit du document').fill('A. Martin')
  const upload = page.getByLabel('Ajouter une image au brouillon')
  await expect(upload).toBeEnabled()
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 40
    canvas.getContext('2d')!.fillRect(5, 5, 20, 20)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await upload.setInputFiles({
    name: 'original-private-name.png',
    mimeType: 'image/png',
    buffer: Buffer.from(image, 'base64'),
  })
  await page.getByLabel('Image à joindre').selectOption({ index: 1 })
  await expect(page.getByRole('img', { name: 'Lettre' })).toBeVisible()
  await expect(page.getByText('Brouillon enregistré')).toBeVisible()
  await page.getByRole('button', { name: 'Préparer une version' }).click()
  await page.getByRole('button', { name: 'Créer une version jouable' }).click()
  await page.getByRole('button', { name: 'Confirmer' }).click()
  await expect(page.getByRole('link', { name: /Préparer cette histoire/ })).toContainText('v1')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exporter le pack' }).click()
  const files = unzipSync(await readFile(await (await download).path()))
  const story = JSON.parse(strFromU8(files['story.json']))
  expect(files[story.handouts[0].image].length).toBeGreaterThan(10)
  expect(Object.keys(files).join(' ')).not.toContain('private-name')
  const origin = JSON.parse(strFromU8(files['grimoire-provenance.json']))
  expect(origin).toEqual({
    format: 'grimoire-provenance/1',
    origin: 'original',
    documents: [{ handout: story.handouts[0].id, credit: 'A. Martin' }],
  })
  await page.getByRole('link', { name: /Préparer cette histoire/ }).click()
  await page.getByRole('button', { name: 'Préparer cette histoire' }).click()
  await page.getByRole('button', { name: 'Lancer la partie' }).click()
  await page.getByRole('button', { name: 'Commencer la partie' }).click()
  await page.frameLocator('iframe[title="Partie"]').getByRole('button', { name: 'Séance', exact: true }).click()
  const kit = await page.getByRole('link', { name: 'Télécharger pour ce soir' }).getAttribute('href')
  await page.goto(kit!)
  await page.getByRole('checkbox', { name: /images\// }).check()
  const filesUrl = /\/storage\/v1\/object\/.*\/images\//
  await page.route(filesUrl, (r) =>
    r.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"missing"}' }),
  )
  await page.getByLabel('Phrase secrète').fill('Missing picture test')
  await page.getByRole('button', { name: 'Télécharger et vérifier' }).click()
  await expect(page.getByText('Une image est absente. La copie n’a pas été créée.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Ouvrir le carnet hors ligne' })).toHaveCount(0)
  await page.unroute(filesUrl)
  await page.getByLabel('Phrase secrète').fill('Second attempt with original')
  await page.getByRole('button', { name: 'Télécharger et vérifier' }).click()
  await expect(page.getByRole('link', { name: 'Ouvrir le carnet hors ligne' })).toBeVisible()
})

test('a rotated lobby link lets the same phone recover its approved place', async ({ page, browser }) => {
  test.setTimeout(60_000)
  const room = await openSession(page)
  const phone = await join(page, browser)
  const old = await room.locator('code').innerText()
  const rotate = room.getByRole('button', { name: 'Renouveler le lien' })
  await rotate.click()
  await rotate.click()
  await expect(room.locator('code')).not.toHaveText(old)
  await expect(phone.getByText(/Ce lien ou cette place/)).toBeVisible()
  await phone.goto(await room.locator('code').innerText())
  await phone.getByRole('button', { name: 'Reprendre ma place sur cet appareil' }).click()
  await expect(phone.getByText('Prêt · annuler')).toBeVisible()
  await expect(room.getByRole('button', { name: 'Accepter' })).toHaveCount(0)
  await phone.close()
})

test('rejects low storage and locks an open notebook across sign-out and a different Keeper', async ({ page }) => {
  test.setTimeout(60_000)
  const room = await openSession(page)
  const url = await room.getByRole('link', { name: 'Télécharger pour ce soir' }).getAttribute('href')
  await page.goto(url!)
  const pass = 'private device notebook'
  await page.evaluate(() =>
    Object.defineProperty(navigator.storage, 'estimate', {
      configurable: true,
      value: async () => ({ quota: 50, usage: 25 }),
    }),
  )
  await page.getByLabel('Phrase secrète').fill(pass)
  await page.getByRole('button', { name: 'Télécharger et vérifier' }).click()
  await expect(page.getByText(/Espace insuffisant/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Ouvrir le carnet hors ligne' })).toHaveCount(0)
  await page.reload()
  await page.getByLabel('Phrase secrète').fill(pass)
  await page.getByRole('button', { name: 'Télécharger et vérifier' }).click()
  const offline = await page.getByRole('link', { name: 'Ouvrir le carnet hors ligne' }).getAttribute('href')
  const notebook = await page.context().newPage()
  await notebook.goto(offline!)
  await notebook.getByLabel('Phrase secrète').fill(pass)
  await notebook.getByRole('button', { name: 'Déverrouiller' }).click()
  await expect(notebook.getByLabel('Aller à la scène')).toBeVisible()
  await notebook.getByLabel('Note ou jet physique').fill('Ne pas laisser sur cet appareil')
  await notebook.getByRole('button', { name: 'Noter', exact: true }).click()
  await expect(notebook.locator('#log li')).toHaveCount(1)
  await page.getByRole('button', { name: 'Compte', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Se déconnecter' }).click()
  await expect(notebook.getByLabel('Aller à la scène')).toBeHidden()
  await expect(notebook.locator('#log li')).toHaveCount(0)
  await expect
    .poll(() =>
      notebook.evaluate(
        async () => (await indexedDB.databases()).filter((db) => db.name?.startsWith('grimoire-field-')).length,
      ),
    )
    .toBe(0)
  await signUp(page, 'Second Keeper')
  await notebook.reload()
  await expect(notebook.getByRole('status')).toContainText('Copie absente')
  await notebook.close()
})

test('keeps a failed save through refresh and compares it with a concurrent edit', async ({ page }) => {
  await signUp(page)
  await page.goto('/write')
  await page.getByLabel('Nouvelle enquête').fill('La gare abandonnée')
  await page.getByRole('button', { name: 'Commencer à écrire' }).click()
  const truth = page.getByLabel('La vérité')
  await expect(truth).toBeVisible()
  const other = await page.context().newPage()
  await other.goto(page.url())
  await other.getByLabel('La vérité').fill('Une autre version du témoin')
  await expect(other.getByText('Brouillon enregistré')).toBeVisible()
  const rpc = '**/rest/v1/rpc/workshop'
  await page.route(rpc, (route) =>
    route.fulfill({ status: 400, contentType: 'application/json', body: '{"message":"interrupted"}' }),
  )
  await truth.fill('Les roues ne tournent plus.')
  await expect(page.getByText(/Enregistrement interrompu/)).toBeVisible()
  await page.getByRole('button', { name: 'Conserver dans cet onglet' }).click()
  await expect(page.getByText(/Copie gardée/)).toBeVisible()
  await page.unroute(rpc)
  page.once('dialog', (dialog) => dialog.accept())
  await page.reload()
  await expect(page.getByText('Copie récupérée dans cet onglet')).toBeVisible()
  await expect(page.locator('pre').last()).toContainText('Une autre version du témoin')
  await expect(truth).toHaveValue('Les roues ne tournent plus.')
  await other.getByLabel('La vérité').fill('Le témoin est parti.')
  await expect(other.getByText('Brouillon enregistré')).toBeVisible()
  await page.getByRole('button', { name: 'Remplacer par ma version' }).click()
  await expect(page.getByText('Un autre appareil a enregistré des changements')).toBeVisible()
  await expect(page.locator('pre').last()).toContainText('Le témoin est parti.')
  await page.getByRole('button', { name: 'Remplacer par ma version' }).click()
  await expect(page.getByText('Brouillon enregistré')).toBeVisible()
  await page.reload()
  await expect(truth).toHaveValue('Les roues ne tournent plus.')
  expect(
    await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('grimoire-recovery-'))),
  ).toEqual([])
  await other.close()
})

test('keeps canvas handouts readable after removing image metadata', async ({ page }) => {
  for (const type of ['image/png', 'image/jpeg', 'image/webp']) {
    const base64 = await page.evaluate((mime) => {
      const canvas = document.createElement('canvas')
      canvas.width = 110
      canvas.height = 83
      const context = canvas.getContext('2d')!
      context.fillStyle = '#ff0000'
      context.fillRect(20, 15, 80, 40)
      return canvas.toDataURL(mime).split(',')[1]
    }, type)
    const clean = await cleanPicture(new Uint8Array(Buffer.from(base64, 'base64')), type).arrayBuffer()
    const result = await page.evaluate(
      async (data) => {
        const bitmap = await createImageBitmap(
          new Blob([new Uint8Array(data)], { type: 'application/octet-stream' }),
        )
        const context = document.createElement('canvas').getContext('2d')!
        context.drawImage(bitmap, 0, 0)
        const pixel = context.getImageData(40, 25, 1, 1).data
        return { w: bitmap.width, h: bitmap.height, red: pixel[0] > 240 && pixel[1] < 10 && pixel[2] < 10 }
      },
      Array.from(new Uint8Array(clean)),
    )
    expect(result).toEqual({ w: 110, h: 83, red: true })
  }
})

test('takes the last train from a failed rehearsal to a private phone handout and a clean group recap', async ({
  page,
  browser,
}) => {
  test.setTimeout(75_000)
  await signUp(page)
  await page.goto('/write')
  await page.getByRole('button', { name: 'Ouvrir mon exemplaire' }).click()
  await page.getByRole('button', { name: /Le chemin des indices/ }).click()
  await expect(page.getByRole('group', { name: 'Carte de l’enquête' }).getByRole('link')).toHaveCount(9)
  await page.getByRole('button', { name: 'Essayer un parcours' }).click()
  await page.getByRole('button', { name: 'Simuler un échec' }).click()
  await expect(page.getByText(/Au bruit du verre brisé/)).toBeVisible()
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Découvrir', exact: true }).first().click()
  await expect(page.getByText(/Fin atteinte/)).toHaveCount(2)
  await page.getByRole('button', { name: /Lire et répéter/ }).click()
  await page.getByLabel('Texte à vérifier').selectOption({ index: 1 })
  const phonePreview = page.locator('article').filter({ hasText: 'Imprimer ce texte seul' })
  await expect(phonePreview).toContainText('Valable demain seulement')
  await expect(phonePreview).not.toContainText('Jeanne')
  await expect(phonePreview.locator('[data-template="letter"]')).toContainText('Valable demain seulement')
  const [printed] = await Promise.all([
    page.waitForEvent('popup'),
    phonePreview.getByRole('button', { name: 'Imprimer ce texte seul' }).click(),
  ])
  await expect(printed.locator('main[data-template="letter"]')).toContainText('Valable demain seulement')
  await expect(printed.locator('body')).not.toContainText('Jeanne')
  await expect(printed.locator('body')).not.toContainText('en rêve')
  await printed.close()
  await page.getByLabel('Destinataire').selectOption('seat')
  await page.getByLabel('Texte à vérifier').selectOption('r-relative')
  await expect(phonePreview).toContainText('Tu as déjà emprunté cette ligne en rêve.')
  await page.getByRole('button', { name: 'Témoins et lieux' }).click()
  await page.evaluate(() =>
    localStorage.setItem(
      'grimoire-map-app',
      JSON.stringify({
        v: 1,
        kind: 'building',
        title: 'Private name',
        cols: 6,
        rows: 6,
        ground: ['..s...', '.....#', '......', '......', '......', '~~~~~~'],
        secret: ['x     '],
        items: [],
        labels: [{ x: 1, y: 1, text: 'Keeper access hatch', secret: true }],
      }),
    ),
  )
  await page.getByRole('button', { name: 'Remplacer le plan des joueurs' }).click()
  await page.getByLabel('Nom public de la salle').fill('Le guichet')
  await page.getByLabel('Décris ce que les joueurs voient').fill('Une clef de cuivre')
  await page.getByRole('button', { name: 'Aperçu joueur', exact: true }).click()
  await page.getByRole('button', { name: 'Garder cet extrait dans le brouillon' }).click()
  await page.evaluate(() => localStorage.removeItem('grimoire-map-app'))
  await page.getByRole('button', { name: 'Préparer une version' }).click()
  await page.getByRole('button', { name: 'Créer une version jouable' }).click()
  await page.getByRole('button', { name: 'Confirmer' }).click()
  await expect(page.getByRole('link', { name: 'Mes soumissions' })).toHaveCount(0)
  await page.getByRole('link', { name: /Préparer cette histoire/ }).click()
  await page.getByRole('button', { name: 'Préparer cette histoire' }).click()
  await page.getByRole('button', { name: 'Lancer la partie' }).click()
  await page.getByRole('button', { name: 'Commencer la partie' }).click()
  await page.frameLocator('iframe[title="Partie"]').getByRole('button', { name: 'Séance', exact: true }).click()
  const room = page.getByRole('dialog')
  await room.getByRole('button', { name: 'Ouvrir l’accueil' }).click()
  const phone = await join(page, browser)
  await room.getByRole('button', { name: 'Commencer la séance' }).click()
  await room.getByRole('button', { name: 'Indices', exact: true }).click()
  const first = room.getByRole('article').filter({ hasText: 'Nos noms figurent sur le billet' })
  await expect(first).toContainText('Disponible')
  await first.getByRole('button', { name: 'Marquer comme découvert' }).click()
  await expect(first).toContainText('Découvert')
  await room.getByRole('button', { name: 'Messages' }).click()
  await room.getByLabel('Destinataire').selectOption({ index: 1 })
  await room.getByLabel('Documents', { exact: true }).selectOption('ticket')
  await room.getByRole('button', { name: 'Vérifier avant l’envoi' }).click()
  await room.getByRole('button', { name: 'Envoyer en privé' }).click()
  await expect(phone.locator('[data-template="letter"]')).toContainText('Valable demain seulement')
  await expect(phone.locator('body')).not.toContainText('Jeanne')
  await room.getByRole('button', { name: 'Plans', exact: true }).click()
  await room.getByLabel('Plan à utiliser').selectOption({ index: 1 })
  await expect(room.getByLabel('Décris ce que les joueurs voient')).toHaveValue('Une clef de cuivre')
  await room.getByRole('button', { name: 'Vérifier avant l’envoi' }).click()
  await phone.getByRole('button', { name: 'Tableau', exact: true }).click()
  await expect(phone.getByText('Une clef de cuivre')).toHaveCount(0)
  await room.getByRole('button', { name: 'Montrer à la table' }).click()
  await expect(phone.getByText('Une clef de cuivre')).toBeVisible()
  await expect(phone.locator('body')).not.toContainText('Keeper access hatch')
  const map = phone.getByRole('img', { name: 'Le guichet' })
  await expect(map.locator('g')).toHaveCount(25)
  await expect(map.locator('g rect').nth(0)).toHaveAttribute('fill', 'transparent')
  await expect(map.locator('g rect').nth(2)).toHaveAttribute('fill', '#4d4036')
  await room.getByRole('button', { name: 'Fin de séance' }).click()
  await expect(room.getByText(/Indices à découvrir/)).toContainText('4')
  await room.getByRole('button', { name: 'Terminer la séance' }).click()
  await room.getByRole('button', { name: 'Confirmer la clôture' }).click()
  await room.getByRole('link', { name: 'Revoir la séance' }).click()
  await expect(page.getByLabel('Résumé privé')).toHaveValue(/Valable demain seulement/)
  await expect(page.getByLabel('Résumé du groupe')).toHaveValue('')
  await phone.close()
})

if (process.env.VITE_DISCORD_BRIDGE_ENABLED === 'true' && process.env.GRIMOIRE_LOCAL_BRIDGE_E2E === '1') {
  test('confirms the channel, message and consent before using a local Discord double', async ({ page }) => {
    expect(new URL(process.env.SUPABASE_URL!).hostname).toBe('127.0.0.1')
    const { createServer } = await import('node:http')
    const posts: string[] = []
    const server = createServer((req, res) => {
      res.setHeader('content-type', 'application/json')
      if (req.method === 'GET') {
        res.end(JSON.stringify({ channel_id: '222222222222222222', type: 1 }))
        return
      }
      let raw = ''
      req.on('data', (part) => {
        raw += part
      })
      req.on('end', () => {
        posts.push(JSON.parse(raw).content)
        res.end(JSON.stringify({ id: '1' }))
      })
    })
    await new Promise<void>((ok, fail) => server.on('error', fail).listen(4011, '0.0.0.0', ok))
    try {
      const room = await openSession(page)
      const code = (await room.locator('code').innerText()).split('/').at(-1)
      await room.getByRole('button', { name: 'Discord', exact: true }).click()
      await room
        .getByLabel('URL privée du webhook')
        .fill('https://discord.com/api/webhooks/111111111111111111/' + 'fake'.repeat(16))
      const bind = room.getByRole('button', { name: 'Vérifier le salon sans envoyer' })
      await expect(bind).toBeDisabled()
      await room.getByLabel(/Je suis autorisé/).check()
      await bind.click()
      await expect(room.getByText('Grimoire · Essai du salon.')).toBeVisible()
      expect(posts).toHaveLength(0)
      const send = room.getByRole('button', { name: 'Envoyer dans le salon' })
      const confirm = room.getByLabel('Je confirme ce texte et ce salon.')
      await expect(send).toBeDisabled()
      await confirm.check()
      await send.click()
      const allow = room.getByRole('checkbox', { name: 'Invitation au salon d’accueil' })
      await expect(allow).not.toBeChecked()
      await allow.click()
      await expect(allow).toBeChecked()
      await expect(room.getByText(/Grimoire · Rejoindre la séance/)).toContainText(code!)
      expect(posts).toEqual(['Grimoire · Essai du salon.'])
      await expect(send).toBeDisabled()
      await confirm.check()
      await send.click()
      await expect.poll(() => posts.length).toBe(2)
      expect(posts[1]).toContain('/join/' + code)
      await room.getByRole('button', { name: /Déconnecter et supprimer/ }).click()
      await expect(bind).toBeVisible()
    } finally {
      server.closeAllConnections()
      await new Promise<void>((ok) => server.close(() => ok()))
    }
  })
}

test('carries a wound forward, records recovery and allows an audited skill correction', async ({
  page,
  browser,
}) => {
  test.setTimeout(75_000)
  const room = await openSession(page)
  const phone = await join(page, browser)
  await room.getByRole('button', { name: 'Commencer la séance' }).click()
  await room.getByRole('button', { name: 'Fin de séance' }).click()
  await room.getByRole('button', { name: 'Terminer la séance' }).click()
  await room.getByRole('button', { name: 'Confirmer la clôture' }).click()
  await room.getByRole('link', { name: 'Revoir la séance' }).click()
  await phone.close()
  const development = () => page.getByRole('button', { name: 'Progression', exact: true }).click()
  const change = async (kind: string) => page.getByLabel('Type de progression').selectOption(kind)
  const approve = async () => {
    await page.getByRole('button', { name: 'Vérifier la progression' }).click()
    await page.getByRole('button', { name: 'Appliquer à la fiche' }).click()
    await expect(page.getByRole('button', { name: 'Appliquer à la fiche' })).toHaveCount(0)
  }
  await development()
  await change('wound')
  await page.getByLabel('À inscrire dans l’historique').fill('Main brûlée')
  await approve()
  await page.reload()
  await development()
  await expect(page.getByRole('listitem').filter({ hasText: 'Main brûlée' })).toHaveCount(1)
  await change('recovery')
  await page.getByLabel('Blessure guérie').selectOption({ index: 1 })
  await approve()
  await expect(page.getByRole('listitem').filter({ hasText: 'Main brûlée' })).toHaveCount(0)
  await change('skill')
  await page.getByRole('combobox', { name: 'Compétence', exact: true }).selectOption({ index: 1 })
  await page.getByLabel('Nouvelle valeur').fill('74')
  await approve()
  const latest = page.getByRole('article').first()
  await expect(latest).toContainText('Compétence')
  await latest.getByText('Avant et après').click()
  await expect(latest.getByText(/· 74/)).toBeVisible()
  await latest.getByRole('button', { name: 'Corriger ce changement' }).click()
  await latest.getByLabel('Motif de la correction').fill('Erreur de compétence')
  await latest.getByRole('button', { name: 'Enregistrer la correction' }).click()
  await expect(page.getByText('Changement corrigé')).toBeVisible()
  await expect(page.getByRole('heading', { name: /Erreur de compétence/ })).toBeVisible()
})

test('keeps a private delivery out of a second phone while both edit a shared hypothesis', async ({
  page,
  browser,
}) => {
  test.setTimeout(75_000)
  const room = await openSession(page)
  const first = await join(page, browser)
  const second = await join(page, browser, 'Kris', 2)
  const delivered: Promise<string>[] = []
  second.on('response', (response) => {
    if (response.url().includes('/rest/v1/rpc/')) delivered.push(response.text().catch(() => ''))
  })
  await room.getByRole('button', { name: 'Sur papier', exact: true }).first().click()
  await expect(room.getByRole('button', { name: 'Libérer la place' })).toHaveCount(3)
  await room.getByRole('button', { name: 'Commencer la séance' }).click()
  await room.getByRole('button', { name: 'Messages' }).click()
  const send = async (group: boolean, text: string) => {
    const recipient = room.getByLabel('Destinataire')
    const value = group ? 'all' : await recipient.getByRole('option', { name: /Morgan/ }).getAttribute('value')
    await recipient.selectOption(value!)
    await room.getByLabel('Titre du message').fill('Le billet')
    await room.getByLabel('Texte à montrer').fill(text)
    await room.getByRole('button', { name: 'Vérifier avant l’envoi' }).click()
    await room.getByRole('button', { name: group ? 'Envoyer à tout le monde' : 'Envoyer en privé' }).click()
  }
  await send(false, 'PRIVE-7481')
  await expect(first.getByText('PRIVE-7481')).toBeVisible()
  await send(true, 'PUBLIC-3707')
  for (const phone of [first, second]) {
    await expect(phone.getByText('PUBLIC-3707')).toHaveCount(1)
    await phone.getByRole('button', { name: 'Tableau', exact: true }).click()
  }
  const post = async (phone: Page) => {
    await phone.getByRole('button', { name: 'Vérifier avant l’envoi' }).click()
    await phone.getByRole('button', { name: 'Envoyer à tout le monde' }).click()
  }
  await first.getByRole('button', { name: 'Épingler une note' }).click()
  await first.getByLabel('Titre de la note').fill('Le retour')
  await first.getByLabel('Détails à partager').fill('Un aller simple.')
  await post(first)
  for (const phone of [first, second]) {
    const card = phone.getByRole('article').filter({ hasText: 'Un aller simple.' })
    await card.getByRole('button', { name: 'Modifier' }).click()
  }
  await second.getByLabel('Détails à partager').fill('Ou un aller-retour ?')
  await first.getByLabel('Détails à partager').fill('La date change.')
  await post(first)
  await expect(second.getByRole('alert')).toContainText('La date change.')
  await expect(second.getByLabel('Détails à partager')).toHaveValue('Ou un aller-retour ?')
  await second.getByRole('button', { name: 'Charger la version distante' }).click()
  await second.getByLabel('Détails à partager').fill('La date change. Ou un aller-retour ?')
  await post(second)
  await expect(first.getByText('La date change. Ou un aller-retour ?')).toBeVisible()
  await second.getByRole('button', { name: /Messages/ }).click()
  await expect(second.getByText('PUBLIC-3707')).toHaveCount(1)
  await expect(second.getByText('PRIVE-7481')).toHaveCount(0)
  const payloads = (await Promise.all(delivered)).join(' ')
  expect(payloads).toContain('PUBLIC-3707')
  expect(payloads).not.toContain('PRIVE-7481')
  await first.close()
  await second.close()
})

import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { expect, test, type Page } from '@playwright/test'
import { signUp } from './helpers.ts'

// The writing desk: from the Atelier to a playable version.

async function startWriting(page: Page, title: string) {
  await page.goto('/stories/mine')
  await page.getByRole('button', { name: 'Nouvelle histoire' }).click()
  await page.getByRole('button', { name: 'Écrire moi-même' }).click()
  await page.getByRole('textbox', { name: 'Titre de l’enquête' }).fill(title)
  await page.getByRole('button', { name: 'Commencer à écrire' }).click()
  await expect(page).toHaveURL(/\/write\//)
}

test('writes a case, keeps changes private until publication, and restores an edition', async ({ page }) => {
  await signUp(page)
  await startWriting(page, 'Les rails de minuit')
  await page.getByLabel('La vérité').fill('Le gardien de la gare a pris le train.')
  await page.getByRole('button', { name: 'Préparer une version' }).click()
  await page.getByRole('button', { name: 'Créer une version jouable' }).click()
  await page.getByRole('button', { name: 'Confirmer' }).click()
  await expect(page.getByRole('link', { name: /Jouer cette histoire/ })).toContainText('v1')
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
  await expect(page.getByRole('link', { name: /Jouer cette histoire/ })).toContainText('v2')
  await page.getByRole('link', { name: /Jouer cette histoire/ }).click()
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
  await page.goto('/stories/mine')
  await expect(page.getByRole('button', { name: 'Nouvelle histoire' }).first()).toBeVisible()
  await expect(page.getByText('Les rails de minuit')).toHaveCount(0)
})

test('keeps new media private through upload and exports a portable credited edition', async ({ page }) => {
  await signUp(page)
  await startWriting(page, 'Le billet')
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
  await expect(page.getByRole('link', { name: /Jouer cette histoire/ })).toContainText('v1')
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
})

test('keeps a failed save through refresh and compares it with a concurrent edit', async ({ page }) => {
  await signUp(page)
  await startWriting(page, 'La gare abandonnée')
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

test('A clue edited only in the investigation graph reaches the keeper’s guide, with the scene’s roll ready to ask', async ({ page }) => {
  await signUp(page)
  await page.goto('/stories/mine')
  await page.getByRole('button', { name: 'Nouvelle histoire' }).click()
  await page.getByRole('button', { name: 'Écrire moi-même' }).click()
  await page.getByRole('button', { name: 'Ouvrir un exemple à modifier' }).click()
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
  await page.getByRole('link', { name: /Jouer cette histoire/ }).click()
  await page.getByLabel(/Eleanor Whitcomb/).check()
  await page.getByRole('button', { name: 'Lancer la partie' }).click()
  const game = page.frameLocator('iframe[title="Partie"]')
  await game.getByRole('button', { name: 'Guide du gardien' }).click()
  const guide = page.getByRole('dialog', { name: 'Guide du gardien' })
  await guide.getByRole('combobox', { name: 'Rechercher dans la partie' }).fill('écrit au charbon')
  await guide.getByRole('listbox').getByRole('option').first().click()
  await expect(guide).toContainText(sentence)
  await page.keyboard.press('Escape')

  // The scene's roll opens the request, filled in; nothing is sent before the keeper asks.
  await game.getByRole('button', { name: /Demander le jet.*extrême.*2 dés bonus/ }).click()
  const table = page.getByRole('dialog', { name: 'Joueurs à la table' })
  await expect(table.getByRole('combobox', { name: 'Difficulté' })).toHaveValue('5')
  await expect(table.getByText('2 dés bonus')).toBeVisible()
  await expect(table.getByLabel(/Eleanor/)).toBeChecked()
  await expect(table.getByText('En attente du joueur')).toHaveCount(0)
  await table.getByRole('button', { name: 'Demander le jet' }).click()
  await expect(table.getByText('En attente du joueur')).toBeVisible()
})

import { expect, test } from '@playwright/test'
import { signUp, startGame } from './helpers.ts'

// Starting a game from a story's page, the guide, saves in two tabs, campaigns.

test('one launch: ready-made investigators, notes kept for later, found again in the guide', async ({ page }) => {
  await signUp(page)
  await page.goto('/stories?lang=en')
  await page.getByRole('link', { name: 'The Silent Light' }).click()
  await page.getByLabel(/Eleanor Whitcomb/).check()
  await page.getByText('Mes notes de préparation (facultatif)').click()
  await page.getByRole('textbox', { name: 'Mes notes de préparation' }).fill('Parler bas dès le port')
  await page.getByRole('button', { name: 'Garder pour plus tard' }).click()
  await expect(page.getByText(/Tu retrouveras ce groupe/)).toBeVisible()
  await page.goto('/')
  await page.getByRole('link', { name: 'The Silent Light' }).click()
  await expect(page.getByLabel(/Eleanor Whitcomb/)).toBeChecked()

  // The server starts the game but its answer is lost: trying again opens the same game.
  const launch = '**/rest/v1/rpc/start_prepared_game'
  let created = ''
  await page.route(launch, async (route) => {
    created = await (await route.fetch()).json()
    await route.fulfill({ status: 503, json: { message: 'lost reply' } })
  })
  await page.getByRole('button', { name: 'Lancer la partie' }).click()
  await expect(page.getByText('Lancement interrompu. Réessaie.')).toBeVisible()
  await page.unroute(launch)
  await page.getByRole('button', { name: 'Lancer la partie' }).click()
  await expect(page).toHaveURL(`/games/${created}`)
  const game = page.frameLocator('iframe[title="Partie"]')
  await expect(game.locator('#invView .nm')).toHaveText('Eleanor Whitcomb')
  await game.getByRole('button', { name: 'Guide du gardien' }).click()
  await expect(page.getByRole('dialog', { name: 'Guide du gardien' }).getByText('Parler bas dès le port')).toBeVisible()
})

test('a campaign gathers games and keeps their recaps', async ({ page }) => {
  await startGame(page)
  await page.goto('/campaigns')
  await page.getByRole('textbox', { name: 'Nom de la nouvelle campagne' }).fill('L’hiver sans fin')
  await page.getByRole('button', { name: 'Créer', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'L’hiver sans fin' })).toBeVisible()
  await page.getByRole('combobox', { name: 'Ajouter une partie' }).selectOption({ index: 1 })
  await expect(page.getByRole('heading', { name: 'The Silent Light' })).toBeVisible()
  await page.getByLabel('Résumé pour le groupe').fill('Ils ont rallumé la lampe.')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('button', { name: 'Copier le résumé' })).toBeVisible()
  await page.getByRole('button', { name: 'Marquer comme terminée' }).click()
  await expect(page.getByRole('button', { name: 'Rouvrir la partie' })).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Résumé pour le groupe')).toHaveValue('Ils ont rallumé la lampe.')
  await page.goto('/')
  await expect(page.getByRole('link', { name: /Reprendre la partie/ })).toHaveCount(0)
})

test('a failed save can be retried without replacing the scene committed in another tab', async ({
  page,
}) => {
  const saves = '**/rest/v1/rpc/save_game_state**'
  const next = '#scene .scene-foot .btn.prim[data-go]'
  const frame = 'iframe[title="Partie"]'
  await page.route(saves, (route) => route.abort('connectionfailed'))
  await startGame(page)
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

test('direct launch keeps the guide optional and lets the Keeper browse by keyboard', async ({ page }) => {
  await signUp(page)
  await page.goto('/characters')
  await page.getByRole('button', { name: 'Ajouter Eleanor Whitcomb à mes personnages' }).click()
  await expect(page.getByRole('button', { name: 'Dans tes personnages' })).toBeVisible()
  await page.goto('/stories?lang=en')
  await page.getByRole('link', { name: 'The Silent Light' }).click()
  await page.getByLabel(/Eleanor Whitcomb/).check()
  await page.getByRole('button', { name: 'Lancer la partie' }).click()
  const game = page.frameLocator('iframe[title="Partie"]')
  const guide = page.getByRole('dialog', { name: 'Guide du gardien' })
  await expect(game.locator('#scene h2')).toHaveText('The harbour')
  await expect(guide).toBeHidden()
  await game.getByRole('button', { name: 'Guide du gardien' }).click()
  await expect(guide.getByRole('combobox', { name: 'Aide pendant la partie' })).toHaveValue('standard')
  await guide.getByRole('button', { name: 'Scènes', exact: true }).click()
  const input = guide.getByRole('combobox', { name: 'Rechercher dans la partie' })
  const results = guide.getByRole('listbox').getByRole('option')
  await expect(input).toBeFocused()
  await expect(results.first()).toHaveAttribute('aria-selected', 'true')
  await input.press('ArrowDown')
  await expect(results.nth(1)).toHaveAttribute('aria-selected', 'true')
  await input.press('Enter')
  await expect(guide.getByRole('button', { name: 'Retour au guide' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(guide).toBeHidden()
  await expect(game.locator('#scene h2')).toHaveText('The harbour')
})

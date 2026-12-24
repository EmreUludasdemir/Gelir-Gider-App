import { expect, test } from '@playwright/test'
import { mockAppRoutes, seedAuthenticatedSession } from './helpers'

test('loads notification settings, retries failures and saves only changed flags', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await seedAuthenticatedSession(page)
  await mockAppRoutes(page)

  let loadAttempts = 0
  const updates: unknown[] = []
  const preferences = {
    budgetAlerts: true,
    billReminders: false,
    unusualSpendingAlerts: true,
    weeklyDigest: true,
    monthlyDigest: true,
  }
  await page.route('**/notifications/preferences', async (route) => {
    if (route.request().method() === 'GET') {
      if (++loadAttempts === 1) return route.fulfill({ status: 503, json: {} })
      return route.fulfill({ json: preferences })
    }

    const update = route.request().postDataJSON()
    updates.push(update)
    if (updates.length === 1) return route.fulfill({ status: 503, json: {} })
    Object.assign(preferences, update)
    return route.fulfill({ json: { success: true } })
  })

  await page.goto('/dashboard')
  const openSettings = page.getByRole('button', { name: 'Ayarları aç' })
  await openSettings.click()
  const dialog = page.getByRole('dialog', { name: 'Ayarlar' })
  await expect(dialog.getByRole('alert')).toHaveText('Bildirim tercihleri yüklenemedi.')
  await expect(dialog.getByRole('checkbox')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Tekrar dene' }).click()

  const budget = dialog.getByRole('checkbox', { name: 'Bütçe uyarıları' })
  const bills = dialog.getByRole('checkbox', { name: 'Fatura hatırlatmaları' })
  const save = dialog.getByRole('button', { name: 'Bildirimleri kaydet' })
  await expect(dialog.getByRole('checkbox')).toHaveCount(5)
  await expect(budget).toBeChecked()
  await expect(bills).not.toBeChecked()
  await expect(save).toBeDisabled()

  await budget.focus()
  await budget.press('Space')
  await save.click()
  await expect(dialog.getByRole('alert')).toContainText('Tercihler kaydedilemedi.')
  await expect(budget).not.toBeChecked()

  await save.click()
  await expect(dialog.getByRole('status')).toHaveText('Bildirim tercihleri kaydedildi.')
  expect(updates).toEqual([{ budgetAlerts: false }, { budgetAlerts: false }])

  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(openSettings).toBeFocused()
  await openSettings.click()
  await expect(budget).toBeVisible()
  await expect(budget).not.toBeChecked()
  await expect(bills).not.toBeChecked()
})

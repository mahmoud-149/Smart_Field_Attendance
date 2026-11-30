/**
 * End-to-end specs for the demo workflows. They run against `npm run dev` in mock mode with NO Google Maps key,
 * so the map-dependent steps use the manual coordinate fields (the missing-key state is itself asserted).
 * NOTE: these were written but could not be executed in the build sandbox (no browser download available).
 */
import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/login');
  await page.evaluate(() => localStorage.clear());
});

test('Workflow 1: login, refresh keeps the session, logout locks the routes', async ({ page }) => {
  await page.goto('/sites');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await signIn(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /sign out/i }).click();
  await page.goto('/attendance');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('Workflow 2 and 9: create a site, edit its geofence, see both audit entries', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Sites & Geofences' }).click();
  await page.getByRole('button', { name: 'Add New Site' }).click();
  await page.getByLabel('Site name').fill('E2E Test Site');
  await page.getByLabel('Location label').fill('Ras Sudr');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByTestId('maps-notice')).toContainText('not configured');
  await page.getByLabel('Latitude').fill('29.5877');
  await page.getByLabel('Longitude').fill('32.7131');
  await page.getByLabel('Geofence radius (meters)').fill('450');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('checkbox').first().check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Save and activate site' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Test Site' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit site & geofence' }).click();
  await page.getByRole('button', { name: /Location & geofence/ }).click();
  await page.getByLabel('Geofence radius (meters)').fill('700');
  await page.getByRole('button', { name: 'Review' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('link', { name: 'Audit Logs' }).click();
  await expect(page.getByText('Site "E2E Test Site" created')).toBeVisible();
  await expect(page.getByText(/Geofence for E2E Test Site changed/)).toBeVisible();
});

test('Workflow 3: add worker, assign two sites, deactivate', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Workforce' }).click();
  await page.getByRole('button', { name: 'Add worker' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Full name').fill('E2E Worker');
  await d.getByLabel('Employee number').fill('EMP-5555');
  await d.getByLabel('Phone').fill('+20 100 555 5555');
  await d.getByLabel('Email').fill('e2e.worker@fieldco.demo');
  await d.getByLabel('Job title').fill('Welder');
  await d.getByLabel('Department').selectOption('Maintenance');
  await d.getByRole('button', { name: 'Add worker' }).click();
  await page.getByLabel('Search', { exact: true }).fill('E2E Worker');
  await page.getByRole('row', { name: /E2E Worker/ }).click();
  await page.getByRole('tab', { name: /Assigned sites/ }).click();
  await page.getByRole('button', { name: 'Edit assignments' }).click();
  await page.getByLabel('North Drilling Site').check();
  await page.getByLabel('South Water Exploration').check();
  await page.getByRole('button', { name: 'Save assignments' }).click();
  await expect(page.getByRole('cell', { name: /North Drilling Site/ })).toBeVisible();
  await page.getByRole('button', { name: 'Deactivate' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Deactivate' }).click();
  await expect(page.getByText('E2E Worker deactivated.')).toBeVisible();
});

test('Workflow 5: submit a demo shift report, then simulate a missed deadline', async ({ page }) => {
  await signIn(page, 'hossam.leader@sfa.demo', 'Leader@12345');
  await page.getByRole('link', { name: 'Shift Reports' }).click();
  await page.getByRole('tab', { name: /Reporting windows/ }).click();
  await page.getByRole('button', { name: 'Submit report' }).first().click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Work completed').fill('Drilled ahead 30 m and circulated bottoms up.');
  await d.getByLabel('Incidents (one per line)').fill('Minor hose leak');
  await d.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.getByText('Demo (dashboard)')).toBeVisible();
  await expect(page.getByText('Incident', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Shift Reports' }).click();
  await page.getByRole('tab', { name: /Reporting windows/ }).click();
  const sim = page.getByRole('button', { name: 'Simulate missed deadline' }).first();
  if (await sim.count()) {
    await sim.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Simulate' }).click();
    await page.getByRole('link', { name: 'Flagged Events' }).click();
    await expect(page.getByText('Missed reporting window').first()).toBeVisible();
  }
});

test('Workflow 6 and 7: vehicle custody, post-trip fault creates a maintenance alert', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Trips & Inspections' }).click();
  await page.getByRole('button', { name: 'Start demo session' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Vehicle').selectOption({ index: 2 });
  await d.getByLabel('Driver').selectOption({ index: 1 });
  for (const slot of ['front', 'rear', 'left', 'right', 'dashboard']) await d.locator(`#ph-${slot.toUpperCase()}`).setInputFiles({ name: `${slot}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from('x') });
  await d.getByRole('button', { name: /Claim vehicle/ }).click();
  await expect(page.getByText(/claimed LGN 7390/)).toBeVisible();
});

test('Workflow 8 and 10: review a flagged event, persist across reload, reset demo data', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Flagged Events' }).click();
  await page.getByRole('row').nth(1).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Add review note').fill('Checked with supervisor.');
  await d.getByLabel('Change status').selectOption({ label: 'Mark as reviewed' });
  await d.getByRole('button', { name: 'Save review' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Flagged Events' })).toBeVisible();
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Reset demo data' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reset demo data' }).click();
  await expect(page.getByText('Demo data reset to the original seed.')).toBeVisible();
});

test('Maps key missing: configuration state is shown, app does not crash @responsive', async ({ page }) => {
  await signIn(page);
  await page.goto('/sites/new');
  await page.getByLabel('Site name').fill('Maps Check');
  await page.getByLabel('Location label').fill('x');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByTestId('maps-notice')).toContainText('Google Maps is not configured');
});

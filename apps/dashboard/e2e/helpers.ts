import { expect, type Page } from '@playwright/test';

export async function signIn(page: Page, email = 'admin@sfa.demo', password = 'Admin@12345') {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible();
}

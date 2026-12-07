import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test('the Super Admin acts as different roles in a demonstration, then exits and clears it', async ({ browser }) => {
  const admin = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await signIn(admin, 'admin@ipl.test', 'Admin#2026');
  await admin.getByRole('link', { name: 'Act as (demo)' }).click();
  await expect(admin.getByRole('heading', { name: 'Act as' })).toBeVisible();

  // Start as an officer, with sample grievances.
  await admin.getByRole('button', { name: 'Act as Officer in Charge' }).click();
  const bar = admin.getByRole('region', { name: 'Demonstration' });
  await expect(bar).toBeVisible();
  await expect(bar.getByLabel('Act as role')).toHaveValue('officer');
  await admin.goto('/grievances');
  await expect(admin.getByText(/DEMO-\d{4}-\d{4}/).first()).toBeVisible();
  await expect(admin.getByText(/^HC-\d{4}-\d{4}$/)).toHaveCount(0);          // no real grievances in the demo

  // Switch to community member from the bar: the member app opens.
  await bar.getByLabel('Act as role').selectOption('community_member');
  await expect(admin.getByRole('button', { name: 'Submit a grievance' })).toBeVisible();
  await expect(admin.getByRole('region', { name: 'Demonstration' }).getByLabel('Act as role')).toHaveValue('community_member');

  // Exit: back to the Super Admin with real data only.
  await admin.getByRole('button', { name: 'Exit demo' }).click();
  await expect(admin.getByRole('heading', { name: 'Act as' })).toBeVisible();
  await expect(admin.getByRole('region', { name: 'Demonstration' })).toHaveCount(0);
  await admin.goto('/grievances');
  await expect(admin.getByText(/DEMO-\d{4}-\d{4}/)).toHaveCount(0);

  // Clear the demo data after the training.
  await admin.goto('/admin/act-as');
  await admin.getByRole('button', { name: 'Clear demo data' }).click();
  await admin.getByRole('button', { name: 'Delete demo data' }).click();
  await expect(admin.getByText('8 demonstration grievances deleted')).toBeVisible();
});

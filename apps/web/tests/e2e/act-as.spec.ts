import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test('the Super Admin acts as a community member and an officer, view-only, then returns', async ({ browser }) => {
  const admin = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await signIn(admin, 'admin@ipl.test', 'Admin#2026');
  await admin.getByRole('link', { name: 'Act as' }).click();
  await expect(admin.getByRole('heading', { name: 'Act as' })).toBeVisible();

  // As the community member: their own app and grievances, and nothing can be sent.
  await admin.getByLabel('Kind of user').selectOption({ label: 'Community member' });
  await admin.getByRole('button', { name: 'Act as Emmanuel Nwala' }).click();
  await expect(admin.getByText('Viewing as Emmanuel Nwala')).toBeVisible();
  await expect(admin.getByText('Grievance collection')).toBeVisible();
  await admin.goto('/profile');
  await expect(admin.getByText('Viewing as Emmanuel Nwala')).toBeVisible();
  await admin.getByRole('button', { name: 'Exit' }).click();
  await expect(admin).toHaveURL(/\/admin\/act-as/);
  await expect(admin.getByRole('heading', { name: 'Act as' })).toBeVisible();
  await expect(admin.getByText(/Viewing as/)).toHaveCount(0);

  // As an officer: their workspace, no actions.
  await admin.getByLabel('Kind of user').selectOption({ label: 'Officer in Charge' });
  await admin.getByRole('button', { name: 'Act as Esther Walter Anga' }).click();
  await expect(admin.getByText('Viewing as Esther Walter Anga')).toBeVisible();
  await expect(admin.getByRole('link', { name: 'My work' })).toBeVisible();
  await expect(admin.getByRole('link', { name: 'Enter paper form' })).toHaveCount(0);   // an action: hidden while viewing
  await admin.getByRole('button', { name: 'Exit' }).click();
  await expect(admin.getByRole('heading', { name: 'Act as' })).toBeVisible();

  // Back as the Super Admin, the audit log shows it.
  await admin.goto('/admin/audit');
  await expect(admin.getByText('user.act_as_started').first()).toBeVisible();
});

import { test, expect, fillRegistration, login, mutation } from './fixtures';

const cases: [string, Record<string, string>, number][] = [
  ['password of 7', { password: 'Ab1!xyz', confirmPassword: 'Ab1!xyz' }, 400],
  ['password of 8', { password: 'Ab1!wxyz', confirmPassword: 'Ab1!wxyz' }, 201],
  ['phone of 9', { phone: '1'.repeat(9) }, 400],
  ['phone of 10', { phone: '1'.repeat(10) }, 201],
  ['phone of 15', { phone: '1'.repeat(15) }, 201],
  ['phone of 16', { phone: '1'.repeat(16) }, 400],
  ['name of 100', { name: 'a'.repeat(100) }, 201],
  ['name of 101', { name: 'a'.repeat(101) }, 400],
  ['name of spaces', { name: '   ' }, 400],
];
for (const [label, change, status] of cases) {
  test(`BND ${label}`, async ({ request, account }) => {
    const res = await mutation(request, 'POST', '/api/register', account(change));
    expect(res.status()).toBe(status);
  });
}

test('SEC script in a name is shown as plain text', async ({ page, createStudent, createAdmin }) => {
  const name = '<img src=x onerror=alert(1)>';
  await createStudent({ name });
  await login(page, await createAdmin());
  await page.goto('/students');
  await expect(page.getByRole('cell', { name, exact: true })).toBeVisible();
  await expect(page.locator('tbody img')).toHaveCount(0);
});

test('SES back button after logout', async ({ page, createStudent }) => {
  await login(page, await createStudent());
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/login$/);
});

test('REL double click creates one record', async ({ page, account, db }) => {
  const s = account();
  await page.goto('/register');
  await fillRegistration(page, s);
  await page.getByRole('button', { name: 'Register', exact: true }).dblclick();
  await expect(page).toHaveURL(/\/login$/);
  expect(await db.collection('students').countDocuments({ email: s.email })).toBe(1);
});

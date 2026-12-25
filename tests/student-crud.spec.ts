import { test, expect, fillRegistration, login, mutation } from './fixtures';
import { Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

async function directory(page: Page, admin: { email: string; password: string }) {
  await login(page, admin);
  await page.getByRole('link', { name: 'View students' }).click();
  await expect(page.getByRole('heading', { name: 'Student directory' })).toBeVisible();
}
async function search(page: Page, query: string) {
  await page.getByLabel('Search students').fill(query);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
}
async function screenshot(page: Page, filename: string, project: string) {
  if (project !== 'chromium') return;
  const folder = path.resolve('evidence/screenshots');
  await mkdir(folder, { recursive: true });
  await page.screenshot({ path: path.join(folder, filename), fullPage: true });
}

test('TC01 successful student registration', async ({ page, account, db }) => {
  const student = account();
  await page.goto('/register'); await fillRegistration(page, student);
  await page.getByRole('button', { name: 'Register', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('status')).toHaveText('Registration successful. Please log in.');
  const record = await db.collection('students').findOne({ email: student.email });
  expect(record?.role).toBe('student');
  expect(record?.passwordHash).toMatch(/^\$2[ab]\$/);
  expect(record?.passwordHash).not.toBe(student.password);
});
test('TC02 duplicate email registration', async ({ page, account, createStudent }) => {
  const existing = await createStudent();
  await page.goto('/register'); await fillRegistration(page, account({ email: existing.email.toUpperCase() }));
  await page.getByRole('button', { name: 'Register', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Email already registered.');
  await expect(page.getByLabel('Email address')).toHaveAttribute('aria-invalid', 'true');
});
test('TC03 duplicate roll number registration', async ({ page, account, createStudent }) => {
  const existing = await createStudent();
  await page.goto('/register'); await fillRegistration(page, account({ rollNo: existing.rollNo.toLowerCase() }));
  await page.getByRole('button', { name: 'Register', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Roll number already registered.');
});
test('TC04 empty registration form validation', async ({ page }) => {
  await page.goto('/register'); await page.getByRole('button', { name: 'Register', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Please correct the highlighted fields.');
  await expect(page.locator('input[aria-invalid=true]')).toHaveCount(7);
});
test('TC05 invalid email validation', async ({ page, account }) => {
  await page.goto('/register'); await fillRegistration(page, account({ email: 'invalid-email' }));
  await page.getByRole('button', { name: 'Register', exact: true }).click();
  await expect(page.locator('#email-error')).toHaveText('Enter a valid email address.');
});
test('TC06 weak password validation', async ({ page, account }) => {
  await page.goto('/register'); await fillRegistration(page, account({ password: 'weak', confirmPassword: 'weak' }));
  await page.getByRole('button', { name: 'Register', exact: true }).click();
  await expect(page.locator('#password-error')).toContainText('Use 8+ characters');
});
test('TC07 password mismatch validation', async ({ page, account }) => {
  await page.goto('/register'); await fillRegistration(page, account({ confirmPassword: 'Other!12345' }));
  await page.getByRole('button', { name: 'Register', exact: true }).click();
  await expect(page.locator('#confirmPassword-error')).toHaveText('Passwords do not match.');
});
test('TC08 successful login', async ({ page, createStudent }) => {
  const student = await createStudent(); await login(page, student);
  await expect(page.getByRole('heading', { name: 'Welcome, ' + student.name })).toBeVisible();
});
test('TC09 incorrect password', async ({ page, createStudent }) => {
  const student = await createStudent(); await page.goto('/login');
  await page.getByLabel('Email address').fill(student.email);
  await page.getByLabel('Password', { exact: true }).fill('Wrong!12345');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Invalid credentials');
  await expect(page).toHaveURL(/\/login$/);
});
test('TC10 dashboard and session after refresh', async ({ page, createStudent, createAdmin }, info) => {
  await createStudent(); const admin = await createAdmin(); await login(page, admin);
  await expect(page.getByTestId('student-count')).toHaveText(/^[1-9][0-9]*$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welcome, ' + admin.name })).toBeVisible();
  await expect(page.getByRole('link', { name: 'View students' })).toBeVisible();
  await screenshot(page, 'dashboard.png', info.project.name);
});
test('TC11 display registered students', async ({ page, createStudent, createAdmin }, info) => {
  const student = await createStudent(); await directory(page, await createAdmin());
  const row = page.getByTestId('student-' + student.id);
  await expect(row).toContainText(student.name); await expect(row).toContainText(student.email);
  await expect(row).toContainText(student.rollNo); await expect(row).toContainText(student.course);
  await expect(row).toContainText(student.phone);
  await screenshot(page, 'students.png', info.project.name);
});
for (const [id, key] of [['TC12','name'], ['TC13','rollNo'], ['TC14','course']] as const) {
  test(id + ' search student by ' + key, async ({ page, createStudent, createAdmin }) => {
    const student = await createStudent(); await createStudent();
    await directory(page, await createAdmin()); await search(page, student[key]);
    await expect(page.getByTestId('student-' + student.id)).toBeVisible();
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(page.locator('#result-count')).toHaveText('1 student found');
  });
}
test('TC15 edit student name and phone number', async ({ page, createStudent, createAdmin }) => {
  const student = await createStudent(); await directory(page, await createAdmin());
  await page.getByRole('link', { name: 'Edit ' + student.name }).click();
  await page.getByLabel('Full name').fill('Updated ' + student.name);
  await page.getByLabel('Phone number').fill('9123456789');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page).toHaveURL(/\/students$/);
  await expect(page.getByRole('status')).toHaveText('Student updated successfully.');
  const row = page.getByTestId('student-' + student.id);
  await expect(row).toContainText('Updated ' + student.name);
  await expect(row).toContainText('9123456789');
});
test('TC16 delete student successfully', async ({ page, createStudent, createAdmin, db }) => {
  const student = await createStudent(); await directory(page, await createAdmin());
  await page.getByRole('button', { name: 'Delete ' + student.name }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Delete student', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Student deleted successfully.');
  await expect(page.getByTestId('student-' + student.id)).toHaveCount(0);
  expect(await db.collection('students').findOne({ email: student.email })).toBeNull();
});
test('TC17 cancel student deletion', async ({ page, createStudent, createAdmin, db }) => {
  const student = await createStudent(); await directory(page, await createAdmin());
  await page.getByRole('button', { name: 'Delete ' + student.name }).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByTestId('student-' + student.id)).toBeVisible();
  expect(await db.collection('students').findOne({ email: student.email })).not.toBeNull();
});
test('TC18 verify profile details', async ({ page, createStudent }, info) => {
  const student = await createStudent(); await login(page, student);
  await page.getByRole('link', { name: 'View profile' }).click();
  await expect(page.getByRole('heading', { name: student.name })).toBeVisible();
  for (const value of [student.email, student.phone, student.course, student.rollNo]) await expect(page.locator('#profile-details')).toContainText(value);
  await screenshot(page, 'profile.png', info.project.name);
});
test('TC19 successful logout', async ({ page, createStudent }) => {
  await login(page, await createStudent());
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('status')).toHaveText('Logged out successfully.');
  await page.goto('/dashboard'); await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get('/api/profile')).status()).toBe(401);
});
test('TC20 unauthorized access to protected pages and APIs', async ({ page, request }) => {
  for (const route of ['/dashboard','/students','/profile','/students/000000000000000000000000/edit']) {
    await page.goto(route); await expect(page).toHaveURL(/\/login$/);
  }
  for (const route of ['/api/profile','/api/students','/api/students/000000000000000000000000']) expect((await request.get(route)).status()).toBe(401);
  expect((await mutation(request, 'PUT', '/api/students/000000000000000000000000')).status()).toBe(401);
  expect((await mutation(request, 'DELETE', '/api/students/000000000000000000000000')).status()).toBe(401);
});
test('TC21 student cannot access admin functions or another profile', async ({ page, createStudent }) => {
  const student = await createStudent(); const other = await createStudent();
  await login(page, student);
  await expect(page.getByRole('link', { name: 'Students', exact: true })).toHaveCount(0);
  const response = await page.goto('/students'); expect(response?.status()).toBe(403);
  await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
  expect((await page.request.get('/api/students')).status()).toBe(403);
  expect((await page.request.get('/api/students/' + other.id)).status()).toBe(403);
  expect((await mutation(page.request, 'PUT', '/api/students/' + other.id, { name: 'Illegal', phone: '9876543210', course: 'Illegal' })).status()).toBe(403);
  expect((await mutation(page.request, 'DELETE', '/api/students/' + other.id)).status()).toBe(403);
});
for (const [id, width, height] of [['TC22',390,844], ['TC23',768,1024], ['TC24',1440,900]] as const) {
  test(id + ' responsive layout ' + width + 'px', async ({ page }, info) => {
    await page.setViewportSize({ width,height }); await page.goto('/');
    await expect(page.getByRole('heading', { name: /Better student records/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Create student account' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await screenshot(page, 'home-' + width + '.png', info.project.name);
    await page.getByRole('link', { name: 'Create student account' }).click();
    await expect(page.getByRole('button', { name: 'Register', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await screenshot(page, 'registration-' + width + '.png', info.project.name);
  });
}
test('TC25 no unexpected console errors on Home Page', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if(message.type() === 'error') errors.push(message.text()); });
  const session = page.waitForResponse(r => r.url().endsWith('/api/session'));
  await page.goto('/'); await session;
  await expect(page.getByRole('heading', { name: /Better student records/ })).toBeVisible();
  expect(errors).toEqual([]);
});

// Additional security and edge cases beyond the required 25.
test('TC26 student updates own profile and course; immutable fields remain unchanged', async ({ page, createStudent }) => {
  const student = await createStudent(); await login(page, student);
  await page.getByRole('link', { name: 'View profile' }).click();
  await page.getByRole('link', { name: 'Edit profile' }).click();
  await page.getByLabel('Course', { exact: true }).fill('Updated Course');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('status')).toHaveText('Student updated successfully.');
  await expect(page.locator('#profile-details')).toContainText('Updated Course');
  const response = await mutation(page.request, 'PUT', '/api/students/' + student.id, { name: student.name, phone: student.phone, course: 'Updated Course', role: 'admin', email: 'hijack@example.com' });
  expect(response.status()).toBe(200);
  const { student: updated } = await response.json(); expect(updated.role).toBe('student'); expect(updated.email).toBe(student.email);
  expect(updated).not.toHaveProperty('passwordHash');
});
test('TC27 search no results and clear', async ({ page, createStudent, createAdmin }) => {
  const student = await createStudent(); await directory(page, await createAdmin());
  await search(page, 'no-match-' + student.rollNo);
  await expect(page.getByText('No students found.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(page.getByTestId('student-' + student.id)).toBeVisible();
});
test('TC28 invalid page returns friendly 404', async ({ page }) => {
  expect((await page.goto('/missing-page'))?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});
test('TC29 missing or malformed CSRF token is rejected', async ({ request, account }) => {
  expect((await request.post('/api/register', { data: account() })).status()).toBe(403);
  await request.get('/api/csrf');
  expect((await request.post('/api/register', { data: account(), headers: { 'X-CSRF-Token': 'x'.repeat(64) } })).status()).toBe(403);
});
test('TC30 normal registration ignores injected admin role; invalid phone rejected', async ({ request, account }) => {
  const bad = await mutation(request, 'POST', '/api/register', account({ phone: 'abc' }));
  expect(bad.status()).toBe(400);
  expect((await bad.json()).errors.phone).toContain('valid phone');
  const good = await mutation(request, 'POST', '/api/register', { ...account(), role: 'admin' });
  expect(good.status()).toBe(201);
  expect((await good.json()).student.role).toBe('student');
});

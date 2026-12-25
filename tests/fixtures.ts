import { test as base, expect, Page, APIRequestContext } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
// bcrypt is used by the actual backend and by the test's trusted admin fixture.
const bcrypt: { hash(value: string, rounds: number): Promise<string> } = require('bcrypt');

export type StudentData = {
  name: string; email: string; password: string; confirmPassword: string;
  phone: string; course: string; rollNo: string;
};
type CreatedStudent = StudentData & { id: string };
type Fixtures = {
  account: (overrides?: Partial<StudentData>) => StudentData;
  createStudent: (overrides?: Partial<StudentData>) => Promise<CreatedStudent>;
  createAdmin: () => Promise<CreatedStudent>;
  db: ReturnType<InstanceType<typeof mongoose.mongo.MongoClient>['db']>;
};
export async function fillRegistration(page: Page, data: StudentData) {
  await page.getByLabel('Full name').fill(data.name);
  await page.getByLabel('Email address').fill(data.email);
  await page.getByLabel('Phone number').fill(data.phone);
  await page.getByLabel('Roll number').fill(data.rollNo);
  await page.getByLabel('Course', { exact: true }).fill(data.course);
  await page.getByLabel('Password', { exact: true }).fill(data.password);
  await page.getByLabel('Confirm password').fill(data.confirmPassword);
}
export async function login(page: Page, data: Pick<StudentData, 'email' | 'password'>) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(data.email);
  await page.getByLabel('Password', { exact: true }).fill(data.password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: /Welcome,/ })).toBeVisible();
}
export async function mutation(request: APIRequestContext, method: string, url: string, data: unknown = {}) {
  const token = await request.get('/api/csrf');
  expect(token.ok()).toBeTruthy();
  return request.fetch(url, { method, data, headers: { 'X-CSRF-Token': (await token.json()).csrfToken, 'Content-Type': 'application/json' } });
}
export const test = base.extend<Fixtures>({
  db: async ({}, use) => {
    const name = process.env.TEST_DB_NAME || '';
    if (!/^student_e2e_[a-f0-9]{16}$/.test(name)) throw new Error('Unsafe test database');
    const client = new mongoose.mongo.MongoClient(process.env.TEST_MONGODB_URI!, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    try { await use(client.db(name)); } finally { await client.close(); }
  },
  account: async ({ db }, use) => {
    const emails: string[] = [];
    const make = (overrides: Partial<StudentData> = {}) => {
      const token = randomBytes(6).toString('hex');
      const data = { name: 'Test Student ' + token, email: token + '@test.example', password: 'Strong!12345',
        confirmPassword: 'Strong!12345', phone: '9876543210', course: 'Computer Science ' + token, rollNo: 'TEST-' + token.toUpperCase(), ...overrides };
      emails.push(data.email.toLowerCase());
      return data;
    };
    try { await use(make); }
    finally { await db.collection('students').deleteMany({ email: { $in: emails } }); }
  },
  createStudent: async ({ account, request }, use) => {
    await use(async (overrides = {}) => {
      const data = account(overrides);
      const response = await mutation(request, 'POST', '/api/register', data);
      expect(response.status()).toBe(201);
      const body = await response.json();
      expect(body.student).not.toHaveProperty('passwordHash');
      return { ...data, id: body.student._id };
    });
  },
  createAdmin: async ({ account, db }, use) => {
    await use(async () => {
      const data = account({ name: 'Test Administrator' });
      const { password, confirmPassword, ...details } = data;
      const inserted = await db.collection('students').insertOne({
        ...details, passwordHash: await bcrypt.hash(password, 12), role: 'admin', createdAt: new Date(), updatedAt: new Date()
      });
      return { ...data, id: inserted.insertedId.toHexString() };
    });
  }
});
export { expect };

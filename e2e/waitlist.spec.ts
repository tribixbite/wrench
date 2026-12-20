/**
 * Waitlist API tests. The public form was removed; the endpoint stays for existing
 * entries and the admin Waitlist panel.
 */
import { test, expect } from '@playwright/test';
import { postWaitlist } from './helpers';

test.describe('Waitlist API (/api/waitlist)', () => {
  test('POST with valid email returns 201', async ({ request }) => {
    const email = `qa-api-${Date.now()}@mailinator.com`;
    const res = await postWaitlist(request, { email, name: 'QA User' });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body).toHaveProperty('message');
  });

  test('POST with invalid email returns 400', async ({ request }) => {
    const res = await postWaitlist(request, { email: 'not-an-email' });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body).toHaveProperty('error');
  });

  test('POST with duplicate email returns 200 (idempotent)', async ({ request }) => {
    const email = `qa-dedup-${Date.now()}@mailinator.com`;
    // First insert
    await postWaitlist(request, { email });
    // Second insert — must return 200 not 400/500
    const res = await postWaitlist(request, { email });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty('message');
  });

  test('POST with empty body returns 400', async ({ request }) => {
    const baseURL = process.env.TEST_BASE_URL ?? 'https://thewrench.club';
    const res = await request.post(`${baseURL}/api/waitlist`, {
      data: {},
      headers: { 'Content-Type': 'application/json' },
    });
    expect(res.status()).toBe(400);
  });

  test('POST with malformed JSON returns 400', async ({ request }) => {
    const baseURL = process.env.TEST_BASE_URL ?? 'https://thewrench.club';
    const res = await request.post(`${baseURL}/api/waitlist`, {
      headers: { 'Content-Type': 'application/json' },
      data: 'not json at all',
    });
    // Server tries JSON.parse, throws, returns 400
    expect(res.status()).toBe(400);
  });
});

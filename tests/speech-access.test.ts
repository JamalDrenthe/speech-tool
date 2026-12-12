import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowsLogin, ownerEmail, testEmail } from '../services/speechAccess.ts';

test('Google login is restricted to the two requested accounts', () => {
  assert.equal(allowsLogin(ownerEmail, 'google.com'), true);
  assert.equal(allowsLogin(testEmail, 'google.com'), true);
  assert.equal(allowsLogin('visitor@example.test', 'google.com'), false);
  assert.equal(allowsLogin('info@jamaldrenthe.com.example.test', 'google.com'), false);
});

test('email/password remains available, other providers are rejected', () => {
  assert.equal(allowsLogin('visitor@example.test', 'password'), true);
  assert.equal(allowsLogin(ownerEmail, 'anonymous'), false);
  assert.equal(allowsLogin(ownerEmail, undefined), false);
  assert.equal(allowsLogin(undefined, 'password'), false);
});

test('test email does not match the owner identity', () => {
  assert.notEqual(testEmail, ownerEmail);
});

import { invoiceAccessState, invoiceEndOfDay, invoiceLastDay } from '../services/speechAccess.ts';

test('invoice access gates legacy, unpaid, future, expired and active records', () => {
  const state = (status: unknown, paid: unknown, until: unknown, owner: unknown) =>
    invoiceAccessState(status, paid, until, owner, 1000);
  assert.equal(state('pending', 800, 1200, 'owner'), 'pending');
  assert.equal(state('rejected', 800, 1200, 'owner'), 'rejected');
  assert.equal(state('approved', undefined, undefined, undefined), 'awaiting-invoice');
  assert.equal(state('approved', 1100, 1200, 'owner'), 'awaiting-invoice');
  assert.equal(state('approved', 900, 1200, ' '), 'awaiting-invoice');
  assert.equal(state('approved', 900, Infinity, 'owner'), 'awaiting-invoice');
  assert.equal(state('approved', 900, 900, 'owner'), 'awaiting-invoice');
  assert.equal(state('approved', 900, 1000, 'owner'), 'invoice-expired');
  assert.equal(state('approved', 900, 1001, 'owner'), 'active');
  assert.equal(state('malformed', 900, 1001, 'owner'), 'error');
});

test('Amsterdam invoice date is inclusive across summer and winter offsets', () => {
  assert.equal(invoiceEndOfDay('2026-03-29'), Date.parse('2026-03-29T22:00:00Z'));
  assert.equal(invoiceEndOfDay('2026-10-25'), Date.parse('2026-10-25T23:00:00Z'));
  assert.match(invoiceLastDay(invoiceEndOfDay('2026-10-25')), /^25 oktober 2026$/);
  for (const bad of ['', '2026-02-29', '2026-10-32', '2026-2-03']) assert.ok(Number.isNaN(invoiceEndOfDay(bad)));
});

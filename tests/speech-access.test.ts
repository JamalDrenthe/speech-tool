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

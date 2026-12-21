import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Login page, authService, and migration 038 support email or Malaysian phone login', () => {
  const loginPage = fs.readFileSync(
    path.join(ROOT, 'src/pages/auth/BuyerLoginPage.jsx'),
    'utf8'
  );
  assert.match(loginPage, /邮箱或手机号码/);
  assert.match(loginPage, /type="text"/);
  assert.match(loginPage, /012-3456789/);

  const authSvc = fs.readFileSync(path.join(ROOT, 'src/services/authService.js'), 'utf8');
  assert.match(authSvc, /resolve_login_email/);

  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/038_phone_or_email_login.sql'),
    'utf8'
  );
  assert.match(sql, /create or replace function public\.normalize_my_phone/i);
  assert.match(sql, /create or replace function public\.resolve_login_email/i);
  assert.match(sql, /grant execute on function public\.resolve_login_email\(text\) to anon, authenticated/i);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_BUYER_PASSWORD,
  buildBatchBuyerAccounts,
  generateChineseName,
} from '../src/lib/chineseNames.js';

const ROOT = process.cwd();

test('DEFAULT_BUYER_PASSWORD is Aa112233', () => {
  assert.equal(DEFAULT_BUYER_PASSWORD, 'Aa112233');
});

test('generateChineseName generates distinct English Malaysian-Chinese names', () => {
  const used = new Set();
  for (let i = 0; i < 30; i += 1) {
    const name = generateChineseName(used);
    assert.match(name, /^[A-Z][a-z]+ [A-Z][a-z]+ [A-Z][a-z]+$/);
  }
  assert.equal(used.size, 30);
});

test('buildBatchBuyerAccounts generates unique emails, English Chinese names, MY phones, and default password Aa112233', () => {
  const accounts = buildBatchBuyerAccounts({ count: 15 });
  assert.equal(accounts.length, 15);
  const emails = new Set();
  for (const acc of accounts) {
    assert.match(acc.full_name, /^[A-Z][a-z]+ [A-Z][a-z]+ [A-Z][a-z]+$/);
    assert.match(acc.email, /^buyer\.[a-z0-9]+@myyoupin-buyer\.com$/);
    assert.match(acc.phone, /^01\d-\d{7}$/);
    assert.equal(acc.password, 'Aa112233');
    emails.add(acc.email);
  }
  assert.equal(emails.size, 15);
});

test('AdminBuyersPage and create-buyers Edge Function enforce super_admin and default Aa112233', () => {
  const buyersPage = fs.readFileSync(path.join(ROOT, 'src/pages/admin/AdminBuyersPage.jsx'), 'utf8');
  assert.match(buyersPage, /createBuyersAdmin/);
  assert.match(buyersPage, /DEFAULT_BUYER_PASSWORD/);
  assert.match(buyersPage, /批量生成买家账号/);
  assert.match(buyersPage, /创建单个买家/);

  const edgeFn = fs.readFileSync(path.join(ROOT, 'supabase/functions/create-buyers/index.ts'), 'utf8');
  assert.match(edgeFn, /caller\.role !== 'super_admin'/);
  assert.match(edgeFn, /DEFAULT_BUYER_PASSWORD = 'Aa112233'/);
  assert.match(edgeFn, /email_confirm:\s*true/);
  assert.match(edgeFn, /role:\s*'buyer'/);
});

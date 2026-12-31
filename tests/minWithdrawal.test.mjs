import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MIN_WITHDRAWAL_MYR,
  MAX_WITHDRAWAL_MYR,
  validateWithdrawalAmount,
} from '../src/lib/constants.js';

const ROOT = process.cwd();

test('constants exports RM 100 minimum withdrawal and validateWithdrawalAmount enforces RM 100 - RM 50,000', () => {
  assert.equal(MIN_WITHDRAWAL_MYR, 100);
  assert.equal(MAX_WITHDRAWAL_MYR, 50000);

  for (const invalidAmount of [0, 10, 50, 99.99, -20, 50001, '', NaN]) {
    const res = validateWithdrawalAmount(invalidAmount);
    assert.equal(res.valid, false, `expected ${invalidAmount} to be invalid`);
    assert.match(res.error, /单笔提现金额须在 RM 100\.00 至 RM 50,000\.00 之间/);
  }

  for (const validAmount of [100, 100.5, 250, 50000]) {
    const res = validateWithdrawalAmount(validAmount);
    assert.equal(res.valid, true, `expected ${validAmount} to be valid`);
    assert.equal(res.error, '');
  }
});

test('walletService and WalletCenterPanel enforce MIN_WITHDRAWAL_MYR (RM 100) and remove legacy RM 10 limits', () => {
  const serviceSrc = fs.readFileSync(
    path.join(ROOT, 'src/services/walletService.js'),
    'utf8'
  );
  assert.match(serviceSrc, /validateWithdrawalAmount/);

  const panelSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/wallet/WalletCenterPanel.jsx'),
    'utf8'
  );
  assert.match(panelSrc, /MIN_WITHDRAWAL_MYR/);
  assert.match(panelSrc, /提现金额 \(RM，最低 RM \{MIN_WITHDRAWAL_MYR\}\)/);
  assert.match(panelSrc, /min=\{MIN_WITHDRAWAL_MYR\}/);
  assert.match(panelSrc, /earningsBalance < MIN_WITHDRAWAL_MYR/);
  assert.doesNotMatch(panelSrc, /最低 RM 10\)/);
  assert.doesNotMatch(panelSrc, /min="10"/);
  assert.doesNotMatch(panelSrc, /earningsBalance < 10\b/);
  assert.doesNotMatch(panelSrc, /earningsBalance >= 10\b/);
});

test('migration 049 updates submit_wallet_withdrawal RPC to require at least RM 100', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/049_min_withdrawal_100.sql'),
    'utf8'
  );
  assert.match(sql, /create or replace function public\.submit_wallet_withdrawal\(/i);
  assert.match(sql, /security definer/i);
  assert.match(sql, /set search_path = public/i);
  assert.match(sql, /if v_amt < 100 or v_amt > 50000 then/i);
  assert.match(sql, /单笔提现金额须在 RM 100\.00 至 RM 50,000\.00 之间/);
  assert.match(sql, /revoke all on function public\.submit_wallet_withdrawal/i);
  assert.match(sql, /grant execute on function public\.submit_wallet_withdrawal.*to authenticated/i);
});

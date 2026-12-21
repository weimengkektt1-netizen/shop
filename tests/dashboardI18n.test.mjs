import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { translateDashboardText } from '../src/lib/dashboardI18n.js';

const ROOT = process.cwd();

test('translateDashboardText preserves Chinese in zh mode and non-Chinese text in all modes', () => {
  assert.equal(translateDashboardText('超级管理员后台', 'zh'), '超级管理员后台');
  assert.equal(translateDashboardText('RM 128.50', 'en'), 'RM 128.50');
  assert.equal(translateDashboardText('buyer1@gmail.com', 'ms'), 'buyer1@gmail.com');
});

test('translateDashboardText translates Admin, Agent, Merchant, Buyer, Wallet & Sourcing UI into EN and BM', () => {
  assert.equal(translateDashboardText('超级管理员后台', 'en'), 'Super Admin Console');
  assert.equal(translateDashboardText('超级管理员后台', 'ms'), 'Konsol Super Admin');
  assert.equal(translateDashboardText('商家工作台', 'en'), 'Merchant Dashboard');
  assert.equal(translateDashboardText('代理管理员后台', 'ms'), 'Portal Admin Ejen');
  assert.equal(translateDashboardText('立即联系在线客服充值', 'en'), 'Contact Support Now to Top Up');
  assert.equal(translateDashboardText('批量生成买家账号', 'en'), 'Batch Generate Buyers');
  assert.equal(translateDashboardText('改价', 'ms'), 'Ubah Harga');

  const dynamicEn = translateDashboardText('买家姓名：Tan Wei Jie · 总额：RM 99.00', 'en');
  assert.ok(dynamicEn.includes('Buyer: Tan Wei Jie'));
  assert.ok(dynamicEn.includes('Total: RM 99.00'));
  assert.equal(/[\u4e00-\u9fa5]/.test(dynamicEn), false);
});

test('DashboardLayout mounts DashboardLangSwitcher and AutoTranslateScope across all dashboards', () => {
  const dashSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/layout/DashboardLayout.jsx'),
    'utf8'
  );
  assert.match(dashSrc, /DashboardLangSwitcher/);
  assert.match(dashSrc, /AutoTranslateScope/);
  assert.match(dashSrc, /useLanguage/);
});

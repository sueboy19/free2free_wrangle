import { test, expect } from '@playwright/test';
import { mockLogin } from './helpers';

test('請求超限時顯示等待時間，保留登入狀態且不自動重送', async ({ page }) => {
  let requests = 0;
  await page.route('**/promotions', route => {
    requests++;
    return route.fulfill({
      status: 429,
      headers: { 'Retry-After': '60', 'Access-Control-Expose-Headers': 'Retry-After' },
      json: { code: 'RATE_LIMITED', error: '操作太頻繁' },
    });
  });
  await mockLogin(page, 'organizer');
  await expect(page.locator('#coffee-offers').getByRole('alert')).toContainText('60 秒後再試');
  expect(await page.evaluate(() => !!sessionStorage.getItem('auth_token'))).toBe(true);
  expect(requests).toBe(1);
});

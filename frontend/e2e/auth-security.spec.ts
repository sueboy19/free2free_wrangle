import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mockLogin, logout } from './helpers';

test('登入安全：淘汰舊憑證，登出撤銷並同步同一工作階段的分頁', async ({ page }) => {
  await page.goto('/login');
  await page.evaluate(() => {
    for (const key of ['auth_token', 'refresh_token', 'user']) localStorage.setItem(key, 'old');
  });
  await mockLogin(page, 'participant');
  expect(await page.evaluate(() =>
    !localStorage.getItem('refresh_token') && !localStorage.getItem('user') &&
    !localStorage.getItem('auth_token') && !!sessionStorage.getItem('auth_token') &&
    !sessionStorage.getItem('refresh_token'))).toBe(true);
  const next = page.waitForEvent('popup');
  await page.evaluate(() => { window.open('/my-matches', '_blank'); });
  const copy = await next;
  await expect(copy.getByRole('heading',{ name: '我的揪團', exact: true })).toBeVisible();
  const response = page.waitForResponse(r => r.url().endsWith('/auth/logout') && r.request().method() === 'POST');
  await logout(page);
  expect((await response).status()).toBe(200);
  await expect(copy).toHaveURL(/\/login$/);
  for (const tab of [page,copy]) {
    expect(await tab.evaluate(() => ['auth_token','refresh_token','user'].every(k =>
      !sessionStorage.getItem(k) && !localStorage.getItem(k)))).toBe(true);
  }
  await copy.close();
});

test('登入安全：伺服器無法連線時仍清除本機登入並提示', async ({ page }) => {
  await mockLogin(page,'organizer');
  await page.route('**/auth/logout', route => route.abort());
  await logout(page);
  await expect(page.getByText(/本機已登出，但無法確認伺服器撤銷/)).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('auth_token'))).toBeNull();
});

test('登入安全：新分頁缺少登入驗證資料時清除回呼網址且不交換授權碼', async ({ page }) => {
  let exchanges = 0;
  await page.route('**/auth/exchange-code', route => { exchanges++; return route.abort(); });
  await page.goto('/auth/callback#code=isolated-fixture');
  await expect(page.locator('#app').getByText('登入授權已失效，請在原分頁重新登入')).toBeVisible();
  await expect(page).toHaveURL(/\/auth\/callback$/);
  expect(exchanges).toBe(0);
});

test('登入安全：原分頁驗證碼與初始請求相符，完成後立即清除', async ({ page, baseURL }) => {
  const target = new URL('/auth/callback#code=browser-test', baseURL);
  let challenge = '';
  let verified = false;
  await page.route('**/auth/google?challenge=*', route => {
    challenge = new URL(route.request().url()).searchParams.get('challenge') ?? '';
    return route.fulfill({ contentType: 'text/html', body: '<script>location.replace(' + JSON.stringify(target.href) + ')</script>' });
  });
  await page.route('**/auth/exchange-code', async route => {
    const input = route.request().postDataJSON();
    verified = input.code === 'browser-test' && !input.include_refresh &&
      createHash('sha256').update(input.verifier).digest('hex') === challenge;
    await route.fulfill({status: 400, json: {error:'測試交換中止'}});
  });
  await page.goto('/login');
  await page.getByRole('button',{name:/Google/}).click();
  await expect(page.locator('#app').getByText('測試交換中止')).toBeVisible();
  await expect(page).toHaveURL(/\/auth\/callback$/);
  expect(verified).toBe(true);
  expect(await page.evaluate(() => sessionStorage.getItem('free2free.loginVerifier'))).toBeNull();
});

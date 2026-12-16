import { test, expect } from '@playwright/test';
import { mockLogin } from './helpers';

test('個人資料讀取彙總，歷史揪團切換分頁後才載入',async({page})=>{
  await mockLogin(page,'organizer');
  let reads=0;
  await page.route('**/user/matches?*',route=>{
    const params=new URL(route.request().url()).searchParams;
    const view=params.get('view');
    const summary={hosted:34,joined:0,completed:34,history:34};
    if (view==='profile') expect(params.get('limit')).toBe('5');
    if (view!=='history') return route.fulfill({json:{data:[],summary}});
    reads++;
    const more=params.get('cursor')==='next';
    return route.fulfill({json:{data:[{id:more?22:21,organizer_id:1,status:'completed',match_time:'2026-01-01T01:00:00Z',
      activity:{title:more?'下一頁揪團':'第一頁揪團'}}],next_cursor:more?undefined:'next'}});
  });
  await page.goto('/profile');
  await expect(page.locator('dd')).toHaveText(['34','0','34']);
  await page.goto('/my-matches');
  const tab=page.getByRole('tab',{name:/歷史揪團.*34/});
  await expect(tab).toBeVisible();
  expect(reads).toBe(0);
  await tab.click();
  await expect(page.getByText('第一頁揪團')).toBeVisible();
  await page.getByRole('button',{name:'載入更多歷史揪團'}).click();
  await expect(page.getByText('下一頁揪團')).toBeVisible();
  expect(reads).toBe(2);
});

test('管理員收到登入通知，可標為已讀並登出所有裝置', async ({ page }) => {
  await page.route('**/auth/mock', route => route.continue({ postData: JSON.stringify({ id: 'security_admin' }) }));
  await mockLogin(page,'organizer');
  await page.goto('/notifications');
  await expect(page.getByText('管理員已登入').first()).toBeVisible();
  await page.getByRole('button',{ name: '全部標為已讀' }).click();
  await expect(page.getByRole('button',{ name: '全部標為已讀' })).toHaveCount(0);
  await page.goto('/profile');
  page.once('dialog', d => d.accept());
  await page.getByRole('button',{ name: '登出所有裝置' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => sessionStorage.getItem('auth_token'))).toBeNull();
});

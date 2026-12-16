import { expect, test, type Page } from '@playwright/test';
import { mockLogin } from './helpers';

async function signIn(page: Page, id: string) {
  await page.route('**/auth/mock', route => route.continue({ postData: JSON.stringify({ id }) }));
  await mockLogin(page, 'participant');
}

const journal = (page: Page) => page.getByRole('dialog', { name: '莊園手記' });
const button = (page: Page, name: string) => journal(page).getByRole('button', { name, exact: true });

test('雙人咖啡樹邀請、澆水、問候、再約與解除', async ({ page, browser, baseURL }, info) => {
  test.setTimeout(75000);
  const friend = await browser.newPage({ baseURL, viewport: page.viewportSize() });
  try {
    await signIn(page, 'farm_visitor');
    await page.goto('/matches/2');
    await page.getByRole('link', { name: '雙人咖啡樹' }).click();
    await button(page, '邀請一起種樹').click();
    await expect(button(page, '撤回邀請')).toBeVisible();

    await signIn(friend, 'test_user_3');
    await friend.getByRole('button', { name: /雙人咖啡樹.*1 則邀請/ }).click();
    await button(friend, '接受並種樹').click();
    await button(friend, '澆水 +10').click();
    await button(friend, '送個問候').click();
    await button(friend, '喝杯咖啡，休息一下吧').click();
    await expect(button(friend, '今日已問候')).toBeDisabled();

    await button(page, '更新').click();
    await expect(journal(page).getByText('喝杯咖啡，休息一下吧')).toBeVisible();
    await button(page, '澆水 +20').click();
    await expect(journal(page).getByText('30 / 100')).toBeVisible();
    await expect(button(page, '今日已澆水')).toBeDisabled();
    await page.screenshot({ path: info.outputPath('water.png'), scale: 'css' });
    await button(page, '再約一杯').click();
    await journal(page).getByRole('link', { name: '發起新揪團' }).click();
    await page.locator('#match-activity').selectOption('1');
    await page.getByLabel('縣市').selectOption('臺北市');
    await page.getByLabel('行政區').selectOption('中正區');
    await page.locator('#match-time').fill('2099-11-20T12:00');
    await page.getByRole('button', { name: '發起揪團' }).click();
    await button(page, '送出揪團邀約').click();
    await expect(button(page, '撤回邀約')).toBeVisible();
    await button(friend, '更新').click();
    await expect(journal(friend).getByText('好友約你再喝一杯')).toBeVisible();
    await journal(friend).getByRole('link', { name: '查看揪團' }).click();
    await expect(friend).toHaveURL(/\/matches\/\d+$/);
    await button(page, '解除好友關係').click();
    await button(page, '確認解除').click();
    await expect(button(page, '邀請一起種樹')).toBeVisible();
    await friend.goto('/?farm=trees');
    await expect(journal(friend).getByText('一起喝咖啡，種下第一棵樹')).toBeVisible();
  } finally {
    await friend.close();
  }
});

test('雙人咖啡樹可單獨收成且同步莊園餘額', async ({ page }, info) => {
  if (info.project.name === 'chromium') await page.setViewportSize({ width: 1280, height: 950 });
  await signIn(page, 'tree_grower');
  await page.goto('/');
  await page.getByRole('button', { name: /雙人咖啡樹.*1 棵可收成/ }).click();
  await expect(button(page, '收成 50 顆')).toBeEnabled();
  await expect(journal(page).getByText('謝謝你照顧我們的咖啡樹')).toBeVisible();
  expect(await journal(page).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('tree.png'), scale: 'css' });
  await button(page, '收成 50 顆').click();
  await expect(journal(page).getByText('已入帳 50 顆咖啡豆。')).toBeVisible();
  await button(page, '關閉莊園手記').click();
  await expect(page.getByText('50', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /雙人咖啡樹.*今日有問候/ }).click();
  await expect(button(page, '果實成長中')).toBeDisabled();
  await page.goto('/?farm=trees&friend=9999&share=1');
  await expect(journal(page).getByText(/目前無法與這位夥伴互動/)).toBeVisible();
  await expect(button(page, '送出揪團邀約')).toHaveCount(0);
  await button(page, '查看夥伴清單').click();
  await expect(journal(page).getByText('我和阿哲')).toBeVisible();
});

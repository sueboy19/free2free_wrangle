import { test, expect, type Page } from '@playwright/test';

import {
  mockLogin,
  logout,
  createMatch,
  joinMatch,
  getMatchStatus,
  navigateToMyMatches,
  getMyMatchesCount,
  navigateToProfile,
  expectPageTitle,
  closeToast,
} from './helpers';

// WebKit 無法用 route.fulfill 模擬 302，讓瀏覽器從模擬登入頁導回前端。
async function mockGoogleRedirect(page: Page, baseURL: string | undefined, code: string) {
  const callback = new URL('/auth/callback', baseURL);
  callback.searchParams.set('code', code);
  await page.route('**/auth/google', route => route.fulfill({
    contentType: 'text/html',
    body: `<script>location.replace(${JSON.stringify(callback.href)})</script>`,
  }));
}

test('登入頁不提供 Instagram 登入', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: /Google/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /Instagram/i })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Instagram/i })).toHaveCount(0);
});

test('訪客瀏覽揪團列表，登入後取消確認不會送出或再次提示', async ({ page }) => {
  const path = '/matches/958';
  const match = {
    id: 958, organizer_id: 1, status: 'open', match_time: '2099-05-08T04:20:00.000Z',
    activity: { title: '訪客列表測試', target_count: 2 }, participation_status: null as string | null,
  };
  let applications = 0;
  await page.route('**/matches?*', route => {
    expect(route.request().headers().authorization).toBeUndefined();
    expect(new URL(route.request().url()).searchParams.get('exclude_unpublished_activity')).toBe('true');
    return route.fulfill({ json: { data: [match], next_cursor: null } });
  });
  await page.route('**' + path, route => route.request().isNavigationRequest()
    ? route.continue() : route.fulfill({ json: { data: match } }));
  await page.route('**' + path + '/join', route => {
    applications++;
    return route.fulfill({ json: { data: { status: 'pending' } } });
  });

  await page.goto('/matches');
  await expect(page.getByText('訪客列表測試')).toBeVisible();
  await page.getByRole('link', { name: '登入後報名' }).click();
  await expect(page).toHaveURL(/\/login\?redirect=/);
  const redirect = new URL(page.url()).searchParams.get('redirect');
  expect(redirect).toBe(path + '?join=1');
  await page.evaluate(() => {
    localStorage.setItem('auth_token', 'list-test-token');
    localStorage.setItem('user', JSON.stringify({ id: 2, name: '參加者' }));
  });
  await page.goto(redirect!);
  await page.getByRole('button', { name: '先不要' }).click();
  await expect(page).toHaveURL(/\/matches\/958$/);
  await page.reload();
  await expect(page.getByRole('button', { name: '報名揪團' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  match.participation_status = 'pending';
  await page.goto(redirect!);
  await expect(page.getByRole('status')).toHaveText('待審核');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(applications).toBe(0);
});

test('LINE 揪團連結可讓訪客看優惠，登入回同一團，核准後才看詳細地點', async ({ page, baseURL }) => {
  const path = '/matches/951';
  const title = '全家拿鐵第二杯 10 元';
  const venue = '測試集合門市';
  const address = '臺北市中正區測試路 18 號';
  let status: 'pending' | 'approved' | 'withdrawn' | null = null;
  let applications = 0;

  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => { sessionStorage.setItem('copied-link', text); } },
    });
  });

  await page.route((url) => url.pathname.endsWith(path), (route) => {
    if (route.request().isNavigationRequest()) return route.continue();
    const signedIn = route.request().headers().authorization === 'Bearer share-test-token';
    const showVenue = signedIn && status === 'approved';
    return route.fulfill({ json: { data: {
      id: 951, organizer_id: 1, match_time: '2099-05-08T04:20:00.000Z', status: 'open',
      is_buy_one_get_one: true, is_full: status === 'approved',
      activity: { title, description: '同品項兩杯，現場平分。', target_count: 2, promotion_ends_at: '2099-05-08T16:00:00Z' },
      meeting_city: '臺北市', meeting_district: '中正區',
      meeting_name: showVenue ? venue : null, meeting_address: showVenue ? address : null,
      participation_status: signedIn ? status : null,
    } } });
  });
  await page.route('**' + path + '/join', (route) => {
    expect(route.request().headers().authorization).toBe('Bearer share-test-token');
    applications++;
    status = 'pending';
    return route.fulfill({ json: { data: { status } } });
  });
  await mockGoogleRedirect(page, baseURL, 'share-test');
  await page.route('**/auth/exchange-code', (route) => route.fulfill({ json: {
    access_token: 'share-test-token', refresh_token: 'share-test-refresh',
    user: { id: 2, name: '參加者', social_id: 'share-test', social_provider: 'google', email: 'share@example.test' },
  } }));

  await page.goto(path + '?from=line');
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText('同品項兩杯，現場平分。')).toBeVisible();
  await expect(page.getByText(/優惠有效期限\s+5月8日\s+23:59/)).toBeVisible();
  await expect(page.getByText(/5月8日.*12:20/)).toBeVisible();
  await expect(page.getByText('臺北市 中正區', { exact: true })).toBeVisible();
  await expect(page.getByText('名額：主揪加 1 位參加者')).toBeVisible();
  await expect(page.getByText(venue)).toHaveCount(0);
  await expect(page.getByText(address)).toHaveCount(0);
  await expect(page.getByRole('button', { name: '取消揪團' })).toHaveCount(0);
  const href = await page.getByRole('link', { name: '分享到 LINE' }).getAttribute('href');
  const share = new URL(href!);
  expect(share.origin + share.pathname).toBe('https://social-plugins.line.me/lineit/share');
  expect(share.searchParams.get('url')).toBe(new URL(path, baseURL).href);
  expect(share.searchParams.get('text')).toContain(title);
  expect(share.searchParams.get('text')).not.toContain(address);
  await page.getByRole('button', { name: '複製連結' }).click();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('copied-link')))
    .toBe(new URL(path, baseURL).href);

  await page.getByRole('link', { name: '登入後報名' }).click();
  await expect(page).toHaveURL(/\/login\?redirect=/);
  expect(new URL(page.url()).searchParams.get('redirect')).toBe(path + '?join=1');
  await page.getByRole('button', { name: /Google/ }).click();
  await expect(page).toHaveURL(new URL(path, baseURL).href);
  expect(applications).toBe(0);
  const dialog = page.getByRole('dialog', { name: '確認報名' });
  await expect(dialog).toContainText(title);
  await dialog.getByRole('button', { name: '確認報名' }).click();
  await expect(page.getByRole('status')).toHaveText('待審核');
  await expect(page.getByText(address)).toHaveCount(0);

  status = 'approved';
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
  await expect(page.getByRole('status')).toHaveText('已接受');
  await expect(page.getByText('已額滿', { exact: true })).toBeVisible();
  await expect(page.getByText(venue, { exact: true })).toBeVisible();
  await expect(page.getByText(address, { exact: true })).toBeVisible();
  const approvedShare = await page.getByRole('link', { name: '分享到 LINE' }).getAttribute('href');
  expect(approvedShare).toBe(href);
  await expect(page.getByRole('button', { name: '撤回報名', exact: true })).toHaveCount(0);
  status = 'withdrawn';
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('status')).toHaveText('已撤回');
  await expect(page.getByText(address)).toHaveCount(0);
  await expect(page.getByRole('button', { name: '報名揪團' })).toHaveCount(0);
});

test('只有主揪能撤回報名並保留名單', async ({ page }) => {
  const path = '/matches/953';
  let applicationStatus = 'approved';
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', 'withdraw-test-token');
    localStorage.setItem('user', JSON.stringify({ id: 1, name: '測試主揪' }));
  });
  await page.route((url) => url.pathname.endsWith(path), (route) => {
    if (route.request().isNavigationRequest()) return route.continue();
    return route.fulfill({ json: { data: {
      id: 953, organizer_id: 1, match_time: '2099-05-08T04:20:00.000Z', status: 'open',
      is_buy_one_get_one: true, is_full: applicationStatus === 'approved',
      activity: { title: '撤回報名測試', target_count: 2 },
    } } });
  });
  await page.route('**' + path + '/participants', (route) => route.fulfill({ json: { data: [
    { id: 7, status: applicationStatus, user: { name: '已核准的報名者' } },
    { id: 8, status: 'pending', user: { name: '候補報名者' } },
  ] } }));
  await page.route('**' + path + '/participants/7', (route) => {
    expect(route.request().headers().authorization).toBe('Bearer withdraw-test-token');
    expect(route.request().method()).toBe('PUT');
    expect(route.request().postDataJSON()).toEqual({ status: 'withdrawn' });
    applicationStatus = 'withdrawn';
    return route.fulfill({ json: { data: { id: 7, status: applicationStatus } } });
  });

  await page.goto(path);
  const withdraw = page.getByRole('button', { name: '撤回報名', exact: true }).first();
  const approve = page.getByRole('button', { name: '通過', exact: true });
  await expect(page.getByText('已額滿', { exact: true })).toBeVisible();
  await expect(approve).toHaveCount(0);
  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toContain('報名紀錄會保留');
    await dialog.dismiss();
  });
  await withdraw.click();
  expect(applicationStatus).toBe('approved');
  page.once('dialog', (dialog) => dialog.accept());
  await withdraw.click();
  await expect(approve).toBeEnabled();
  await expect(page.getByText('已額滿', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('已核准的報名者', { exact: true })).toBeVisible();
  await expect(page.getByText('已撤回', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '撤回報名', exact: true })).toHaveCount(1);
});

test('主揪確認取消後保留原連結和報名名單', async ({ page, baseURL }) => {
  const path = '/matches/952';
  let status = 'open';
  let cancellations = 0;
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', 'cancel-test-token');
    localStorage.setItem('user', JSON.stringify({ id: 1, name: '測試主揪' }));
  });
  await page.route((url) => url.pathname.endsWith(path), (route) => {
    if (route.request().isNavigationRequest()) return route.continue();
    return route.fulfill({ json: { data: {
      id: 952, organizer_id: 1, match_time: '2099-05-08T04:20:00.000Z', status,
      activity: { title: '取消揪團測試', target_count: 2 },
    } } });
  });
  await page.route('**' + path + '/participants', (route) => route.fulfill({ json: {
    data: [{ id: 3, status: 'pending', user: { name: '測試報名者' } }],
  } }));
  await page.route('**' + path + '/status', (route) => {
    expect(route.request().headers().authorization).toBe('Bearer cancel-test-token');
    expect(route.request().method()).toBe('PUT');
    expect(route.request().postDataJSON()).toEqual({ status: 'cancelled' });
    cancellations++;
    status = 'cancelled';
    return route.fulfill({ json: { data: { id: 952, status } } });
  });

  await page.goto(path);
  await expect(page.getByText('測試報名者', { exact: true })).toBeVisible();
  const cancelButton = page.getByRole('button', { name: '取消揪團', exact: true });
  await cancelButton.click();
  const dialog = page.getByRole('dialog', { name: '取消揪團？' });
  await expect(dialog).toContainText('原連結和報名紀錄會保留');
  await dialog.getByRole('button', { name: '保留揪團' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(cancelButton).toBeEnabled();
  expect(cancellations).toBe(0);

  await cancelButton.click();
  await dialog.getByRole('button', { name: '確認取消揪團' }).click();
  await expect(page.getByText('已取消', { exact: true }).first()).toBeVisible();
  await expect(cancelButton).toHaveCount(0);
  await expect(page.getByRole('button', { name: '通過', exact: true })).toHaveCount(0);
  expect(cancellations).toBe(1);
  await expect(page).toHaveURL(new URL(path, baseURL).href);
  await page.reload();
  await expect(page.getByText('已取消', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('測試報名者', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '分享到 LINE' })).toBeVisible();
});

test('主揪完成揪團後，雙方能互評並在重新整理後看到結果', async ({ page }) => {
  const path = '/matches/954';
  let status = 'open';
  let viewer = 1;
  let failFirst = true;
  const reviews = new Map<number, { score: number; comment: string | null }>();
  await page.addInitScript(() => {
    const id = Number(sessionStorage.getItem('review-viewer') || 1);
    localStorage.setItem('auth_token', `review-test-${id}`);
    localStorage.setItem('user', JSON.stringify({ id, name: id === 1 ? '測試主揪' : '測試參加者' }));
  });
  const match = () => ({
    id: 954, status, organizer_id: 1, organizer_name: '測試主揪',
    match_time: '2020-05-08T04:20:00.000Z', participation_status: viewer === 2 ? 'approved' : null,
    activity: { title: '互評測試', target_count: 2 },
  });
  await page.route((url) => url.pathname.endsWith(path), (route) => {
    if (route.request().isNavigationRequest()) return route.continue();
    expect(route.request().headers().authorization).toBe(`Bearer review-test-${viewer}`);
    const partner = viewer === 1 ? 2 : 1;
    return route.fulfill({ json: { data: { ...match(), review_partners: status === 'completed' ? [{
      id: partner, name: partner === 1 ? '測試主揪' : '測試參加者',
      sent: reviews.get(viewer) ?? null, received: reviews.get(partner) ?? null,
    }] : [] } } });
  });
  await page.route('**' + path + '/participants', (route) => route.fulfill({ json: { data: [
    { id: 3, user_id: 2, status: 'approved', user: { name: '測試參加者' } },
  ] } }));
  await page.route('**' + path + '/status', (route) => {
    expect(route.request().method()).toBe('PUT');
    expect(route.request().postDataJSON()).toEqual({ status: 'completed' });
    status = 'completed';
    return route.fulfill({ json: { data: { id: 954, status } } });
  });
  await page.route('**/user/matches?*', (route) => route.fulfill({ json: { data: [
    { ...match(), pending_review_count: reviews.has(viewer) ? 0 : 1 },
  ] } }));
  await page.route('**/reviews', (route) => {
    expect(route.request().method()).toBe('POST');
    const { match_id, reviewee_id, score, comment } = route.request().postDataJSON();
    expect(match_id).toBe(954);
    expect(reviewee_id).toBe(viewer === 1 ? 2 : 1);
    if (failFirst) {
      failFirst = false;
      return route.fulfill({ status: 500, json: { error: '評價暫時無法送出' } });
    }
    const review = { score, comment: comment || null };
    reviews.set(viewer, review);
    return route.fulfill({ json: { data: review } });
  });

  await page.goto(path);
  const section = page.getByRole('region', { name: '揪團互評' });
  await expect(section).toHaveCount(0);
  await page.getByRole('button', { name: '完成揪團', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '完成揪團？' });
  await dialog.getByRole('button', { name: '保留揪團' }).click();
  expect(status).toBe('open');
  await page.getByRole('button', { name: '完成揪團', exact: true }).click();
  await dialog.getByRole('button', { name: '確認完成揪團' }).click();
  await expect(section).toBeFocused();
  const send = section.getByRole('button', { name: '送出評價' });
  await expect(send).toBeDisabled();
  await section.getByRole('radio', { name: '5 星', exact: true }).press('Space');
  await section.getByLabel('留言（選填）').fill('很準時');
  await send.click();
  await expect(section.getByRole('alert')).toHaveText('評價暫時無法送出');
  await expect(section.getByLabel('留言（選填）')).toHaveValue('很準時');
  await send.click();
  await expect(section.getByText('我給的評價')).toBeVisible();
  await page.reload();
  await expect(section.getByText('很準時')).toBeVisible();
  await expect(send).toHaveCount(0);

  viewer = 2;
  await page.evaluate(() => sessionStorage.setItem('review-viewer', '2'));
  await page.goto('/my-matches');
  await page.getByRole('tab', { name: /歷史揪團/ }).click();
  await page.getByRole('link', { name: '去評價 (1)' }).click();
  await expect(page).toHaveURL(/\/matches\/954#match-reviews$/);
  await expect(section).toBeFocused();
  await expect(section.getByText('很準時')).toBeVisible();
  await expect(page.getByRole('button', { name: '完成揪團', exact: true })).toHaveCount(0);
  await section.getByRole('radio', { name: '4 星', exact: true }).press('Space');
  await send.click();
  await expect(section.getByText('4 / 5 星')).toBeVisible();

  viewer = 1;
  await page.evaluate(() => sessionStorage.setItem('review-viewer', '1'));
  await page.reload();
  await expect(section.getByText('4 / 5 星')).toBeVisible();
  await expect(section.getByText('5 / 5 星')).toBeVisible();
});

test('管理員下架前須確認，重新整理仍可找到活動並重新上架', async ({ page }) => {
  let published = true;
  const requests: boolean[] = [];
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', 'test-admin-token');
    localStorage.setItem('user', JSON.stringify({ id: 1, name: '測試管理員', is_admin: true }));
  });
  await page.route('**/admin/activities', (route) => route.fulfill({ json: {
    data: [{ id: 119, title: '示範咖啡優惠', store_brand: 'familymart', target_count: 2,
      location_name: '便利商店門市', unpublished_by_admin: published ? 0 : 1 }],
  } }));
  await page.route('**/admin/locations', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/admin/activities/119/publication', (route) => {
    expect(route.request().method()).toBe('PUT');
    expect(route.request().headers().authorization).toBe('Bearer test-admin-token');
    published = route.request().postDataJSON().published;
    requests.push(published);
    return route.fulfill({ json: { data: { id: 119, published } } });
  });

  await page.goto('/admin');
  const row = page.getByRole('row').filter({ hasText: '示範咖啡優惠' });
  const unpublish = row.getByRole('button', { name: '下架', exact: true });
  const republish = row.getByRole('button', { name: '重新上架', exact: true });

  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toContain('原揪團連結及報名紀錄會保留');
    await dialog.dismiss();
  });
  await unpublish.click();
  expect(requests).toEqual([]);

  page.once('dialog', (dialog) => dialog.accept());
  await unpublish.click();
  await expect(row.getByText('已下架', { exact: true })).toBeVisible();
  await expect(republish).toBeVisible();
  await page.reload();
  await expect(republish).toBeVisible();
  await republish.click();
  await expect(unpublish).toBeVisible();
  await expect(row.getByText('已下架', { exact: true })).toHaveCount(0);
  expect(requests).toEqual([false, true]);
});

test('後台單筆與批次刪除有揪團紀錄的活動時提示改用下架', async ({ page }) => {
  const blockedMessage = '選取的活動已有揪團紀錄，請改用「下架」以保留原連結與報名紀錄。';
  const requests: string[] = [];
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', 'test-admin-token');
    localStorage.setItem('user', JSON.stringify({ id: 1, name: '測試管理員', is_admin: true }));
  });
  await page.route('**/admin/activities', (route) => route.fulfill({ json: { data: [
    { id: 119, title: '已有揪團的優惠', store_brand: 'familymart', target_count: 2 },
    { id: 120, title: '未曾開團的優惠', store_brand: 'familymart', target_count: 2 },
  ] } }));
  await page.route('**/admin/locations', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/admin/activities/119', (route) => {
    expect(route.request().method()).toBe('DELETE');
    requests.push('single');
    return route.fulfill({ status: 409, json: { code: 'CONFLICT', error: blockedMessage } });
  });
  await page.route('**/admin/activities/batch-delete', (route) => {
    expect(route.request().postDataJSON().ids).toEqual(expect.arrayContaining([119, 120]));
    requests.push('batch');
    return route.fulfill({ status: 409, json: { code: 'CONFLICT', error: blockedMessage } });
  });

  await page.goto('/admin');
  const protectedRow = page.getByRole('row').filter({ hasText: '已有揪團的優惠' });
  const unusedRow = page.getByRole('row').filter({ hasText: '未曾開團的優惠' });
  page.once('dialog', (dialog) => dialog.accept());
  await protectedRow.getByRole('button', { name: '刪除', exact: true }).click();
  await expect(page.getByRole('alert').getByText(blockedMessage, { exact: true })).toBeVisible();
  await expect(protectedRow.getByRole('button', { name: '下架', exact: true })).toBeVisible();
  await closeToast(page);

  await page.getByRole('checkbox', { name: '全選活動' }).check();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: '刪除已選 (2)' }).click();
  await expect(page.getByRole('alert').getByText(blockedMessage, { exact: true })).toBeVisible();
  await expect(protectedRow.getByRole('checkbox')).toBeChecked();
  await expect(unusedRow.getByRole('checkbox')).toBeChecked();
  expect(requests).toEqual(['single', 'batch']);
});

test('管理後台可逐筆新增已核對的便利商店和飲料店門市', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', 'test-admin-token');
    localStorage.setItem('user', JSON.stringify({ id: 1, name: '測試管理員', is_admin: true }));
  });
  await page.route('**/admin/activities', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/admin/locations', (route) => route.fulfill({ json: { data: [] } }));
  const entries = [
    { brand: '7-11', city: '臺北市', district: '中正區', name: '站前門市', address: '臺北市中正區館前路1號' },
    { brand: 'familymart', city: '新北市', district: '板橋區', name: '板橋店', address: '新北市板橋區文化路2號' },
    { brand: 'kebuke', city: '臺北市', district: '中正區', name: '台北開封店', address: '臺北市中正區開封街一段11號' },
    { brand: '50lan', city: '臺北市', district: '南港區', name: '南港CITYLINK店', address: '臺北市南港區新光里忠孝東路七段369號' },
    { brand: 'coco', city: '臺北市', district: '信義區', name: '台北大巨蛋店', address: '臺北市信義區忠孝東路四段517號' },
  ];
  let added = 0;
  await page.route(/\/admin\/meeting-store-catalog(?:\?|$)/, (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({ json: { data: entries.slice(0, added).map((entry, i) => ({ ...entry, id: i + 1 })), total: added } });
    }
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON()).toEqual(entries[added]);
    return route.fulfill({ status: 201, json: { data: { ...entries[added], id: ++added } } });
  });
  await page.goto('/admin');
  await page.getByRole('button', { name: '門市管理', exact: true }).click();
  await expect(page.getByText('尚未收錄門市')).toBeVisible();
  const form = page.getByRole('form', { name: '新增門市' });
  const brandPicker = form.getByLabel('品牌 *', { exact: true });
  await expect(brandPicker.locator('optgroup[label="便利商店"] option')).toHaveText(['7-ELEVEN', '全家']);
  await expect(brandPicker.locator('optgroup[label="飲料店"] option[value="coco"]')).toHaveText('CoCo 都可');
  const catalog = page.getByRole('group', { name: '門市清單' });
  const rows = catalog.getByRole('listitem');
  for (const [index, store] of entries.entries()) {
    await form.getByLabel('品牌 *', { exact: true }).selectOption(store.brand);
    await form.getByLabel('縣市 *', { exact: true }).selectOption(store.city);
    await form.getByLabel('行政區 *', { exact: true }).selectOption(store.district);
    await form.getByLabel('門市名稱 *', { exact: true }).fill(store.name);
    await form.getByLabel('門市地址 *', { exact: true }).fill(store.address);
    await form.getByRole('button', { name: '新增門市' }).click();
    await expect(rows).toHaveCount(index + 1);
    await expect(rows.last()).toContainText(store.address);
  }
  await expect(rows.first()).toContainText('7-ELEVEN');
  await expect(rows.nth(1)).toContainText('全家');
  await expect(rows.nth(2)).toContainText('可不可熟成茶行');
  await expect(rows.nth(3)).toContainText('50 嵐');
  await expect(rows.last()).toContainText('CoCo 都可');
  await expect(catalog.getByRole('list', { name: '便利商店' }).getByRole('listitem')).toHaveCount(2);
  await expect(catalog.getByRole('list', { name: '飲料店' }).getByRole('listitem')).toHaveCount(3);
});

test('管理後台門市分頁與品牌、地區及店名地址搜尋由 API 處理', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', 'test-admin-token');
    localStorage.setItem('user', JSON.stringify({ id: 1, name: '測試管理員', is_admin: true }));
  });
  await page.route('**/admin/activities', route => route.fulfill({ json: { data: [] } }));
  await page.route('**/admin/locations', route => route.fulfill({ json: { data: [] } }));
  const original = { brand: '7-11', city: '臺北市', district: '中正區', name: '', address: '' };
  const stores = [
    ...Array.from({ length: 26 }, (_, index) => ({
      ...original, id: index + 1, name: '測試門市' + String(index + 1).padStart(2, '0'),
      address: `臺北市中正區館前路${index + 1}號`,
    })),
    { ...original, id: 31, brand: 'familymart', name: '其他品牌', address: '臺北市中正區館前路26號' },
    { ...original, id: 32, city: '基隆市', name: '其他縣市', address: '基隆市中正區館前路26號' },
    { ...original, id: 33, district: '大安區', name: '其他行政區', address: '臺北市大安區館前路26號' },
    { ...original, id: 34, brand: '50lan', name: '50 嵐站前店', address: '臺北市中正區館前路50號' },
    { ...original, id: 35, brand: 'coco', name: 'CoCo 站前店', address: '臺北市中正區館前路51號' },
  ];
  const queries: Array<Record<string, string>> = [];
  await page.route('**/admin/meeting-store-catalog?*', route => {
    const query = Object.fromEntries(new URL(route.request().url()).searchParams);
    queries.push(query);
    const filtered = stores.filter(store =>
      (!query.brand || query.brand === store.brand) && (!query.city || query.city === store.city) &&
      (!query.district || query.district === store.district) &&
      (!query.q || store.name.includes(query.q) || store.address.includes(query.q)),
    );
    const offset = (Number(query.page) - 1) * Number(query.limit);
    return route.fulfill({ json: { data: filtered.slice(offset, offset + Number(query.limit)), total: filtered.length } });
  });

  await page.goto('/admin');
  await page.getByRole('button', { name: '門市管理', exact: true }).click();
  const filters = page.getByRole('group', { name: '門市篩選' });
  const city = filters.getByLabel('縣市', { exact: true });
  const district = filters.getByLabel('行政區', { exact: true });
  const search = filters.getByRole('searchbox');
  const brandPicker = filters.getByLabel('品牌', { exact: true });
  await expect(brandPicker.locator('optgroup[label="便利商店"] option')).toHaveText(['7-ELEVEN', '全家']);
  await expect(brandPicker.locator('optgroup[label="飲料店"] option[value="50lan"]')).toHaveText('50 嵐');
  const catalog = page.getByRole('group', { name: '門市清單' });
  const convenience = catalog.getByRole('list', { name: '便利商店' });
  const beverages = catalog.getByRole('list', { name: '飲料店' });
  const rows = catalog.getByRole('listitem');
  const pagination = page.getByRole('navigation', { name: '門市分頁' });
  const next = pagination.getByRole('button', { name: '下一頁' });
  const previous = pagination.getByRole('button', { name: '上一頁' });
  await expect(rows).toHaveCount(25);
  expect(queries).toEqual([{ page: '1', limit: '25' }]);
  await expect(previous).toBeDisabled();
  await expect(beverages).toHaveCount(0);
  await next.click();
  await expect(rows).toHaveCount(6);
  await expect(convenience.getByRole('listitem')).toHaveCount(4);
  await expect(beverages.getByRole('listitem')).toHaveCount(2);
  expect(queries.at(-1)).toEqual({ page: '2', limit: '25' });
  await expect(next).toBeDisabled();
  await previous.click();
  await expect(rows).toHaveCount(25);

  await filters.getByLabel('品牌', { exact: true }).selectOption('7-11');
  await city.selectOption('臺北市');
  await district.selectOption('中正區');
  await expect(page.getByText('共 26 筆門市', { exact: true })).toBeVisible();
  await next.click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('測試門市26');
  expect(queries.at(-1)).toEqual({ brand: '7-11', city: '臺北市', district: '中正區', page: '2', limit: '25' });
  await search.fill('館前路26號');
  await expect.poll(() => queries.at(-1)).toEqual({
    brand: '7-11', city: '臺北市', district: '中正區', q: '館前路26號', page: '1', limit: '25',
  });
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('測試門市26');
  await search.fill('測試門市03');
  await expect(rows.first()).toContainText('測試門市03');
  await city.selectOption('基隆市');
  await expect(district).toHaveValue('');
  await expect(page.getByText('沒有符合條件的門市')).toBeVisible();
  await filters.getByRole('button', { name: '清除篩選' }).click();
  await expect(rows).toHaveCount(25);
  await expect(district).toBeDisabled();
  expect(queries.at(-1)).toEqual({ page: '1', limit: '25' });
  for (const [brand, name] of [['50lan', '50 嵐站前店'], ['coco', 'CoCo 站前店']]) {
    await filters.getByLabel('品牌', { exact: true }).selectOption(brand);
    await expect(rows).toHaveCount(1);
    await expect(convenience).toHaveCount(0);
    await expect(beverages).toBeVisible();
    await expect(rows.first()).toContainText(name);
    expect(queries.at(-1)).toEqual({ brand, page: '1', limit: '25' });
  }
});

test('管理後台地點可合併縣市、行政區、名稱或地址搜尋', async ({ page }) => {
  const locations = [
    { id: 4, name: '臺北車站東門', address: '100 台北市中正區北平西路3號', city: '臺北市', district: '中正區' },
    { id: 3, name: '大安捷運站', address: '臺北市大安區信義路四段2號', city: '臺北市', district: '大安區' },
    { id: 2, name: '基隆海洋廣場', address: '基隆市中正區忠一路', city: '基隆市', district: '中正區' },
    { id: 1, name: '便利商店門市', address: '各門市', city: null, district: null },
    { id: 5, name: '舊集合點', address: '中正區北平西路3號', city: null, district: null },
    { id: 6, name: '市區集合點', address: '臺北市民生路1號', city: '臺北市', district: null },
  ].map((location) => ({ ...location, latitude: 25.04, longitude: 121.51 }));
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', 'test-admin-token');
    localStorage.setItem('user', JSON.stringify({ id: 1, name: '測試管理員', is_admin: true }));
  });
  await page.route('**/admin/activities', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/admin/locations', (route) => route.fulfill({ json: { data: locations } }));
  await page.goto('/admin');
  await page.getByRole('button', { name: '地點管理' }).click();

  const city = page.getByLabel('縣市', { exact: true });
  const district = page.getByLabel('行政區', { exact: true });
  const search = page.getByRole('searchbox', { name: '搜尋地點名稱或地址' });
  const rows = page.getByRole('table').locator('tbody tr');
  await expect(rows).toHaveCount(6);
  await expect(district).toBeDisabled();
  await expect(rows.getByText('地區未標記', { exact: true })).toHaveCount(2);

  await search.fill('台北車站');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('臺北車站東門');
  await search.fill('信義路四段２號');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('大安捷運站');

  await city.selectOption('臺北市');
  await district.selectOption('中正區');
  await expect(page.getByText('找不到符合條件的地點')).toBeVisible();
  await search.fill('');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('臺北市 中正區');
  await expect(rows.first().getByText('100 台北市中正區北平西路3號', { exact: true }).filter({ visible: true })).toBeVisible();
  await city.selectOption('基隆市');
  await expect(district).toHaveValue('');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('基隆海洋廣場');

  await district.selectOption('中正區');
  await city.selectOption({ label: '地區未標記' });
  await expect(district).toHaveValue('');
  await expect(district).toBeDisabled();
  await expect(rows).toHaveCount(2);
  await expect(rows.getByText('地區未標記', { exact: true })).toHaveCount(2);

  await search.fill('便利商店');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('便利商店門市');
  await search.fill('北平西路');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('舊集合點');
  await search.fill('大安捷運站');
  await expect(page.getByText('找不到符合條件的地點')).toBeVisible();

  await page.getByRole('button', { name: '清除篩選' }).click();
  await expect(rows).toHaveCount(6);
  await expect(city).toHaveValue('');
  await expect(district).toBeDisabled();
  await expect(search).toHaveValue('');
  await page.getByRole('button', { name: '揪團活動管理' }).click();
  await page.getByRole('button', { name: '新增活動' }).click();
  await expect(page.locator('select option').filter({ hasText: '便利商店門市' })).toHaveCount(1);
});

test('管理後台補填地區會儲存原地點並更新未標記與地區篩選結果', async ({ page }) => {
  const original = {
    id: 5, name: '舊集合點', address: '地點待補', latitude: 25.0479012, longitude: 121.517,
    city: null, district: null,
  };
  const updated = { ...original, address: '臺北市中正區北平西路3號', city: '臺北市', district: '中正區' };
  const other = { ...original, id: 6, name: '其他未標記集合點' };
  let saved = original as typeof original | typeof updated;
  let updateRequests = 0;
  let createRequests = 0;
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', 'test-admin-token');
    localStorage.setItem('user', JSON.stringify({ id: 1, name: '測試管理員', is_admin: true }));
  });
  await page.route('**/admin/activities', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/admin/locations', (route) => {
    if (route.request().method() === 'POST') createRequests++;
    return route.fulfill({ json: { data: [saved, other], total: 2 } });
  });
  await page.route('**/admin/locations/5', (route) => {
    expect(route.request().method()).toBe('PUT');
    const body = route.request().postDataJSON();
    expect(body).toEqual({
      name: original.name, latitude: original.latitude, longitude: original.longitude,
      city: updated.city, district: updated.district,
      address: updateRequests === 0 ? '臺中市東區台灣大道1號' : '北平西路3號',
    });
    if (++updateRequests === 1) {
      return route.fulfill({
        status: 400, json: { error: '地址中的縣市或行政區與選擇的地區不符', code: 'VALIDATION_ERROR' },
      });
    }
    saved = updated;
    return route.fulfill({ json: { data: saved } });
  });

  await page.goto('/admin');
  await page.getByRole('button', { name: '地點管理' }).click();
  const filterCity = page.locator('#meeting-city');
  const filterDistrict = page.locator('#meeting-district');
  const rows = page.getByRole('table').locator('tbody tr');
  await filterCity.selectOption({ label: '地區未標記' });
  await expect(rows).toHaveCount(2);
  await rows.filter({ has: page.getByText(original.name, { exact: true }) }).getByRole('button', { name: '編輯' }).click();

  const form = page.getByRole('form', { name: '編輯地點' });
  const name = form.getByLabel('地點名稱 *', { exact: true });
  const city = form.getByLabel('縣市 *', { exact: true });
  const district = form.getByLabel('行政區 *', { exact: true });
  const address = form.getByLabel('地址 *', { exact: true });
  const save = form.getByRole('button', { name: '儲存地點' });
  await expect(name).toHaveValue(original.name);
  await expect(address).toHaveValue(original.address);
  await expect(save).toBeDisabled();
  await city.selectOption('臺北市');
  await district.selectOption('中正區');
  await address.fill('臺中市東區台灣大道1號');
  await save.click();
  await expect(page.getByText('地址中的縣市或行政區與選擇的地區不符', { exact: true })).toBeVisible();
  await expect(address).toHaveValue('臺中市東區台灣大道1號');
  await expect(rows).toHaveCount(2);
  await address.fill('北平西路3號');
  await save.click();
  await expect(form).toHaveCount(0);
  await expect(filterCity.locator('option:checked')).toHaveText('地區未標記');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(other.name);

  await filterCity.selectOption('臺北市');
  await filterDistrict.selectOption('中正區');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(updated.name);
  await expect(rows.first().getByText(updated.address, { exact: true }).filter({ visible: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: '地點管理' }).click();
  await expect(rows).toHaveCount(2);
  expect(updateRequests).toBe(2);
  expect(createRequests).toBe(0);
});

test('管理後台品牌篩選可搭配搜尋與舊期別，全選只包含可見結果', async ({ page }) => {
  const activity = (id: number, title: string, store_brand?: string | null) => ({
    id, title, store_brand, target_count: 2, location_name: '台北車站', creator_name: '測試管理員',
  });
  const recurring = (id: number, promotion_starts_at: string, promotion_ends_at: string | null = null) => ({
    ...activity(id, '每月6號好咖日', 'familymart'), promotion_starts_at, promotion_ends_at,
    metadata: JSON.stringify({ source: 'recurring', product_name: '每月6號好咖日', deal_type: '買6送6' }),
  });
  let rows = [
    activity(81, '桌派對', null),
    recurring(82, '2026-11-05T16:00:00Z'),
    activity(83, '精品拿鐵', '7-11'),
    activity(84, '羽毛球雙打', ''),
    activity(85, '星巴克優惠', '星巴克'),
    activity(86, '跑步團', '  '),
    activity(87, '精品美式', '7-11'),
    activity(88, '散步團'),
    recurring(80, '2026-12-05T16:00:00Z', '2026-12-06T16:00:00Z'),
    activity(89, ' 每月6號好咖日 ', '7-11'),
    activity(90, '散步團', null),
    activity(91, '散步團', ''),
  ];
  let empty = false;
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', 'test-admin-token');
    localStorage.setItem('user', JSON.stringify({ id: 1, name: '測試管理員', is_admin: true }));
  });
  await page.route('**/admin/activities', (route) => route.fulfill({ json: { data: empty ? [] : rows } }));
  await page.route('**/admin/locations', (route) => route.fulfill({ json: { data: [] } }));
  await page.route('**/admin/activities/batch-delete', (route) => {
    const { ids } = route.request().postDataJSON();
    expect(ids).toEqual([80]);
    rows = rows.filter((activity) => !ids.includes(activity.id));
    return route.fulfill({ json: { success: true, deleted: ids.length } });
  });

  await page.goto('/admin');
  const showOlder = page.getByRole('switch', { name: '顯示舊期別' });
  const switchLabel = page.getByText('顯示舊期別', { exact: true });
  const brand = page.getByRole('combobox', { name: '品牌', exact: true });
  await expect(showOlder).not.toBeChecked();
  await expect(brand.locator('option')).toHaveText(['全部品牌', '7-ELEVEN', '全家', '星巴克', '未設定品牌']);
  await expect(brand.locator('option:checked')).toHaveText('全部品牌');
  const table = page.getByRole('table');
  const groups = table.locator('tbody');
  await expect(groups.locator('th[scope="rowgroup"]')).toHaveText([
    '7-ELEVEN 3 筆', '全家 1 筆', '星巴克 1 筆', '未設定品牌 4 筆',
  ]);
  for (const [group, titles] of [
    ['7-ELEVEN', ['精品拿鐵', '精品美式', '每月6號好咖日 #89']],
    ['全家', ['每月6號好咖日 #80']],
    ['星巴克', ['星巴克優惠']],
    ['未設定品牌', ['桌派對', '羽毛球雙打', '跑步團', '散步團 #91']],
  ] as const) {
    const section = groups.filter({ has: page.locator('th[scope="rowgroup"]').filter({ hasText: group }) });
    await expect(section.getByRole('checkbox')).toHaveCount(titles.length);
    for (const title of titles) {
      await expect(section.getByRole('checkbox', { name: `選取 ${title}` })).toBeVisible();
    }
  }

  const selectAll = table.getByRole('checkbox', { name: '全選活動' });
  const latest = table.getByRole('row').filter({ hasText: '最新期別' });
  await expect(latest).toHaveCount(1);
  await expect(latest).toContainText('開始 2026/12/06');
  await expect(latest).toContainText('截止 2026/12/06');
  const familymart = groups.filter({ has: page.locator('th[scope="rowgroup"]').filter({ hasText: '全家' }) });
  const latestBox = familymart.getByRole('checkbox', { name: '選取 每月6號好咖日 #80' });
  const olderBox = familymart.getByRole('checkbox', { name: '選取 每月6號好咖日 #82' });
  await expect(olderBox).toHaveCount(0);
  await latestBox.check();
  await expect(page.getByRole('button', { name: '刪除已選 (1)' })).toBeVisible();
  await selectAll.check();
  await expect(groups.getByRole('checkbox', { checked: true })).toHaveCount(9);
  await switchLabel.click();
  await expect(showOlder).toBeChecked();
  await expect(groups.locator('th[scope="rowgroup"]')).toHaveText([
    '7-ELEVEN 3 筆', '全家 2 筆', '星巴克 1 筆', '未設定品牌 6 筆',
  ]);
  await expect(familymart.getByRole('checkbox').first()).toHaveAttribute('value', '80');
  await expect(olderBox).toBeVisible();
  const olderRow = familymart.getByRole('row').filter({ has: page.getByRole('checkbox', { name: '選取 每月6號好咖日 #82' }) });
  await expect(olderRow).toContainText('開始 2026/11/06');
  await expect(olderBox).not.toBeChecked();
  await expect(selectAll).not.toBeChecked();
  await selectAll.check();
  await expect(olderBox).toBeChecked();
  await expect(groups.getByRole('checkbox', { checked: true })).toHaveCount(12);
  await expect(page.getByRole('button', { name: '刪除已選 (12)' })).toBeVisible();
  await switchLabel.click();
  await expect(showOlder).not.toBeChecked();
  await expect(olderBox).toHaveCount(0);
  await expect(selectAll).toBeChecked();
  await expect(groups.getByRole('checkbox', { checked: true })).toHaveCount(9);
  await expect(page.getByRole('button', { name: '刪除已選 (9)' })).toBeVisible();
  await switchLabel.click();
  await expect(olderBox).not.toBeChecked();
  await switchLabel.click();
  await selectAll.uncheck();
  await expect(groups.getByRole('checkbox', { checked: true })).toHaveCount(0);

  const search = page.getByRole('searchbox', { name: '搜尋活動名稱或 ID' });
  await search.fill(' 好咖日 ');
  await expect(groups.locator('th[scope="rowgroup"]')).toHaveText(['7-ELEVEN 1 筆', '全家 1 筆']);
  await selectAll.check();
  await expect(groups.getByRole('checkbox', { checked: true })).toHaveCount(2);
  await brand.selectOption({ label: '全家' });
  await expect(groups.locator('th[scope="rowgroup"]')).toHaveText(['全家 1 筆']);
  await expect(latestBox).toBeChecked();
  await expect(groups.getByRole('checkbox', { checked: true })).toHaveCount(1);
  await search.fill('＃８２');
  await expect(page.getByRole('status')).toHaveText('沒有符合條件的活動');
  await expect(table).toHaveCount(0);
  await expect(page.getByRole('button', { name: /刪除已選/ })).toHaveCount(0);

  await switchLabel.click();
  await expect(groups.locator('th[scope="rowgroup"]')).toHaveText(['全家 1 筆']);
  await expect(olderBox).toBeVisible();
  await expect(latestBox).toHaveCount(0);
  await brand.selectOption({ label: '7-ELEVEN' });
  await expect(page.getByRole('status')).toHaveText('沒有符合條件的活動');
  await brand.selectOption({ label: '全家' });
  await selectAll.check();
  await expect(olderBox).toBeChecked();
  await search.fill('80');
  await expect(latestBox).toBeVisible();
  await expect(latestBox).not.toBeChecked();
  await search.fill('#82');
  await expect(olderBox).not.toBeChecked();
  await selectAll.check();
  await switchLabel.click();
  await expect(page.getByRole('status')).toHaveText('沒有符合條件的活動');
  await expect(page.getByRole('button', { name: /刪除已選/ })).toHaveCount(0);

  await page.getByRole('button', { name: '清除搜尋' }).click();
  await expect(search).toHaveValue('');
  await brand.selectOption({ label: '未設定品牌' });
  await expect(groups.locator('th[scope="rowgroup"]')).toHaveText(['未設定品牌 4 筆']);
  await selectAll.check();
  await expect(groups.getByRole('checkbox', { checked: true })).toHaveCount(4);
  await brand.selectOption({ label: '全部品牌' });
  await expect(groups.getByRole('checkbox')).toHaveCount(9);
  await expect(selectAll).not.toBeChecked();
  await brand.selectOption({ label: '全家' });
  await search.fill('好咖日');
  await selectAll.check();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: '刪除已選 (1)' }).click();
  await expect(olderBox).toBeVisible();
  await expect(groups.getByRole('checkbox', { checked: true })).toHaveCount(0);

  empty = true;
  await page.reload();
  await expect(page.getByText('暫無揪團活動')).toBeVisible();
  await expect(table).toHaveCount(0);
});

/**
 * 買一送一揪團網站 E2E 測試
 * 雙帳號交叉測試：揪團、審核、評分
 */

test('首頁依品牌篩選優惠，切換品牌會重設顯示筆數', async ({ page }) => {
  const data = Array.from({ length: 8 }, (_, index) => ({
    id: index + 1, title: `咖啡優惠 ${index + 1}`, store_brand: index ? '7-11' : 'familymart',
    promotion_ends_at: null,
  }));
  await page.route('**/promotions', route => route.fulfill({ json: { data } }));
  await page.goto('/');
  const offers = page.getByRole('region', { name: '咖啡優惠' });
  const cards = offers.getByRole('article');
  await expect(cards).toHaveCount(6);
  await offers.getByRole('button', { name: '7-ELEVEN' }).click();
  await expect(offers.getByRole('article', { name: '咖啡優惠 1' })).toHaveCount(0);
  await offers.getByRole('button', { name: '顯示更多優惠' }).click();
  await expect(cards).toHaveCount(7);
  const family = offers.getByRole('button', { name: '全家' });
  await family.click();
  await expect(family).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(1);
  await expect(cards.getByRole('link')).toHaveAttribute('href', '/matches/create?activity_id=1');
  await offers.getByRole('button', { name: '全部' }).click();
  await expect(cards).toHaveCount(6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('個人資料只查詢自己的揪團一次，統計排除未核准的報名', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', 'profile-test-token');
    localStorage.setItem('user', JSON.stringify({ id: 1, name: '測試用戶', social_provider: 'google' }));
  });
  const data = [
    { id: 1, organizer_id: 1, status: 'completed', activity: { title: '我發起的揪團' } },
    { id: 2, organizer_id: 2, status: 'completed', participation_status: 'approved', activity: { title: '已參與' } },
    { id: 3, organizer_id: 2, status: 'completed', participation_status: 'rejected', activity: { title: '未核准' } },
    { id: 4, organizer_id: 2, status: 'open', participation_status: 'pending', activity: { title: '等待核准' } },
  ];
  const requests: string[] = [];
  await page.route('**/matches?*', route => {
    requests.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: { data } });
  });
  await page.goto('/profile');
  await expect(page.locator('dd')).toHaveText(['1', '1', '2']);
  await expect(page.getByRole('link', { name: /等待核准/ })).toContainText('待審核');
  expect(requests).toEqual(['/user/matches']);
});

test('優惠幅度優先，同等優惠依期限排序，台灣午夜後自動移除到期優惠', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-13T15:59:40Z') });
  const data = [
    ...Array.from({ length: 7 }, (_, i) => ({
      id: i + 1, store_brand: '7-11', title: `美式買一送一 ${i}`, promotion_ends_at: null,
    })),
    { id: 8, store_brand: '7-11', title: '厚乳拿鐵買一送一', promotion_ends_at: '2026-12-15T16:00:00Z' },
    { id: 9, store_brand: '7-11', title: '拿鐵買一送一', promotion_ends_at: '2026-12-14T16:00:00Z' },
    { id: 10, store_brand: 'familymart', title: '冰咖啡買一送一', promotion_ends_at: '2026-12-13T16:00:00Z' },
    { id: 11, store_brand: '7-11', title: '過期優惠', promotion_ends_at: '2026-12-12T16:00:00Z' },
  ];
  await page.route('**/promotions', route => route.fulfill({ json: { data } }));
  await page.goto('/');
  const cards = page.getByRole('region', { name: '咖啡優惠' }).getByRole('article');
  await expect(cards).toHaveCount(6);
  await expect(cards.first()).toContainText('冰咖啡');
  await expect(cards.first()).toContainText(/12月13日\s+23:59/);
  await expect(cards.first()).toContainText('今天到期');
  await expect(cards.nth(1)).toContainText('明天到期');
  await expect(cards.nth(2)).toContainText('後天到期');
  await expect(cards.nth(3)).not.toContainText('到期');
  await page.getByRole('button', { name: '全家' }).click();
  await expect(cards).toHaveCount(1);
  await page.clock.fastForward(31_000);
  await expect(cards).toHaveCount(6);
  await expect(cards.first()).toContainText(/12月14日\s+23:59/);
  await expect(cards.first()).toContainText('今天到期');
  await expect(page.getByText('冰咖啡買一送一')).toHaveCount(0);
});

test('買一送一排在有期限的滿額贈之前，購買期限和票券兌換期分開顯示', async ({ page }) => {
  const gift = (id: number, title: string, price: number, extra = {}) => ({
    id, title, store_brand: '7-11', promotion_ends_at: null,
    metadata: JSON.stringify({ deal_type: `買一送一(${price}元/杯)`, purchase_condition: 'announcement',
      purchase_url: 'https://giftshop-tw.line.me/products/123', ...extra }),
  });
  const data = [
    { id: 1, title: '精品咖啡', store_brand: '7-11', promotion_ends_at: '2099-12-31T16:00:00Z',
      metadata: JSON.stringify({ deal_type: '滿250元送濾掛咖啡' }) },
    gift(2, '熱美式', 33, { availability: 'unavailable', redemption_days: 50 }),
    gift(3, '熱拿鐵', 55, { availability: 'available', redemption_end_date: '2099-12-31' }),
    gift(4, '珍珠歐蕾', 38, { availability: 'available', redemption_end_date: '2099-12-31' }),
    gift(5, '厚乳拿鐵', 43, { availability: 'sold_out' }),
    { id: 6, title: '精品美式100杯送45杯', store_brand: '7-11', promotion_ends_at: null },
  ];
  await page.route('**/promotions', route => route.fulfill({ json: { data } }));
  await page.goto('/');
  const cards = page.locator('#coffee-offers article');
  await expect(cards.locator('h3')).toHaveText(['珍珠歐蕾', '熱拿鐵', '精品美式100杯送45杯', '精品咖啡']);
  await expect(cards.first()).toContainText('購買期限依通路公告');
  await expect(cards.first()).toContainText('票券兌換至 2099/12/31');
  await expect(cards.first()).not.toContainText('優惠有效期限');
  await expect(cards.last()).toContainText('優惠有效期限');
  await expect(page.locator('#coffee-offers')).not.toContainText(/暫時無法購買|補貨中/);
  data[1] = gift(2, '熱美式', 33, { availability: 'available', redemption_days: 50 });
  await page.reload();
  await expect(cards.first()).toContainText('熱美式');
  await expect(cards.first()).toContainText('購買日起 50 天內兌換');
  await expect(cards).toHaveCount(5);
  await page.evaluate(() => {
    localStorage.setItem('auth_token', 'stock-test-token');
    localStorage.setItem('user', JSON.stringify({ id: 1, name: '測試用戶' }));
  });
  await page.route('**/activities?*', route => route.fulfill({ json: { data } }));
  await page.goto('/matches/create?activity_id=5');
  await expect(page.getByText('這項優惠目前無法發起揪團，請選擇其他活動。')).toBeVisible();
  const select = page.getByLabel('選擇活動');
  await expect(select.locator('option[value="5"]')).toHaveCount(0);
  await expect(select.locator('option[value="2"]')).toHaveCount(1);
});

test('萊爾富與 OK 超商可篩選、查看兌換期限及選擇開團', async ({ page }) => {
  const data = [
    ['hilife','大杯特濃美式','第2杯5元（2杯60元）','門市直購'],
    ['hilife','大杯美式','買30送30（60杯1350元）','萊爾富來送禮'],
    ['okmart','大杯極淬莊園拿鐵','買10送10（32.5元/杯）','OKmall'],
    ['7-11','熱拿鐵','買一送一','LINE 禮物'],
    ['familymart','拿鐵','第2杯半價','全家 APP'],
    ['pxmart','精品美式','14杯369元（原價630元）','全聯分批取'],
  ].map(([store_brand,product_name,deal_type,purchase_channel],i)=>({
    id:i+1,store_brand,title:'['+store_brand+'] '+product_name,
    metadata:JSON.stringify({product_name,deal_type,purchase_channel,
      eligibility:i===2?'限 APP 會員，同品項':null,redemption_end_date:i===1?'2027-11-05':null,
      source_url:i===2?'https://okapp.ok-net.com.tw/mailbox/6904':null}),
  }));
  await page.addInitScript(() => {
    localStorage.setItem('auth_token','store-test');
    localStorage.setItem('user', JSON.stringify({id:1,name:'測試用戶'}));
  });
  for (const path of ['**/promotions','**/activities?*']) {
    await page.route(path,route=>route.fulfill({json:{data}}));
  }
  await page.goto('/');
  const area=page.locator('#coffee-offers');
  const cards=area.locator('article');
  await expect(cards.locator('h3')).toHaveText(['熱拿鐵','大杯極淬莊園拿鐵','大杯美式','大杯特濃美式','精品美式','拿鐵']);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await area.getByRole('button',{name:'萊爾富',exact:true}).click();
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText('票券兌換至 2027/11/05');
  await area.getByRole('button',{name:'OK 超商',exact:true}).click();
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('限 APP 會員，同品項');
  await expect(cards.getByRole('link',{name:'查看活動說明'})).toHaveAttribute('href','https://okapp.ok-net.com.tw/mailbox/6904');
  await cards.getByRole('link',{name:'用這個優惠揪團'}).click();
  const select=page.getByLabel('選擇活動');
  await expect(select).toHaveValue('3');
  await expect(select.locator('optgroup[label="OK 超商"] option')).toContainText('OKmall');
  await select.selectOption('2');
  await expect(select.locator('optgroup[label="萊爾富"] option').first()).toContainText('萊爾富來送禮');
  await expect(page.getByText('票券兌換至 2027/11/05')).toBeVisible();
  await expect(page.getByLabel('門市名稱 *')).toBeVisible();
});

test('超市咖啡按整組折扣排序，全聯與美廉社可篩選並帶入開團', async ({ page }) => {
  const data = [
    ['pxmart','精品美式','14杯369元（原價630元）','全聯分批取'],
    ['simplemart','特大杯經典拿鐵','買10送12','美廉社 APP'],
    ['7-11','大杯拿鐵','買一送一','LINE 禮物'],
    ['familymart','特濃拿鐵','第二杯半價','門市直購'],
  ].map(([store_brand,product_name,deal_type,purchase_channel],i) => ({
    id:i+1, store_brand, title:'[' + store_brand + '] ' + product_name,
    metadata: JSON.stringify({ product_name, deal_type, purchase_channel, redemption_days:i===0?120:null }),
  }));
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', 'market-test');
    localStorage.setItem('user', JSON.stringify({ id: 1, name: '測試用戶' }));
  });
  for (const path of ['**/promotions','**/activities?*']) {
    await page.route(path, route => route.fulfill({ json: { data } }));
  }
  await page.goto('/');
  const area = page.locator('#coffee-offers');
  const cards = area.locator('article');
  await expect(cards.locator('h3')).toHaveText(['特大杯經典拿鐵','大杯拿鐵','精品美式','特濃拿鐵']);
  await area.getByRole('button',{name:'美廉社',exact:true}).click();
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('美廉社 APP');
  await area.getByRole('button',{name:'全聯',exact:true}).click();
  await expect(cards).toContainText('全聯分批取');
  await expect(cards).toContainText('購買日起 120 天內兌換');
  await cards.getByRole('link',{name:'用這個優惠揪團'}).click();
  const select = page.getByLabel('選擇活動');
  await expect(select).toHaveValue('1');
  await expect(select.locator('optgroup[label="全聯"] option')).toContainText('全聯分批取');
  await select.selectOption('2');
  await expect(select.locator('optgroup[label="美廉社"] option')).toContainText('美廉社 APP');
  await expect(page.getByLabel('門市名稱 *')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('官方合購優惠依整組折扣排序，通路與會員資格在首頁和開團時可見', async ({ page }) => {
  const item = (id: number, title: string, deal_type: string, purchase_channel: string, eligibility?: string) => ({
    id, title, store_brand: id === 1 ? '7-11' : 'familymart',
    promotion_ends_at: '2099-12-31T16:00:00.000Z',
    metadata: JSON.stringify({ deal_type, purchase_channel, eligibility, source: 'official' }),
  });
  const data = [
    item(1,'特選美式','第2杯7折','門市直購'),
    item(2,'大拿鐵','買10杯送2杯','全家 APP','限會員'),
    item(3,'熱拿鐵','第二杯半價','門市直購'),
    item(4,'單品美式','買一送一','Health GO','需健康幣兌換優惠券'),
    item(5,'阿里山美式','第2杯10元（2杯90元）','門市直購'),
    item(6,'特濃拿鐵','2杯88折','全家 APP'),
    item(7,'特選拿鐵','買一送一','全家 APP','限全家會員'),
  ];
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', 'channel-test');
    localStorage.setItem('user', JSON.stringify({ id: 1, name: '測試用戶' }));
  });
  await page.route('**/promotions', route => route.fulfill({ json: { data } }));
  await page.route('**/activities?*', route => route.fulfill({ json: { data } }));
  await page.goto('/');
  const cards = page.locator('#coffee-offers article');
  await expect(cards.locator('h3')).toHaveText(['特選拿鐵','阿里山美式','熱拿鐵','大拿鐵','特選美式','特濃拿鐵']);
  await expect(page.locator('#coffee-offers')).not.toContainText(/Health GO|健康幣/);
  await expect(cards.first()).toContainText('限全家會員');
  await expect(cards.nth(3)).toContainText('全家 APP');
  await expect(cards.nth(4)).toContainText('門市直購');
  await cards.first().getByRole('link', {name:'用這個優惠揪團'}).click();
  await expect(page.getByLabel('選擇活動')).toHaveValue('7');
  await expect(page.getByLabel('選擇活動').locator('option[value="4"]')).toHaveCount(0);
  await expect(page.getByText('限全家會員')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('訪客可重試載入優惠，OAuth 登入後回到原優惠開團', async ({ page, baseURL }) => {
  const offer = { id: 901, title: '訪客拿鐵買一送一', store_brand: '7-11',
    promotion_ends_at: '2099-05-08T16:00:00.000Z' };
  const undated = { id: 902, title: '訪客美式優惠', store_brand: 'familymart', promotion_ends_at: null };
  const recurring = {
    id: 903,
    title: '[familymart] 全家好咖日',
    store_brand: 'familymart',
    promotion_ends_at: null,
    metadata: JSON.stringify({ product_name: '全家咖啡每月6號好咖日', source: 'recurring' }),
  };
  const anotherRecurring = {
    id: 904,
    title: '每月 16 日咖啡優惠',
    store_brand: '7-11',
    promotion_ends_at: null,
    metadata: JSON.stringify({ source: 'recurring' }),
  };
  let attempts = 0;
  await page.route('**/promotions', (route) => {
    attempts++;
    return attempts === 1
      ? route.fulfill({ status: 503, json: { error: '優惠暫時無法載入', code: 'UPSTREAM_ERROR' } })
      : route.fulfill({ json: { data: [offer, undated, recurring, anotherRecurring] } });
  });
  await mockGoogleRedirect(page, baseURL, 'test-code');
  await page.route('**/auth/exchange-code', (route) => route.fulfill({
    json: {
      access_token: 'test-token', refresh_token: 'test-refresh', user: {
        id: 1, name: '測試用戶', social_id: 'test', social_provider: 'google', email: 'test@example.test',
      },
    },
  }));
  await page.route('**/activities?*', (route) => route.fulfill({ json: { data: [offer] } }));

  await page.goto('/');
  await expect(page.getByRole('navigation').getByRole('link', { name: '登入', exact: true })).toBeVisible();
  const offers = page.getByRole('region', { name: '咖啡優惠' });
  await page.getByRole('link', { name: '看咖啡優惠' }).click();
  await expect(page).toHaveURL(/#coffee-offers$/);
  await expect(offers.getByRole('alert')).toHaveText(/優惠暫時無法載入/);
  await page.getByRole('button', { name: '重新載入優惠' }).click();
  const datedCard = offers.getByRole('article', { name: offer.title });
  await expect(datedCard.getByText(/有效期限\s+5月8日\s+23:59/)).toBeVisible();
  const undatedCard = offers.getByRole('article', { name: undated.title });
  await expect(undatedCard.getByText('來源未提供優惠期限', { exact: true })).toBeVisible();
  const recurringCard = offers.getByRole('article', { name: '全家咖啡每月6號好咖日' });
  await expect(recurringCard.getByText('每月 6 號', { exact: true })).toBeVisible();
  await expect(recurringCard.getByText('來源未提供優惠期限', { exact: true })).toHaveCount(0);
  await expect(offers.getByRole('article', { name: anotherRecurring.title })
    .getByText('每月 16 號', { exact: true })).toBeVisible();
  await datedCard.getByRole('link', { name: '登入後用這個優惠揪團' }).click();
  await expect(page).toHaveURL(/\/login\?redirect=/);
  await page.getByRole('button', { name: /Google/ }).click();
  await expect(page).toHaveURL(/\/matches\/create\?activity_id=901$/);
  await expect(page.getByLabel('選擇活動')).toHaveValue('901');
  await expect(page.getByText(/優惠有效期限\s+5月8日\s+23:59/)).toBeVisible();
});

test('建立揪團按品牌分組，並預選首頁最新的週期優惠', async ({ page, baseURL }) => {
  const campaign = "Let's Café 咖啡 每月6號好咖日";
  const latestTitle = "Let's Café 咖啡 每月 6 日好咖日";
  const offer = (
    id: number,
    productName: string,
    startsAt: string,
    { brand = 'familymart', deal = '買6送6', source = 'recurring' } = {},
  ) => ({
    id,
    title: productName,
    target_count: 2,
    location_name: '便利商店門市',
    store_brand: brand,
    promotion_starts_at: startsAt,
    promotion_ends_at: null,
    metadata: JSON.stringify({ product_name: productName, deal_type: deal, source }),
  });

  const promotions = [
    offer(961, campaign, '2026-05-05T16:00:00Z'),
    offer(962, campaign, '2026-11-05T16:00:00Z'),
    offer(963, '每月6號燕麥拿鐵優惠', '2026-12-05T16:00:00Z'),
    offer(964, campaign, '2026-12-05T16:00:00Z', { brand: '7-11' }),
    offer(965, campaign, '2026-12-05T16:00:00Z', { deal: '買3送3' }),
    offer(966, '一般美式優惠', '2026-12-05T16:00:00Z', { source: 'cpok' }),
    offer(967, '一般美式優惠', '2026-12-05T16:00:00Z', { source: 'cpok' }),
    offer(958, latestTitle, '2026-12-05T16:00:00Z'),
  ];
  const coffeeDeals = [
    offer(980, '[7-11] 精品拿鐵100杯送45杯', '2026-12-05T16:00:00Z', { brand: '7-11', source: 'cpok', deal: '9,000元(平均63元/件)' }),
    offer(981, '[7-11] 精品美式100杯送45杯', '2026-12-05T16:00:00Z', { brand: '7-11', source: 'cpok', deal: '8,000元(平均56元/件)' }),
    offer(982, '[7-11] 大杯熱精品拿鐵', '2026-12-05T16:00:00Z', { brand: '7-11', source: 'cpok', deal: '買一送一(55元/杯)' }),
    offer(983, '[7-11] 精品咖啡', '2026-12-05T16:00:00Z', { brand: '7-11', source: 'cpok', deal: '滿250元送濾掛咖啡(可累贈)' }),
    offer(984, '[7-11] 特大杯熱濃萃美式', '2026-12-05T16:00:00Z', { brand: '7-11', source: 'cpok', deal: '買一送一(33元/杯)' }),
    offer(985, '[7-11] 大杯熱珍珠歐蕾', '2026-12-05T16:00:00Z', { brand: '7-11', source: 'cpok', deal: '買一送一(38元/杯)' }),
    offer(986, '[7-11] 中杯熱厚乳拿鐵', '2026-12-05T16:00:00Z', { brand: '7-11', source: 'cpok', deal: '買一送一(43元/杯)' }),
    offer(987, '[familymart] 450毫升冰冷萃燕麥奶拿鐵無糖', '2026-12-05T16:00:00Z', { source: 'cpok', deal: '' }),
    offer(988, '[7-11] 冰糖焦糖瑪奇朵 12oz', '2026-12-05T16:00:00Z', { brand: '7-11', source: 'cpok', deal: '' }),
    offer(989, '[7-11] 山霧特調 Iced Mocha', '2026-12-05T16:00:00Z', { brand: '7-11', source: 'cpok', deal: '' }),
  ];
  const betterDeal = offer(992, '特大杯冰美式', '2026-12-05T16:00:00Z', { brand: '7-11', source: 'cpok', deal: '買1杯送2杯' });
  let includeBetterDeal = false;
  const availableOffers = () => [...promotions, ...coffeeDeals, ...(includeBetterDeal ? [betterDeal] : [])];
  await page.route('**/promotions', (route) => route.fulfill({ json: { data: availableOffers() } }));
  await page.route('**/activities?*', (route) => {
    expect(new URL(route.request().url()).searchParams.get('available')).toBe('true');
    return route.fulfill({
      json: { data: [
        ...availableOffers(),
        { id: 990, title: '羽毛球雙打', target_count: 4, location_name: '台北車站' },
        offer(991, '其他品牌優惠', '2026-12-05T16:00:00Z', { brand: 'other-brand', source: 'cpok', deal: '' }),
      ] },
    });
  });
  await mockGoogleRedirect(page, baseURL, 'test-code');
  await page.route('**/auth/exchange-code', (route) => route.fulfill({
    json: { access_token: 'test-token', refresh_token: 'test-refresh', user: { id: 1, name: '測試用戶' } },
  }));

  await page.goto('/');
  const offers = page.getByRole('region', { name: '咖啡優惠' });
  await expect(offers.getByRole('article')).toHaveCount(6);
  const americano = offers.getByRole('article').first();
  await expect(americano.getByRole('heading')).toHaveText('[7-11] 特大杯熱濃萃美式');
  await expect(americano.getByText('買一送一(33元/杯)')).toBeVisible();
  includeBetterDeal = true;
  await page.reload();
  await expect(offers.getByRole('article').first().getByRole('heading')).toHaveText('特大杯冰美式');
  await expect(offers.getByRole('article').nth(1).getByRole('heading')).toHaveText('[7-11] 特大杯熱濃萃美式');
  await offers.getByRole('button', { name: '顯示更多優惠' }).click();
  await offers.getByRole('button', { name: '顯示更多優惠' }).click();
  const latestCard = offers.getByRole('article', { name: latestTitle, exact: true });
  await expect(latestCard.getByText('每月 6 號', { exact: true })).toBeVisible();
  for (const id of [961, 962]) {
    await expect(offers.locator(`a[href="/matches/create?activity_id=${id}"]`)).toHaveCount(0);
  }
  for (const id of [963, 964, 965, 966, 967]) {
    await expect(offers.locator(`a[href="/matches/create?activity_id=${id}"]`)).toBeVisible();
  }
  await expect(offers.getByRole('button', { name: '顯示更多優惠' })).toHaveCount(0);

  const join = latestCard.getByRole('link', { name: '登入後用這個優惠揪團' });
  await expect(join).toHaveAttribute('href', '/matches/create?activity_id=958');
  await join.click();
  await expect(page.getByRole('heading', { name: '登入買一送一揪團' })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('redirect')).toBe('/matches/create?activity_id=958');

  await page.getByRole('button', { name: /Google/ }).click();
  await expect(page).toHaveURL(/\/matches\/create\?activity_id=958$/);
  const activities = page.getByLabel('選擇活動');
  await expect(activities).toHaveValue('958');
  await expect(activities.locator(':scope > option')).toHaveText('請選擇活動');
  const groups = await activities.locator('optgroup').evaluateAll((elements) =>
    elements.map((group) => ({
      label: group.getAttribute('label'),
      ids: Array.from(group.querySelectorAll('option'), (option) => option.value),
    })));
  expect(groups).toEqual([
    { label: '7-ELEVEN', ids: ['992', '984', '985', '986', '982', '964', '980', '981', '983', '988', '989'] },
    { label: '全家', ids: ['965', '958', '963', '966', '967', '987'] },
    { label: '其他活動', ids: ['990', '991'] },
  ]);
  await expect(page.getByText('這項優惠目前無法發起揪團，請選擇其他活動。')).toHaveCount(0);

  await page.goto('/matches/create?activity_id=961');
  await expect(activities).toHaveValue('958');
  await page.goto('/matches/create');
  await expect(activities).toHaveValue('');
  if (await page.evaluate(() => CSS.supports('appearance: base-select') && CSS.supports('selector(::picker(select))'))) {
    await activities.click();
    await expect(activities).toHaveCSS('appearance', 'base-select');
    const headings = activities.locator('legend');
    await expect(headings).toHaveText(['7-ELEVEN', '全家', '其他活動']);
    for (const heading of await headings.all()) {
      await expect(heading).toBeVisible();
      await expect(heading).toHaveCSS('font-weight', '700');
    }
    const colors = await headings.evaluateAll((labels) => labels.map((label) => getComputedStyle(label).color));
    expect(new Set(colors).size).toBe(3);
    const displayedActivities = [
      ['980', '精品拿鐵', '100杯送45杯 · 9,000元(平均63元/件)', '便利商店門市'],
      ['981', '精品美式', '100杯送45杯 · 8,000元(平均56元/件)', '便利商店門市'],
      ['982', '大杯熱精品拿鐵', '買一送一(55元/杯)', '便利商店門市'],
      ['983', '精品咖啡', '滿250元送濾掛咖啡(可累贈)', '便利商店門市'],
      ['958', latestTitle, '買6送6', '便利商店門市'],
      ['965', campaign, '買3送3', '便利商店門市'],
      ['990', '羽毛球雙打', '', '台北車站'],
    ];
    for (const [id, name, offer, location] of displayedActivities) {
      const option = activities.locator(`option[value="${id}"]`);
      const product = option.locator('strong');
      await product.evaluate((node) => node.scrollIntoView({ block: 'nearest' }));
      await expect(product).toBeInViewport();
      await expect(product).toHaveText(name);
      await expect(product).toHaveCSS('font-weight', '700');
      await expect(product).toHaveCSS('color', 'rgb(12, 74, 110)');
      await expect(option.locator('.activity-option-location')).toHaveText(`· ${location}`);
      const offerText = option.locator('.activity-option-offer');
      if (offer) {
        await expect(offerText).toHaveText(`· ${offer}`);
        await expect(offerText).toHaveCSS('font-weight', '600');
      } else {
        await expect(offerText).toHaveCount(0);
      }
    }
    const combinations = [
      ['982', '大杯熱精品拿鐵', ['大杯', '熱', '精品', '拿鐵'], 4],
      ['984', '特大杯熱濃萃美式', ['特大杯', '熱', '濃萃', '美式'], 4],
      ['985', '大杯熱珍珠歐蕾', ['大杯', '熱', '珍珠', '歐蕾'], 4],
      ['986', '中杯熱厚乳拿鐵', ['中杯', '熱', '厚乳', '拿鐵'], 4],
      ['987', '450毫升冰冷萃燕麥奶拿鐵無糖', ['450毫升', '冰', '冷萃', '燕麥奶', '拿鐵', '無糖'], 6],
      ['988', '冰糖焦糖瑪奇朵 12oz', ['冰糖', '焦糖', '瑪奇朵', '12oz'], 3],
      ['989', '山霧特調 Iced Mocha', ['Iced', 'Mocha'], 2],
    ] as const;
    for (const [id, name, words, colorCount] of combinations) {
      const title = activities.locator(`option[value="${id}"] strong`);
      await title.evaluate((node) => node.scrollIntoView({ block: 'nearest' }));
      await expect(title).toBeInViewport();
      await expect(title).toHaveText(name);
      const keywords = title.locator('[class^="keyword-"]');
      await expect(keywords).toHaveText([...words]);
      const backgrounds = await keywords.evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).backgroundColor));
      expect(new Set(backgrounds).size).toBe(colorCount);
    }
    await activities.getByRole('option', { name: /羽毛球雙打/ }).click();
  } else {
    await activities.selectOption('990');
  }
  await expect(activities).toHaveValue('990');
});

test('揪團列表使用 API 篩選、載入下一頁，並直接顯示我的申請狀態', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('auth_token', 'filter-test-token');
    localStorage.setItem('user', JSON.stringify({ id: 2, name: '參加者' }));
  });
  const listRequests: URLSearchParams[] = [];
  const singleStatusRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith('/participation-status')) {
      singleStatusRequests.push(request.url());
    }
  });

  const match = (id: number, title: string, participation_status: string | null = null) => ({
    id, organizer_id: 99, activity_id: id, match_time: '2099-05-08T12:30:00.000Z', status: 'open',
    participation_status,
    meeting_city: id === 901 ? null : '新北市', meeting_district: id === 901 ? null : '板橋區',
    activity: { id, title, target_count: 2, store_brand: '7-11', location: { id: 2, name: '便利商店門市' } },
  });
  await page.route('**/matches?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    listRequests.push(params);
    const filtered = params.get('q') === '咖啡' && params.get('meeting_city') === '新北市' &&
      params.get('meeting_district') === '板橋區' && params.get('date') === '2099-05-08';
    if (params.get('q') === '查無此活動') {
      return route.fulfill({ json: { data: [], next_cursor: null } });
    }
    if (!filtered) {
      return route.fulfill({ json: { data: [match(901, '全部清單活動')], next_cursor: null } });
    }
    if (params.get('cursor') === 'test-next-cursor') {
      return route.fulfill({ json: { data: [match(903, '咖啡第二頁')], next_cursor: null } });
    }
    return route.fulfill({ json: { data: [match(902, '咖啡第一頁', 'approved')], next_cursor: 'test-next-cursor' } });
  });
  await page.route('**/matches/903/join', (route) => route.fulfill({
    status: 409,
    json: { error: '您已經參與過此揪團', code: 'CONFLICT', participation_status: 'pending' },
  }));

  await page.goto('/matches');
  await expect(page.getByText('全部清單活動')).toBeVisible();
  await expect(page.getByText('地區未標記', { exact: true })).toBeVisible();
  const filters = page.getByRole('region', { name: '揪團篩選' });
  const count = filters.getByRole('status');
  if (page.viewportSize()!.width < 768) {
    const layout = await filters.evaluate((section) => {
      const city = section.querySelector('#meeting-city')!.getBoundingClientRect();
      const district = section.querySelector('#meeting-district')!.getBoundingClientRect();
      return {
        sameRow: Math.abs(city.top - district.top) < 1,
        sideBySide: district.left >= city.right,
        fitsViewport: district.right <= window.innerWidth && document.documentElement.scrollWidth <= window.innerWidth,
      };
    });
    expect(layout).toEqual({ sameRow: true, sideBySide: true, fitsViewport: true });
  }
  await page.getByLabel('搜尋').fill('咖啡');
  const city = filters.getByLabel('縣市');
  const district = filters.getByLabel('行政區');
  await expect(district).toBeDisabled();
  await city.selectOption('新北市');
  await district.selectOption('板橋區');
  await page.getByLabel('日期（台灣時間）').fill('2099-05-08');
  await expect(page.getByText('咖啡第一頁')).toBeVisible();
  await expect(page.getByText('新北市 板橋區', { exact: true })).toBeVisible();
  await expect(count).toHaveText('已顯示 1 筆揪團');
  await expect(page.getByText('已接受', { exact: true })).toBeVisible();
  await expect(page.getByText('全部清單活動')).toHaveCount(0);

  await page.getByRole('button', { name: '載入更多揪團' }).click();
  await expect(page.getByText('咖啡第二頁')).toBeVisible();
  await expect(count).toHaveText('已顯示 2 筆揪團');
  await expect(page.getByText('咖啡第一頁')).toBeVisible();
  await expect(page.getByRole('button', { name: '載入更多揪團' })).toHaveCount(0);
  expect(listRequests.at(-1)?.get('cursor')).toBe('test-next-cursor');
  await page.getByRole('button', { name: '報名揪團' }).click();
  await expect(page.getByText('待審核', { exact: true })).toBeVisible();
  await expect(page.getByText('您已經參與過此揪團', { exact: true })).toBeVisible();
  expect(singleStatusRequests).toEqual([]);

  await city.selectOption('臺北市');
  await expect(district).toHaveValue('');
  await expect.poll(() => listRequests.at(-1)?.get('meeting_city')).toBe('臺北市');
  expect(listRequests.at(-1)?.has('meeting_district')).toBe(false);
  expect(listRequests.at(-1)?.has('cursor')).toBe(false);

  const search = filters.getByLabel('搜尋');
  await search.fill('查無此活動');
  await expect(page.getByText('沒有符合條件的揪團')).toBeVisible();
  await expect(page.getByRole('link', { name: '發起第一個揪團' })).toHaveCount(0);
  await page.getByRole('button', { name: '查看全部揪團' }).click();
  await expect(page.getByText('全部清單活動')).toBeVisible();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(city).toHaveValue('');
  await expect(district).toBeDisabled();
  await expect(filters.getByLabel('日期（台灣時間）')).toHaveValue('');
});

test.describe('咖啡開團確認', () => {
  test.use({ timezoneId: 'Asia/Taipei' });

  test('預選優惠並以 UTC 送出確認的門市與台灣時間', async ({ page }) => {
    await mockLogin(page, 'organizer');
    await page.route('**/activities?*', (route) => route.fulfill({
      json: { data: [{ id: 901, title: '拿鐵買一送一', store_brand: '7-11', target_count: 2 }] },
    }));
    await page.route('**/matches', (route) => route.request().method() === 'POST'
      ? route.fulfill({ json: { data: { id: 901 } } })
      : route.continue());
    await page.route('**/matches/901', (route) => route.fulfill({
      json: { data: { id: 901, status: 'open', match_time: '2099-05-08T12:30:00.000Z' } },
    }));

    await page.goto('/matches/create?activity_id=901');
    await expect(page.getByLabel('選擇活動')).toHaveValue('901');
    const city = page.getByLabel('縣市');
    const district = page.getByLabel('行政區');
    await expect(district).toBeDisabled();
    await city.selectOption('新北市');
    await district.selectOption('板橋區');
    await city.selectOption('臺北市');
    await expect(district).toHaveValue('');
    await district.selectOption('中正區');
    await page.getByLabel('門市名稱').fill('台北測試門市');
    await page.getByLabel('門市地址').fill('台北市測試路 1 號');
    await page.getByLabel('揪團時間').fill('2099-05-08T20:30');
    await expect(page.getByText('2099-05-08 20:30')).toBeVisible();

    const request = page.waitForRequest((candidate) =>
      candidate.method() === 'POST' && new URL(candidate.url()).pathname === '/matches');
    await page.getByRole('button', { name: '發起揪團' }).click();
    expect((await request).postDataJSON()).toEqual({
      activity_id: 901,
      match_time: '2099-05-08T12:30:00.000Z',
      meeting_city: '臺北市',
      meeting_district: '中正區',
      meeting_name: '台北測試門市',
      meeting_address: '台北市測試路 1 號',
    });
    await expect(page).toHaveURL(/\/matches\/901$/);
  });

  test('已核對與個人常用門市可依品牌與地區搜尋，帶入後仍可手填', async ({ page }) => {
    await mockLogin(page, 'organizer');
    const queries: Array<Record<string, string>> = [];
    await page.route('**/activities?*', (route) => route.fulfill({ json: { data: [
      { id: 901, title: '拿鐵買一送一', store_brand: '7-11', target_count: 2 },
      { id: 902, title: '美式買一送一', store_brand: 'familymart', target_count: 2 },
      { id: 903, title: '胭脂紅茶買一送一', store_brand: 'kebuke', target_count: 2 },
      { id: 904, title: '紅茶活動', store_brand: '50lan', target_count: 2 },
      { id: 905, title: '奶茶活動', store_brand: 'coco', target_count: 2 },
    ] } }));
    await page.route('**/user/meeting-stores?*', (route) => {
      const query = Object.fromEntries(new URL(route.request().url()).searchParams);
      queries.push(query);
      const matchingRegion = query.meeting_city === '臺北市' && query.meeting_district === '中正區';
      if (!matchingRegion || query.brand !== '7-11') return route.fulfill({ json: { data: [] } });
      const stores = [{ name: '臺北站前門市', address: '館前路1號' }, { name: '其他門市', address: '重慶南路2號' }];
      const results = query.q ? stores.filter(({ name, address }) => (name + address).includes(query.q)) : stores;
      return route.fulfill({ json: { data: results } });
    });
    const catalogQueries: Array<Record<string, string>> = [];
    await page.route('**/meeting-store-catalog?*', (route) => {
      const query = Object.fromEntries(new URL(route.request().url()).searchParams);
      catalogQueries.push(query);
      const teaStores = [
        { brand: '50lan', district: '南港區', name: '南港CITYLINK店', address: '臺北市南港區新光里忠孝東路七段369號' },
        { brand: 'coco', district: '信義區', name: '台北大巨蛋店', address: '臺北市信義區忠孝東路四段517號' },
      ];
      const stores = query.meeting_city === '臺北市' && query.meeting_district === '中正區'
        ? query.brand === '7-11'
          ? [{ name: '車站門市', address: '臺北市中正區北平西路3號' }, { name: '公園門市', address: '臺北市中正區公園路2號' }]
          : query.brand === 'kebuke'
            ? [{ name: '台北開封店', address: '臺北市中正區開封街一段11號' }]
            : [{ name: '全家站前店', address: '臺北市中正區忠孝西路1號' }]
        : query.meeting_city === '臺北市'
          ? teaStores.filter(store => store.brand === query.brand && store.district === query.meeting_district)
          : [];
      return route.fulfill({ json: { data: stores.filter((store) => store.name.includes(query.q ?? '')) } });
    });
    await page.route('**/matches', (route) => route.fulfill({ json: { data: { id: 902 } } }));
    await page.route('**/matches/902', (route) => route.fulfill({ json: { data: { id: 902, status: 'open' } } }));

    await page.goto('/matches/create?activity_id=901');
    const city = page.getByLabel('縣市');
    const district = page.getByLabel('行政區');
    const search = page.getByRole('searchbox', { name: '搜尋常用門市' });
    const name = page.getByLabel('門市名稱');
    const address = page.getByLabel('門市地址');
    await expect(search).toHaveCount(0);
    await city.selectOption('臺北市');
    await district.selectOption('中正區');
    const catalog = page.getByRole('region', { name: '已核對門市' });
    const catalogSearch = catalog.getByRole('searchbox');
    await expect(catalog.getByRole('button')).toHaveCount(2);
    await catalogSearch.fill('車站');
    await expect(catalog.getByRole('button')).toHaveCount(1);
    expect(catalogQueries.at(-1)).toEqual({ brand: '7-11', meeting_city: '臺北市', meeting_district: '中正區', q: '車站' });
    await catalog.getByRole('button', { name: /車站門市/ }).click();
    await expect(name).toHaveValue('車站門市');
    await expect(address).toHaveValue('臺北市中正區北平西路3號');
    const result = page.getByRole('button', { name: /臺北站前門市.*館前路1號/u });
    await expect(result).toBeVisible();
    await search.fill('館前');
    await expect(page.getByRole('button', { name: /其他門市/u })).toHaveCount(0);
    await expect.poll(() => queries.at(-1)).toEqual({ brand: '7-11', meeting_city: '臺北市', meeting_district: '中正區', q: '館前' });
    await result.click();
    await expect(name).toHaveValue('臺北站前門市');
    await expect(address).toHaveValue('館前路1號');

    await district.selectOption('大安區');
    await expect(page.getByText('沒有符合的常用門市，可直接填寫門市資料。')).toBeVisible();
    await expect(name).toHaveValue('');
    await expect(address).toHaveValue('');
    expect(queries.at(-1)).toEqual({ brand: '7-11', meeting_city: '臺北市', meeting_district: '大安區' });
    await page.getByLabel('選擇活動').selectOption('902');
    await district.selectOption('中正區');
    await expect(page.getByText('沒有符合的常用門市，可直接填寫門市資料。')).toBeVisible();
    expect(queries.at(-1)).toEqual({ brand: 'familymart', meeting_city: '臺北市', meeting_district: '中正區' });
    await catalog.getByRole('button', { name: /全家站前店/ }).click();
    await expect(name).toHaveValue('全家站前店');
    await expect(address).toHaveValue('臺北市中正區忠孝西路1號');
    await expect(page.locator('optgroup[label="可不可熟成茶行"]')).toHaveCount(1);
    await page.getByLabel('選擇活動').selectOption('903');
    await catalogSearch.fill('開封');
    await expect.poll(() => catalogQueries.at(-1)).toEqual({ brand: 'kebuke', meeting_city: '臺北市', meeting_district: '中正區', q: '開封' });
    await catalog.getByRole('button', { name: /台北開封店/ }).click();
    await expect(name).toHaveValue('台北開封店');
    await expect(address).toHaveValue('臺北市中正區開封街一段11號');
    for (const [id, label, brand, region, term, storeName, storeAddress] of [
      ['904', '50 嵐', '50lan', '南港區', 'CITYLINK', '南港CITYLINK店', '臺北市南港區新光里忠孝東路七段369號'],
      ['905', 'CoCo 都可', 'coco', '信義區', '大巨蛋', '台北大巨蛋店', '臺北市信義區忠孝東路四段517號'],
    ]) {
      await expect(page.locator('optgroup').filter({ has: page.locator(`option[value="${id}"]`) })).toHaveAttribute('label', label);
      await page.getByLabel('選擇活動').selectOption(id);
      await district.selectOption(region);
      await catalogSearch.fill(term);
      await expect.poll(() => catalogQueries.at(-1)).toEqual({ brand, meeting_city: '臺北市', meeting_district: region, q: term });
      await catalog.getByRole('button', { name: new RegExp(storeName) }).click();
      await expect(name).toHaveValue(storeName);
      await expect(address).toHaveValue(storeAddress);
    }
    await page.getByLabel('選擇活動').selectOption('902');
    await district.selectOption('中正區');
    await catalogSearch.fill('無符合店名');
    await expect(catalog.getByText('沒有符合的已核對門市，可直接填寫門市資料。')).toBeVisible();
    await name.fill('手動填寫全家門市');
    await address.fill('臺北市中正區手填地址');
    await page.getByLabel('揪團時間').fill('2099-05-08T20:30');
    const submission = page.waitForRequest((request) => request.method() === 'POST' && new URL(request.url()).pathname === '/matches');
    await page.getByRole('button', { name: '發起揪團' }).click();
    expect((await submission).postDataJSON()).toMatchObject({
      activity_id: 902, meeting_city: '臺北市', meeting_district: '中正區',
      meeting_name: '手動填寫全家門市', meeting_address: '臺北市中正區手填地址',
    });
    await expect(page).toHaveURL(/\/matches\/902$/);
  });
});

test.describe('用戶認證測試', () => {
  test('用戶A (主揪) 可以登入', async ({ page }) => {
    const success = await mockLogin(page, 'organizer');
    expect(success).toBe(true);
  });

  test('用戶B (參與者) 可以登入', async ({ page }) => {
    const success = await mockLogin(page, 'participant');
    expect(success).toBe(true);
  });

  test('用戶登出功能正常', async ({ page }) => {
    await mockLogin(page, 'organizer');
    await closeToast(page);

    const loggedOut = await logout(page);
    expect(loggedOut).toBe(true);

    const isLoginPage = await expectPageTitle(page, '登入');
    expect(isLoginPage).toBe(true);
  });
});

test.describe('基本功能導航測試', () => {
  test.beforeEach(async ({ page }) => {
    await mockLogin(page, 'organizer');
    await closeToast(page);
  });

  test('可以訪問揪團列表頁面', async ({ page }) => {
    await page.goto('/matches');
    const title = await page.title();
    expect(title).toContain('揪團列表');
  });

  test('可以訪問我的揪團頁面', async ({ page }) => {
    await page.goto('/my-matches');
    const title = await page.title();
    expect(title).toContain('我的揪團');
  });

  test('可以訪問個人資料頁面', async ({ page }) => {
    await navigateToProfile(page);
    const title = await page.title();
    expect(title).toContain('個人資料');
  });

  test('可以從首頁導航到各頁面', async ({ page }) => {
    const openMobileMenu = async () => {
      const menu = page.getByRole('button', { name: '選單' });
      if (await menu.isVisible()) await menu.click();
    };

    await page.goto('/');
    await openMobileMenu();

    // 測試揪團列表導航
    await page.getByRole('link', { name: '揪團列表' }).click();
    await expect(page).toHaveTitle(/揪團列表/);

    // 返回首頁
    await page.goto('/');

    // 測試發起揪團導航
    await page.getByRole('link', { name: '發起揪團' }).click();
    await expect(page).toHaveTitle(/發起揪團/);

    // 返回首頁
    await page.goto('/');

    // 測試我的揪團導航
    await openMobileMenu();
    await page.getByRole('link', { name: '我的揪團' }).click();
    await expect(page).toHaveTitle(/我的揪團/);
  });
});

test.describe('揪團建立測試', () => {
  test.beforeEach(async ({ page }) => {
    await mockLogin(page, 'organizer');
    await closeToast(page);
  });

  test('在本機建立揪團後可依實際見面地區找到', async ({ page }) => {
    const now = new Date();
    const futureDate = new Date(now.setDate(now.getDate() + 1));
    const dateStr = futureDate.toISOString().slice(0, 16);

    const created = await createMatch(page, '羽毛球雙打 - 台北車站', dateStr);
    expect(created).toBe(true);
    const matchPath = new URL(page.url()).pathname;
    await expect(page.getByText('臺北市 中正區', { exact: true })).toBeVisible();
    await page.goto('/matches');
    const filters = page.getByRole('region', { name: '揪團篩選' });
    const city = filters.getByLabel('縣市');
    const district = filters.getByLabel('行政區');
    await filters.getByLabel('搜尋').fill('羽毛球雙打');
    await city.selectOption('臺北市');
    await district.selectOption('中正區');
    await expect(page.locator(`a[href="${matchPath}"]`)).toBeVisible();
    await district.selectOption('大安區');
    await expect(page.getByText('沒有符合條件的揪團')).toBeVisible();
    await expect(page.locator(`a[href="${matchPath}"]`)).toHaveCount(0);
  });

  test('發起揪團後可以在我的揪團頁面看到', async ({ page }) => {
    // 發起揪團
    const now = new Date();
    const futureDate = new Date(now.setDate(now.getDate() + 1));
    const dateStr = futureDate.toISOString().slice(0, 16);
    await createMatch(page, '羽毛球雙打 - 台北車站', dateStr);
    await closeToast(page);

    // 導航到我的揪團頁面
    await navigateToMyMatches(page, 'organizing');

    // 檢查是否顯示創建的揪團
    const matchCards = await page.getByRole('heading', { level: 3 }).all();
    expect(matchCards.length).toBeGreaterThan(0);
  });
});

test.describe('揪團參與測試', () => {
  let matchId: string;

  test.beforeEach(async ({ page }) => {
    await mockLogin(page, 'organizer');
    await closeToast(page);

    // 創建測試揪團
    const now = new Date();
    const futureDate = new Date(now.setDate(now.getDate() + 2));
    const dateStr = futureDate.toISOString().slice(0, 16);
    await createMatch(page, '跑步團 - 新北板橋', dateStr);
    matchId = new URL(page.url()).pathname.split('/').pop()!;
    await closeToast(page);
  });

  test('用戶B 可以申請加入揪團', async ({ page }) => {
    // 登出用戶A
    await logout(page);

    // 用戶B 登入
    const loginSuccess = await mockLogin(page, 'participant');
    expect(loginSuccess).toBe(true);
    await closeToast(page);

    // 加入揪團
    const joined = await joinMatch(page, matchId);
    expect(joined).toBe(true);
  });

  test('加入揪團後狀態顯示為待審核', async ({ page }) => {
    // 用戶B 登入並加入揪團
    await logout(page);
    await mockLogin(page, 'participant');
    await closeToast(page);

    await joinMatch(page, matchId);
    await closeToast(page);

    // 檢查揪團狀態
    const status = await getMatchStatus(page, matchId);
    expect(status).toContain('待審核');
  });

  test('用戶A 可以審核用戶B的待審核申請', async ({ page }) => {
    await logout(page);
    await mockLogin(page, 'participant');
    await joinMatch(page, matchId);
    await expect(page.getByRole('heading', { name: '參與者管理' })).toHaveCount(0);

    await logout(page);
    await mockLogin(page, 'organizer');
    await page.goto('/matches/' + matchId);

    await expect(page.getByRole('heading', { name: '參與者管理' })).toBeVisible();
    await expect(page.getByText('待審核', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '通過', exact: true }).click();
    await expect(page.locator('main').getByText('已接受', { exact: true })).toBeVisible();
  });
});

test.describe('雙向揪團流程測試', () => {
  let organizerMatchId: string;
  let participantMatchId: string;

  test('完整流程：用戶A創建 -> 用戶B加入 -> 用戶A審核', async ({ page }) => {
    // 用戶A 登入並發起揪團
    await mockLogin(page, 'organizer');
    await closeToast(page);

    const now = new Date();
    const futureDate = new Date(now.setDate(now.getDate() + 3));
    const dateStr = futureDate.toISOString().slice(0, 16);

    await createMatch(page, '羽毛球雙打 - 台北車站', dateStr);
    await closeToast(page);

    // 獲取揪團 ID
    await page.goto('/my-matches');
    await navigateToMyMatches(page, 'organizing');

    const firstMatchLink = await page.getByRole('link', { name: '管理揪團' }).first();
    const href = await firstMatchLink.getAttribute('href');
    organizerMatchId = href?.split('/').pop() || '1';

    // 用戶A 登出
    await logout(page);

    // 用戶B 登入並加入揪團
    await mockLogin(page, 'participant');
    await closeToast(page);

    await joinMatch(page, organizerMatchId);
    await closeToast(page);

    // 驗證狀態為待審核
    const status = await getMatchStatus(page, organizerMatchId);
    expect(status).toContain('待審核');
  });

  test('反向流程：用戶B創建 -> 用戶A加入 -> 用戶B審核', async ({ page }) => {
    // 用戶B 登入並發起揪團
    await mockLogin(page, 'participant');
    await closeToast(page);

    const now = new Date();
    const futureDate = new Date(now.setDate(now.getDate() + 4));
    const dateStr = futureDate.toISOString().slice(0, 16);

    await createMatch(page, '桌派對 - 台中車站', dateStr);
    await closeToast(page);

    // 獲取揪團 ID
    await page.goto('/my-matches');
    await navigateToMyMatches(page, 'organizing');

    const firstMatchLink = await page.getByRole('link', { name: '管理揪團' }).first();
    const href = await firstMatchLink.getAttribute('href');
    participantMatchId = href?.split('/').pop() || '2';

    // 用戶B 登出
    await logout(page);

    // 用戶A 登入並加入揪團
    await mockLogin(page, 'organizer');
    await closeToast(page);

    await joinMatch(page, participantMatchId);
    await closeToast(page);

    // 驗證狀態為待審核
    const status = await getMatchStatus(page, participantMatchId);
    expect(status).toContain('待審核');
  });
});

test.describe('我的揪團頁面功能測試', () => {
  test.beforeEach(async ({ page }) => {
    await mockLogin(page, 'organizer');
    await closeToast(page);
  });

  test('切換標籤查看不同類型的揪團', async ({ page }) => {
    await page.goto('/my-matches');

    // 測試我發起的標籤
    await navigateToMyMatches(page, 'organizing');
    expect(await page.title()).toContain('我的揪團');

    // 測試我參與的標籤
    await navigateToMyMatches(page, 'participating');
    expect(await page.title()).toContain('我的揪團');

    // 測試歷史揪團的標籤
    await navigateToMyMatches(page, 'history');
    expect(await page.title()).toContain('我的揪團');
  });

  test('顯示統計數據', async ({ page }) => {
    await navigateToProfile(page);

    for (const label of ['發起揪團數', '參與數量', '完成數量']) {
      await expect(page.getByText(label, { exact: true })).toBeVisible();
    }
  });
});

test.describe('個人資料頁面測試', () => {
  test.beforeEach(async ({ page }) => {
    await mockLogin(page, 'organizer');
    await closeToast(page);
  });

  test('顯示用戶基本信息', async ({ page }) => {
    await navigateToProfile(page);

    // 檢查用戶名稱
    const userName = await page.getByRole('heading', { level: 2 }).first().textContent();
    expect(userName).toContain('測試用戶 A (主揪)');

    await expect(page.getByText('Facebook', { exact: true })).toBeVisible();
  });

  test('顯示最近活動列表', async ({ page }) => {
    await navigateToProfile(page);

    // 檢查是否顯示最近活動區塊
    const recentActivities = await page.getByRole('heading', { name: '最近活動' });
    await expect(recentActivities).toBeVisible();
  });
});

test.describe('錯誤處理測試', () => {
  test('未登入無法訪問需要認證的頁面', async ({ page }) => {
    await page.goto('/my-matches');

    // 應該被重定向到登入頁面
    await page.waitForURL(/\/login/, { timeout: 5000 });
    const title = await page.title();
    expect(title).toContain('登入');
  });

  test('無效的揪團 ID 顯示錯誤頁面', async ({ page }) => {
    await mockLogin(page, 'organizer');
    await closeToast(page);

    // 訪問不存在的揪團
    await page.goto('/matches/999999');

    await expect(page.getByRole('alert')).toHaveText(/揪團不存在/);
    await expect(page.getByRole('link', { name: '返回揪團列表' })).toBeVisible();
  });
});

test.describe('響應式設計測試', () => {
  test('首頁在窄畫面收起導覽，且可用鍵盤關閉選單', async ({ page }) => {
    await mockLogin(page, 'organizer');
    const nav = page.getByRole('navigation');
    const listLink = nav.getByRole('link', { name: '揪團列表', exact: true });
    const menu = nav.getByRole('button', { name: '選單' });

    await expect(page.getByRole('main')).toBeVisible();
    if (page.viewportSize()!.width >= 768) {
      await expect(listLink).toBeVisible();
      await expect(menu).toBeHidden();
      return;
    }

    await expect(listLink).toBeHidden();
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await menu.click();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await expect(listLink).toBeVisible();

    await listLink.focus();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await expect(listLink).toBeHidden();
    await expect(menu).toBeFocused();
  });
});

test.describe('表單驗證測試', () => {
  test.beforeEach(async ({ page }) => {
    await mockLogin(page, 'organizer');
    await closeToast(page);
  });

  test('發起揪團時必填字段驗證', async ({ page }) => {
    await page.goto('/matches/create');

    const activity = page.getByLabel('選擇活動');
    await expect(activity).toBeVisible();
    const submit = page.getByRole('button', { name: '發起揪團' });
    await expect(submit).toBeDisabled();

    const running = activity.locator('option').filter({ hasText: /跑步團.*新北板橋/ });
    await expect(running).toHaveCount(1);
    await activity.selectOption(await running.evaluate((option: HTMLOptionElement) => option.value));
    await submit.click();
    expect(await page.getByLabel('揪團時間').evaluate((input: HTMLInputElement) =>
      input.validity.valueMissing)).toBe(true);
    await expect(page).toHaveURL(/\/matches\/create$/);
  });
});

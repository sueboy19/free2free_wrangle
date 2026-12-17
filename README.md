# Free2Free API - Cloudflare Workers

買一送一配對網站的 Cloudflare Workers 後端 API。

## 咖啡莊園

登入後首次進入首頁會建立個人莊園，附 5 顆待收成的咖啡豆。每小時產量從 5 顆起，最多存放 24 小時的產量。收成後才會存入餘額，升級時保留先前產量和未滿一顆的進度。每日簽到、首次收成、從任務前往優惠區各可獲得 10、15、10 顆，台灣時間午夜重置。等級、產量、升級費用與任務獎勵位於 `shared/coffeeFarm.ts`。

既有資料庫請先確認已套用前 13 個遷移，再於更新 Worker 前依序套用尚未執行的遷移。0015 會回填既有完成揪團及雙向互評。0019 和 0022 會更新獎勵觸發器，請在暫停揪團及莊園寫入期間套用，接著更新 Worker 和前端。已完成的遷移請勿重複執行。本機指令如下。

```bash
npx wrangler d1 execute DB --local --file=./migrations/0014_coffee_farms.sql
npx wrangler d1 execute DB --local --file=./migrations/0015_farm_rewards.sql
npx wrangler d1 execute DB --local --file=./migrations/0016_friend_trees.sql
npx wrangler d1 execute DB --local --file=./migrations/0017_farm_events.sql
npx wrangler d1 execute DB --local --file=./migrations/0018_farm_decor.sql
npx wrangler d1 execute DB --local --file=./migrations/0019_verified_matches.sql
npx wrangler d1 execute DB --local --file=./migrations/0020_auth_security.sql
npx wrangler d1 execute DB --local --file=./migrations/0021_security_notifications.sql
npx wrangler d1 execute DB --local --file=./migrations/0022_farm_limits.sql
```

`GET /farm` 取得登入帳號的莊園。操作時向 `/farm/harvest`、`/farm/upgrade`、`/farm/checkin` 或 `/farm/offers` 發送 POST 請求，在 JSON 的 `version` 欄位帶入上次回傳的 `data.version`。後端依伺服器時間結算，無需額外排程。遇到 HTTP 409 時應重新讀取莊園，不自動重送操作。

### 莊園手記

在首頁莊園下方開啟「揪團獎勵」、「成就稱號」或「咖啡圖鑑」。完成團的互評區也有獎勵入口。領獎和更換稱號都使用登入帳號的 `version`。

- `GET /farm` 的 `data.collection` 包含各類累計與待領次數、可領豆數、成就進度、目前稱號及品牌印章。
- `POST /farm/rewards` 一次領取尚未入帳的咖啡豆及主揪限定裝飾。有效開團每團主揪 500 顆（原 150 加 350），確認的參加者每人 150 顆（原 100 加 50）。首次成功主揪加 30 顆。不同主揪與參加者首次配對各得 50 顆，交換角色不重複發放。雙方互評各加 20 顆，每人每團最多一次，不限星等。
- `POST /farm/title` 傳入 `version` 與 `title`。選擇已解鎖的成就 ID 即可在自己的莊園展示稱號，傳入 `null` 取下。
- 所有合格團計入揪團獎勵，咖啡圖鑑只採計開團快照中的指定品牌，無快照時用原活動品牌。每團蓋一枚章，同品牌滿五枚獲得金冠杯。晨間以台灣時間 05:00 至 11:59 的見面時間計算。

### 有效開團與主揪信用

1. 等到約定時間後，主揪和核准夥伴可從首頁莊園、「我的揪團」或詳情頁各自確認見面。由伺服器檢查登入身分和時間。雙方自行確認，系統不收集定位。發起、報名、單方確認或取消均無獎勵。
2. `POST /matches/:id/confirm` 只代表登入者本人。原有 `PUT /matches/:id/status` 的 `completed` 僅供主揪送出自己的確認。主揪確認後名單鎖定。主揪和至少一位核准夥伴都確認後，狀態才從 `open` 變成 `completed`。多人團的其他核准成員可補確認，各自完成後才開放互評、領獎與種樹。主揪每團只計一次。已有確認紀錄的團不能刪除。
3. 揪團列表、詳情、首頁及莊園手記會顯示有效開團次數、不同夥伴數、已確認夥伴給主揪的公開評分和評分數。舊團保留原獎勵及互評資格，沒有雙方確認紀錄的團不加碼、不計信用。個人確認狀態只提供給主揪和核准成員，個別出席名單限主揪查看。
4. 有效開團 1、5、10、20、50、100 次，分別取得新手主揪、銅牌主揪、銀牌主揪、金牌主揪、咖啡達人、傳奇主揪。原本 30 團的成就改名為「揪團常勝軍」，保留進度。有效開團 3、10、20、50 次，依序可領皇冠橘貓、焦糖金瓦、星光風車、金盞花車。於 `/?farm=rewards` 按「全部領取」後即可擺放，商店無法購買。
5. 0022 起，台灣時間以雙方最後確認的日期計算，同一對夥伴不分角色每天獎勵一次，每人主揪和參加合計每天最多三團。超額仍可正常開團及確認見面。獎勵名額在確認時決定，改天領取不會重置名額。符合獎勵的團才計入莊園任務、圖鑑及限定裝飾進度。
6. 十分鐘內完成第三團起，系統將該團送至管理後台的爭議與檢舉案件。爭議期間保留信用，暫緩發放該團獎勵。無其他未結爭議且查證有效後可再領取。非當事管理員查證整團無效後，信用會重算，已發的揪團獎勵及因此不再達標的每週揪團獎勵會沖銷。已領裝飾保留，咖啡豆不足時以後續收入抵扣。
7. 莊園手記的「揪團獎勵」可查個人收支明細。舊版只有累計已領次數，因此 0022 依各類既有團號順序對應舊獎勵，帳本由遷移當時餘額起算。新入帳的獎勵保留來源團號，避免重複領取及扣除其他團的收入。

後端使用同一筆版本檢查寫入已領次數、裝飾與餘額。規則位於 `shared/farmCollection.ts`、`shared/hostCredit.ts` 和 `shared/farmDecor.ts`。執行 `node scripts/run-e2e.js host.spec.ts` 可在隔離測試資料庫驗證雙方確認、領獎、擺放及列表信用。

### 雙人咖啡樹

首頁「莊園手記」和已完成揪團的互評區都有入口。沿用第二階段的 `farm_encounters`，主揪與核准的參加者在見面時間過後才可互邀。每對夥伴最多一棵樹，需由收件人接受才會成為好友。邀請、問候和揪團邀約顯示於莊園，只有雙方可以查看。婉拒或解除後僅主動退出者可重新邀請。解除會清除雙人樹、未收成的豆子及互動資料，保留已入帳的豆子和原有揪團紀錄。

- 每人每天可為每棵樹澆水一次，增加 10 點。同一天兩人都澆水再加 10 點。每天可送一次預設問候，僅保留各自最近一則。每日限制依台灣時間午夜重置。
- 見面時間在種樹之後的共同完成揪團，每次加 50 點。每 100 點升一級，雙方各可收成 50 顆咖啡豆，沒有期限或衰退。收成會一次領完自己的成熟豆子，透過 D1 觸發器同步更新個人餘額及莊園版本。
- 「再約一杯」可分享自己的公開揪團，或建立新團後回到咖啡樹確認送出。每棵樹每日最多送出一次，好友仍須自行報名。撤回邀約不會取消公開揪團。

`GET /farm/trees` 回傳登入者可互動的夥伴和可分享的公開揪團。`POST /farm/trees/:partner/:action` 需帶入該夥伴目前的 `generation`，初次邀請為 `null`。每次重新邀請都會更新識別碼。操作名稱、問候和成長規則見 `shared/friendTrees.ts`。可用 `node scripts/run-e2e.js trees.spec.ts` 在隔離資料庫測試雙帳號操作。

### 莊園排行榜與限時活動

首頁「莊園手記」新增兩個入口，也可直接使用 `/?farm=board` 和 `/?farm=event`。週榜與活動在台灣時間每週一 00:00 同步換週，以伺服器時間計算，不需要排程。舊版沒有個人收成或任務歷史，這兩項從更新後開始累計。莊園等級、餘額、待收成產量與好友關係保留。

- `GET /farm/leaderboard?metric=crop&scope=all` 顯示前 20 位和自己的名次，同分並列，同分者按帳號建立順序排列。`crop` 只計本週個人收成，至少收成一顆才會上榜。所有獎勵、雙人樹和升級消費均不影響收成榜。`level` 比較目前等級，跨週保留。全站榜 `all` 使用莊園化名，好友榜 `friends` 只列出自己與目前共同種樹的好友，顯示帳號名稱。
- `GET /farm` 的 `data.event` 包含本期起訖時間、下週預告、挑戰目標、進度、領取狀態與可領豆數。咖啡豐收祭、晨光集點週、好友咖啡節每週輪替，目標和獎勵定義在 `shared/farmEvents.ts`。揪團按本週已過的見面時間統計，沿用揪團獎勵資格，主揪每團只計一次。
- `POST /farm/event` 帶入 `version` 與 `startsAt`（來自 `data.event.startsAt`），一次領取本期已達標且未領的獎勵。收成、每日任務、揪團分別獎勵 30、40、80 顆，每週最多 150 顆。換週後未領獎勵失效，舊請求會收到 HTTP 409。可用 `node scripts/run-e2e.js festival.spec.ts` 在隔離資料庫測試。

### 咖啡豆商店與莊園裝飾

登入後從首頁的「咖啡豆商店」預覽商品，或從「莊園裝飾」管理收藏。直接連結為 `/?farm=shop` 與 `/?farm=decor`。商品定義在 `shared/farmDecor.ts`。小徑、屋頂、庭院、籬笆各能擺一件。每件裝飾永久持有，替換與取下均免費。裝飾只影響個人莊園外觀，不改變生產速度、任務、週榜或好友關係。

- `GET /farm` 的 `data.decor.owned` 是持有的商品 ID，`data.decor.placed` 記錄各位置目前擺放的商品。舊莊園的初始收藏為空，餘額及外觀保留。
- `POST /farm/buy` 傳入 `version`、`item` 和預覽時的 `price`。後端核對目錄價格、持有狀態及餘額，成功時依目錄扣款並自動擺放。同位置的原裝飾仍在收藏中。
- `POST /farm/place` 或 `POST /farm/remove` 傳入 `version` 與 `item`。位置由商品決定，只能操作自己的收藏，取下時必須與該位置目前的商品相符。
- 購買及擺放與莊園其他操作共用版本檢查。遇到 HTTP 409 時重新載入並確認，避免重複扣款。可用 `node scripts/run-e2e.js shop.spec.ts` 驗證購物、替換及重新登入。

## 咖啡優惠同步

首頁與開團頁顯示購買通路、會員條件，並分開標示購買期限與票券兌換期限。來源包含官方公開活動、人工核對的限期活動、CP 值與 LINE 禮物。Free2Free 同步和前端選單都排除 Health GO 健康幣優惠。只有能查到供貨狀態的商品可以自動偵測缺貨。

`shared/coffeeValue.ts` 依整組節省比例排序。例如買一送一省 50%，第二杯半價省 25%。同折扣先比購買門檻、平均單價，再比截止日期。相同商品在不同通路或有不同組合價時分別顯示。

全聯（`pxmart`）和美廉社（`simplemart`）依來源 API 的公開檔期同步。整組有原價時用整組價差除以整組原價。尚未建置超市門市名錄，開團可直接輸入門市名稱和地址，或套用過去見面地點。沒有有效優惠的品牌不顯示篩選鈕。

正式環境每小時第 10 分同步咖啡優惠。來源每個整點核對票券供貨。缺貨或無法購買的商品停止上架，直到來源確認可購買。管理員手動下架和優惠有效期間仍然優先。部署時請將 `wrangler.toml.example` 的 `[env.production.triggers]` 套用到本機設定。

首次啟用時由管理員呼叫 `POST /admin/import-coffee-promotions`。排程沿用已匯入優惠且仍具管理員資格的帳號。若找不到該帳號，排程會停止該次同步並記錄錯誤。來源分頁不完整或沒有符合條件的優惠時會保留前次結果。手動下架的活動不會因同步重新上架。

## 技術棧

- **框架**: Hono
- **語言**: TypeScript
- **資料庫**: Cloudflare D1 (SQLite)
- **存儲**: Cloudflare KV
- **部署**: Cloudflare Workers

## 快速開始

### 1. 安裝依賴

```bash
npm install
```

### 2. 配置環境

建立 `.dev.vars` 檔案（參考 `.dev.vars.example`）：

```bash
JWT_SECRET=your_local_jwt_secret_at_least_32_characters_long
SESSION_KEY=your_local_session_secret_key_at_least_32_characters
FACEBOOK_KEY=your_local_facebook_app_key
FACEBOOK_SECRET=your_local_facebook_app_secret
INSTAGRAM_KEY=your_local_instagram_app_key
INSTAGRAM_SECRET=your_local_instagram_app_secret
```

### 3. 初始化資料庫

全新資料庫須依檔名順序執行 `migrations/` 下所有 SQL 檔案，包含莊園資料表。以下以最初兩個檔案示範，已執行過的遷移請勿重複套用。

```bash
# 執行資料庫 migration，建立資料表
wrangler d1 execute DB --local --file=./migrations/0001_initial.sql

# 執行 OAuth codes migration（短期認證碼機制）
wrangler d1 execute DB --local --file=./migrations/0002_add_oauth_codes.sql

# 驗證資料表
wrangler d1 execute DB --local --command="SELECT name FROM sqlite_master WHERE type='table';"
```

### 4. 重置測試資料庫

```bash
npm run db:reset
```

### 5. 啟動開發伺服器

```bash
npm run dev
```

### 6. 運行測試

在專案根目錄執行 `npm run e2e`，依序測試 API、桌面版及手機版。腳本會自動啟動服務並為每組測試建立獨立的本機 D1。

詳細說明請參考 [E2E 測試](#e2e-測試) 區塊。

#### 後端測試

```bash
# 運行所有測試
npm run test

# 運行特定類型的測試
npm run test:unit
npm run test:integration
npm run test:e2e  # 只跑隔離的 API E2E

# 查看測試覆蓋率
npm run test:coverage
```

## 開發環境

### 前置要求

- Node.js 22.19+（建議使用 Node.js 24 LTS）
- npm 或 yarn
- Wrangler CLI

### 安裝 Wrangler

```bash
npm i -D wrangler@latest
wrangler login
```

### 本地開發

```bash
# 啟動本地開發伺服器（會自動建立本地 D1 資料庫）
npm run dev

# 運行測試
npm run test

# 運行 lint
npm run lint
```

### 前端開發

```bash
# 切換到前端目錄
cd frontend

# 啟動前端開發伺服器（使用 Vite 熱重載）
npm run dev
```

前端應用將在 http://localhost:3000 運行。

詳細說明請參考：[frontend/README.md](./frontend/README.md)

## 環境配置

本專案支援三個環境：**本地開發**、**Staging**、**Production**。

### 本地開發（Development）

**資料庫**：

- 使用純本地 D1 資料庫（在 `.wrangler` 目錄中）
- `wrangler dev` 首次執行時會自動建立
- 使用 `--local` 參數操作本地資料庫

**Secrets 管理**：

- 使用 `.dev.vars` 檔案（已在 `.gitignore` 中）

**重要配置**：

⚠️ **本地開發必須設定 `database_id`**：

```toml
[[d1_databases]]
binding = "DB"
database_name = "free2free-db"
database_id = "local-dev-placeholder"  # 任意值均可
```

### Staging 環境

**建立資料庫**：

```bash
wrangler d1 create free2free-db-staging
# 將 database_id 填入 wrangler.toml 的 [env.staging.d1_databases].database_id
```

**設定 Secrets**：

```bash
wrangler secret put JWT_SECRET --env staging
wrangler secret put SESSION_KEY --env staging
wrangler secret put FACEBOOK_KEY --env staging
wrangler secret put FACEBOOK_SECRET --env staging
wrangler secret put INSTAGRAM_KEY --env staging
wrangler secret put INSTAGRAM_SECRET --env staging
```

**常用指令**：

```bash
# 執行 staging 資料庫 migration
wrangler d1 execute free2free-db-staging --remote --file=./migrations/0001_initial.sql

# 部署到 staging
wrangler deploy --env staging
```

### Production 環境

**資料庫**：

- 已建立雲端 D1 資料庫（`7e2b5c27-c755-42e5-b349-b035b5df3534`）

**設定 Secrets**：

```bash
wrangler secret put JWT_SECRET --env production
wrangler secret put SESSION_KEY --env production
wrangler secret put FACEBOOK_KEY --env production
wrangler secret put FACEBOOK_SECRET --env production
wrangler secret put INSTAGRAM_KEY --env production
wrangler secret put INSTAGRAM_SECRET --env production
```

**CORS_ORIGINS**：

```bash
# 格式：,http://localhost:5173,http://localhost:3000 用,隔開
wrangler secret put CORS_ORIGINS --env production
```

**Debug**：

```bash
wrangler tail --env=production
```

**常用指令**：

```bash
# 執行 production 資料庫 migration
wrangler d1 execute free2free-db --remote --file=./migrations/0001_initial.sql

# 部署到 production
wrangler deploy --env production

# 部署 Frontend
cd frontend
npm run build
wrangler pages deploy dist --project-name=free2free --branch=master
```

**重要**：部署前需要先配置生產環境：

1. 更新 `frontend/.env.production`：

   ```env
   VITE_API_BASE_URL=https://api.your-domain.com
   VITE_ENABLE_MOCK_LOGIN=false
   ```

2. 構建前端：

   ```bash
   cd frontend
   npm run build
   cd ..
   ```

3. 部署：
   ```bash
   wrangler pages deploy dist --project-name=free2free  --branch=master
   ```

詳細說明請參考：[frontend/README.md](./frontend/README.md)

### 環境對比表

| 項目             | 本地開發                | Staging                             | Production                             |
| ---------------- | ----------------------- | ----------------------------------- | -------------------------------------- |
| **啟動指令**     | `wrangler dev`          | `wrangler deploy --env staging`     | `wrangler deploy --env production`     |
| **資料庫位置**   | 本地檔案（`.wrangler`） | 雲端 D1                             | 雲端 D1                                |
| **資料庫建立**   | 自動建立                | `wrangler d1 create`                | 已建立                                 |
| **資料庫遷移**   | `--local`               | `--remote`                          | `--remote`                             |
| **Secrets 管理** | `.dev.vars`             | `wrangler secret put --env staging` | `wrangler secret put --env production` |
| **Secrets 存放** | 本地檔案                | Cloudflare 雲端（加密）             | Cloudflare 雲端（加密）                |

### 重要提醒

⚠️ **`--env` 參數很重要**：

- 部署時必須指定 `--env staging` 或 `--env production`

⚠️ **Secrets 環境隔離**：

- 每個環境的 secrets 是完全獨立的
- 避免使用 production 的 secrets 在 staging 或本地開發

⚠️ **資料庫操作注意**：

- 本地開發用 `--local`
- 雲端環境用 `--remote`
- 避免誤操作 production 資料庫

### 部署前檢查清單

在部署到 production 之前，請確認：

- [ ] 所有測試已通過（`npm run test`）
- [ ] 資料庫遷移已在 staging 測試過
- [ ] **執行 OAuth codes migration** (`0002_add_oauth_codes.sql`)
- [ ] **執行 OAuth states migration** (`0003_add_oauth_states.sql`)
- [ ] production 的 secrets 已設定（包括 FRONTEND_URL）
- [ ] CORS_ORIGINS 已更新為生產域名
- [ ] 檢查 wrangler.toml 中的生產環境設定

新資料庫需依序套用全部遷移。已完成 0020 的環境更新前，先確認資料庫備份及版本，在無莊園、爭議及揪團寫入的時段依序套用 0021、0022，再發布 Worker 和前端。確認舊版 Worker 不再接收寫入後恢復服務，避免舊版領獎流程略過新帳本。

```bash
wrangler d1 execute DB --env production --remote --file=./migrations/0021_security_notifications.sql
wrangler d1 execute DB --env production --remote --file=./migrations/0022_farm_limits.sql
```

### 站內安全通知及資料分頁

- 管理員可在「站內通知」查看登入、敏感寫入、權限拒絕、授權失敗、超限和異常揪團。管理員每分鐘執行至少 10 次管理寫入會另發告警。導覽列每分鐘檢查未讀狀態。每位管理員分別記錄讀取進度，排程清除超過 30 天的事件。重複失敗會抽樣合併，通知數量不代表完整請求次數。
- 「個人資料」的「登出所有裝置」呼叫 `POST /auth/logout-all`，撤銷目前帳號所有工作階段、更新憑證及尚未兌換的登入碼。一般登出仍只撤銷目前工作階段。
- 評價、活動、優惠、地點、我的揪團及收支明細支援 `limit` 1 至 100，預設 100。有下一頁時回傳 `next_cursor`。延續查詢時保持其他條件，將游標以 `cursor` 傳入。`/user/matches?status=all` 可加 `view=profile` 取得統計、`view=active` 取得進行中與待補確認的團，或 `view=history` 取得其餘歷史團。

## 資料庫

### 執行 Migration

**本地開發**：

```bash
# 初始化資料庫
wrangler d1 execute DB --local --file=./migrations/0001_initial.sql
```

**Staging 環境**：

```bash
wrangler d1 execute free2free-db-staging --remote --file=./migrations/0001_initial.sql
```

### 重置測試資料

⚠️ **重要：以下操作會清空所有資料表並重新插入測試資料，請謹慎使用！**

#### 使用 CLI 腳本（推薦）

```bash
# 清理並重置本地資料庫
npm run db:reset

# 清理並重置遠程資料庫（需要輸入 "YES" 確認）
npm run db:reset:remote
```

**CLI 腳本功能**：

- ✅ 清空所有資料表
- ✅ 重置 autoincrement 序列
- ✅ 插入標準化的測試資料
- ✅ 本地環境直接執行
- ✅ 遠程環境需要交互式確認

#### 測試用戶說明

測試資料包含以下標準用戶：

| 用戶類型    | social_id     | 名稱                | 用途       |
| ----------- | ------------- | ------------------- | ---------- |
| Mock User A | `test_user_1` | 測試用戶 A (開局者) | 開局者登入 |
| Mock User B | `test_user_2` | 測試用戶 B (參與者) | 參與者登入 |
| Mock User C | `test_user_3` | 測試用戶 C          | 額外參與者 |

**這些用戶 ID 用於**：

- ✅ 前端 Mock Login (Login.vue)
- ✅ 後端 E2E 測試 (test/e2e/helpers.ts)
- ✅ Frontend E2E 測試 (frontend/e2e)

⚠️ **Production 環境通常不匯入測試資料**，應使用真實資料。

### 資料表結構

- `users` - 使用者資料
- `admins` - 管理員資料
- `locations` - 地點資料
- `activities` - 活動資料
- `matches` - 配對局資料
- `match_participants` - 參與者資料
- `reviews` - 評分資料
- `review_likes` - 評分點讚資料
- `auth_sessions` 保存當前存取憑證識別碼、選用的更新憑證摘要、使用者編號和期限。
- `login_states` 保存 OAuth 交易的服務名稱、瀏覽器及狀態摘要、原分頁的驗證資料和必要的 PKCE 資料。
- `login_codes` 保存短期登入碼摘要、使用者編號、原分頁的驗證資料和期限。
- 舊表 `refresh_tokens`、`sessions`、`oauth_codes`、`oauth_states` 不再用於登入授權。

### 資料庫操作

```bash
# 本地開發
wrangler d1 execute DB --local --command="..."

# Staging
wrangler d1 execute free2free-db-staging --remote --command="..."

# Production
# 這無法執行
wrangler d1 execute free2free-db --remote --command="..."

# 這行才行
# 才會使用 [env.production]
wrangler d1 execute DB --env production --remote --command="..."
```

詳細說明請參考：[TEST_DATA_MANAGEMENT.md](./docs/TEST_DATA_MANAGEMENT.md)

## 安全標頭與請求限制

正式 Worker 的六組 `[[env.production.ratelimits]]` 設定見 `wrangler.toml.example`。部署前執行 `npx wrangler deploy --dry-run --env production` 核對綁定。各限制依 Cloudflare 節點計數，適用於抑制短時間大量操作，無法保證全球精確配額。開發環境可省略綁定。自訂網域設定在 `[env.production]` 之下，不帶 `--env production` 的部署不會接管正式網域。

| 綁定 | 每 60 秒額度 | 計算方式 |
| --- | ---: | --- |
| EDGE_LIMIT | 300 | 來源 IP，排除預檢和登出 |
| LOGIN_LIMIT | 30 | 同一 IP 的登入起始、回呼、交換、更新、登出各自計算 |
| WRITE_LIMIT | 120 | 同一 IP 的寫入，登出另計 |
| READ_LIMIT | 120 | 同一 IP 的讀取；已驗證帳號的讀取另以帳號計算 |
| ACCOUNT_LIMIT | 60 | 已驗證帳號的寫入，登出另計 |
| CREATE_LIMIT | 10 | 同一帳號的開團、管理員匯入優惠各自計算 |

IP 取自 Cloudflare 提供的 `CF-Connecting-IP` 並雜湊後使用。預檢由 CORS 中介層處理。超限回傳 HTTP 429，正式環境所需的限流綁定故障時回傳 HTTP 503，兩者均附 `Retry-After: 60`，並將綁定名稱記入 `security_events` 供管理員通知顯示。請求內容超過 64 KiB 回傳 HTTP 413。測試使用本機隔離環境，不在正式站大量發送請求。

前端由 Cloudflare Pages 讀取 `frontend/public/_headers`，建置後確認 `dist/_headers` 存在。更換正式 API 網域時，同步調整 `connect-src` 和正式前端的 API 設定。Worker 回應標頭由 `src/middleware/security.ts` 設定。相依套件可在根目錄、`frontend`、`frontend/e2e` 分別執行 `npm audit --include=dev` 檢查。

## 認證

### OAuth 登入與登出

前端與 API 可使用不同網域。正式環境應設定 HTTPS 的 `FRONTEND_URL`、`BACKEND_API_BASE_URL`、對應的 `CORS_ORIGINS`、簽署密鑰與 Facebook、Google、LINE 的服務設定。每個服務的回呼網址為 API 網域下的 `/auth/:provider/callback`。

1. 登入頁使用 Web Crypto 產生隨機驗證碼，只在目前分頁保存，並在 localStorage 留下 5 分鐘內有效的備份，供內建瀏覽器或切換 App 後遺失 sessionStorage 時使用。前端以 SHA-256 摘要作為 `challenge` 前往 `GET /auth/:provider`。後端建立限時 5 分鐘的交易，設定 Secure、HttpOnly、SameSite=Lax 的主機限定 Cookie。Google 和 LINE 另使用服務端 PKCE。
2. 服務回呼需符合登入服務、原瀏覽器 Cookie、隨機狀態和期限。資料庫以單一操作核對並取走交易。短期登入碼以網址片段交回前端，前端立即清除網址並以 `POST /auth/exchange-code` 送出 `code` 和原分頁的 `verifier`。登入碼同樣限時 5 分鐘且只能使用一次。
3. 瀏覽器只在 sessionStorage 保存 15 分鐘的存取憑證與使用者資料，未啟用自動續期。自行另開的分頁可能需要重新登入。每個受保護請求都會核對簽章、用途、簽發者、接收者、期限、工作階段及資料庫中的最新權限。模擬登入僅在 development 且 `ENABLE_MOCK_LOGIN=true` 時可用，該開關只應設定於 `.dev.vars`，部署不會讀取此檔。
4. `POST /auth/logout` 使用目前的 Bearer 存取憑證撤銷該工作階段。登出先清除本機登入資料，並通知共享該工作階段的其他分頁。網路中斷時會提示無法確認伺服器撤銷。
5. 需要續期的 API 用戶端可在交換時明確指定 `include_refresh: true`。更新憑證期限為 7 天。呼叫 `POST /auth/refresh` 時傳入 `refresh_token`，每次成功都會輪替整對憑證。請序列化更新請求，重用已輪替的憑證會撤銷該工作階段。
6. 新表期限使用 Unix 秒數。既有每小時排程會同步執行新版登入資料清理。舊版授權資料不得用於恢復登入。

### 驗證

- `test/unit/jwt.test.ts` 涵蓋用途、舊格式及到期邊界。
- `test/integration/auth-security.test.ts` 在隔離 D1 測試三家服務的登入交易、一次性使用、撤銷、權限變更和憑證輪替。外部服務回應由測試替身提供。
- `node scripts/run-e2e.js auth-security.spec.ts` 驗證桌機與手機瀏覽器登入資料清除、分頁同步、連線失敗及回呼處理。

## 專案結構

```
src/
├── lib/           # 工具函數（db, kv, jwt, oauth）
├── routes/        # API 路由處理器
├── middleware/    # 中介層（cors, auth, error）
├── types/         # TypeScript 類型定義
└── index.ts       # 主入口
migrations/        # 資料庫 migration 檔案
scripts/           # 維護腳本
├── reset-test-data.sql      # 測試資料重置腳本
└── clean-database.ts        # CLI 資料庫清理腳本
test/              # 測試檔案
├── e2e/          # E2E 測試
│   ├── helpers.ts              # 測試輔助函數
│   ├── test-flow.test.ts       # 配對完整流程測試
│   ├── concurrent-join.test.ts # 競態條件測試
│   ├── capacity-check.test.ts  # 容量驗證測試
│   ├── review-validation.test.ts # 審核驗證測試
│   └── review-permission.test.ts # 評分權限驗證測試
└── integration/ # 整合測試
```

## E2E 測試

在專案根目錄執行完整套件。

```bash
npm run e2e
```

第一次使用時，先依照[安裝步驟](frontend/e2e/QUICKSTART.md)安裝三個目錄的相依套件及 Playwright 瀏覽器。測試無需先啟動開發服務、登入 Cloudflare 或清空資料庫。

| 測試組別 | 目前項數 | 單獨執行 |
| --- | ---: | --- |
| [API（Vitest）](test/e2e/README.md) | 16 | `npm run test:e2e` |
| 桌面版（Chromium） | 65 | `npm run e2e -- --project=chromium` |
| 手機版（WebKit 模擬 iPhone 13） | 65 | `npm run e2e -- --project=mobile` |

每組使用隨機的本機連接埠、獨立的 Wrangler 設定及 D1 資料夾。腳本依序套用 `migrations/` 中的 SQL，再將 `scripts/reset-test-data.sql` 載入新建的暫存 D1。測試結束或失敗時，腳本會關閉服務並清除該組暫存資料。既有開發資料庫與正式資料庫都不會用於這些測試。

完整執行時，任一組失敗就會停止並回傳非零狀態。全部通過會顯示實際通過總數，目前為 `E2E: 146 passed`。查看[瀏覽器報告與除錯方式](frontend/e2e/QUICKSTART.md)。

## API 文檔

請參考 [API.md](./API.md)

## 測試資料管理

詳細的測試資料管理方案請參考：[TEST_DATA_MANAGEMENT.md](./docs/TEST_DATA_MANAGEMENT.md)

## 遷移進度

- ✅ 階段 1：基礎架構設置
- ✅ 階段 2：資料層遷移
- ✅ 階段 3：認證系統遷移
- ✅ 階段 4：API 路由實現
- ✅ 階段 5：測試與部署

## 授權

MIT

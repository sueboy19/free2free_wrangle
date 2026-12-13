# 揪團 E2E 快速開始

所有指令都在專案根目錄執行。本流程已用 Node.js 24 驗證。第一次安裝需要網路。根目錄鎖定的 ESLint 與 TypeScript ESLint 外掛版本有相依衝突，安裝時使用 `--legacy-peer-deps`。

```bash
npm ci --legacy-peer-deps
npm ci --prefix frontend
npm ci --prefix frontend/e2e
npm run e2e:install
```

## 一鍵執行

```bash
npm run e2e
```

指令依序執行 16 項 API、41 項 Chromium、41 項 WebKit 手機版測試。每組都會建立新的本機 D1 和本機 Worker，瀏覽器測試另由 Playwright 啟動 Vite。無須準備正式環境憑證、手動啟動伺服器或重設資料庫。

測試使用兩個模擬帳號輪流開團與報名，涵蓋主揪審核、撤回、取消、完成揪團與互評。部分情境會模擬 API 回應及第三方 OAuth 登入。WebKit 使用 iPhone 13 裝置設定。

## 只跑指定組別或案例

```bash
npm run test:e2e
npm run e2e -- --project=chromium
npm run e2e -- --project=mobile
npm run e2e -- --project=chromium --grep "雙向揪團流程"
npm run e2e:headed -- --project=chromium
npm run e2e:debug -- --project=mobile
npm run e2e:ui -- --project=chromium
```

加入 Playwright 篩選或除錯參數時，指令只執行瀏覽器測試。每次重跑都會建立新的測試環境。

## 查看結果

完整測試會列出每組通過數與總計。任一組失敗時，指令會回傳非零狀態。瀏覽器測試預設不重試。HTML 報告、JSON 統計與失敗時的截圖及影片分別存放在 `frontend/e2e/playwright-report/` 和 `frontend/e2e/test-results/` 下，依組別區分。

```bash
npm run test:report --prefix frontend/e2e -- playwright-report/chromium
npm run test:report --prefix frontend/e2e -- playwright-report/mobile
```

如果 Playwright 找不到瀏覽器，請重新執行 `npm run e2e:install`。若啟動時連接埠已被占用，可重跑指令取得新的連接埠。腳本不會沿用既有的開發服務。

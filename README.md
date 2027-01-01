# 曬得乾嗎｜台中日照曬衣預報
Node.js + Express + NeDB + Vue 3 + GSAP ScrollTrigger + Leaflet + Three.js

## 本機執行（Node 20 以上）
1. 到 https://opendata.cwa.gov.tw 註冊，取得「API 授權碼」。
2. 複製 `.env.example` 成 `.env`，填入 `CWA_API_KEY`。
3. （建議）下載臺中兩個 `.pmtiles` 放進 `data/buildings/`，見該資料夾說明。
4. `npm install` → `npm start` → 開 http://localhost:3000
5. `npm test` 跑單元測試。

## 部署到 Render
1. 整個資料夾推到 GitHub（`.env` 已排除）。
2. Render → New → Web Service → 選 repo；Build：`npm install`，Start：`npm start`。
3. Environment 加入 `CWA_API_KEY`。
4. 注意：免費方案的磁碟不保存，重新部署後紀錄會清空；需保存可改用 MongoDB。

## 上線前檢查
- [ ] 畫面沒有「示範天氣」字樣
- [ ] 建物來源顯示國土測繪中心（不是 OSM 備援）
- [ ] 找一棟認得的大樓核對高度
- [ ] 實地觀察陽台被遮的時間，和預估比較
- [ ] 手機、平板、電腦版面

## 限制
未考慮地形、樹木、雨遮、反射光；降雨時間為逐 3 小時；曬乾時間為未經實測的經驗模型；提醒需保持網頁開啟。

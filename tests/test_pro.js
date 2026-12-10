// 漢字加拼音：訂閱功能測試（Playwright，登入與雲端都用假的轉接器，不碰真的 Firebase）
// 用法：node tests/test_pro.js [截圖資料夾]
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/npm-tools/node_modules/playwright')); }
const fs = require('fs'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const SHOT = process.argv[2] || null; if (SHOT) fs.mkdirSync(SHOT, { recursive: true });
let pass = 0, fail = 0;
function ok(c, name, extra) { if (c) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗', name, extra !== undefined ? '→ ' + JSON.stringify(extra) : ''); } }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  let f = path.normalize(path.join(ROOT, url)); if (fs.statSync(ROOT) && fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
const FUTURE = Date.now() + 90 * 864e5, PAST = Date.now() - 864e5;

// 假轉接器：cfg = { user, plan, cloud }；呼叫紀錄放在 window.__calls
const fakeInit = cfg => `(function(){
  const cfg = ${JSON.stringify(cfg)}; window.__calls = []; window.__cfg = cfg;
  let cb = null;
  window.__pinyinAdapter = {
    async init(f) { cb = f; window.__calls.push('init'); f(cfg.user || null); },
    async login() { window.__calls.push('login'); cfg.user = cfg.loginUser || { uid: 'u1', email: 'teacher@example.com', emailVerified: true }; cb(cfg.user); },
    async logout() { window.__calls.push('logout'); cfg.user = null; cb(null); },
    async getPlan() { window.__calls.push('getPlan'); return cfg.plan || null; },
    async getSettings() { window.__calls.push('getSettings'); return cfg.cloud || null; },
    async putSettings(u, d) { window.__calls.push('put'); window.__puts = (window.__puts || []).concat([JSON.parse(JSON.stringify(d))]); const ts = Date.now(); cfg.cloud = Object.assign({}, d, { updatedAt: ts }); return ts; }
  };
})();`;

async function open(browser, cfg, ls) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'zh-TW' });
  const page = await ctx.newPage(); const errors = [], reqs = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => { if (/gstatic|googleapis|firebase/.test(r.url())) reqs.push(r.url()); });
  await ctx.addInitScript(([ini, lsv]) => { try { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); for (const k in lsv) localStorage.setItem(k, lsv[k]); } } catch (e) {} }, [null, ls || {}]);
  if (cfg) await ctx.addInitScript(fakeInit(cfg));
  await page.goto('http://127.0.0.1:' + server.address().port + '/index.html');
  await page.waitForSelector('#src');
  return { page, ctx, errors, reqs };
}
const vis = (page, sel) => page.$eval(sel, e => !e.hidden && getComputedStyle(e).display !== 'none');
const gateOpen = page => page.$eval('#gate', e => !e.hidden);
const gateText = page => page.$eval('#gate', e => e.textContent);
const pixel = page => page.evaluate(() => { const c = document.getElementById('cv'); const d = c.getContext('2d').getImageData(4, 4, 1, 1).data; return [d[0], d[1], d[2]]; });
const openRules = async page => { await page.evaluate(() => { document.querySelector('#imgBox').open = false; }); if (!(await page.$eval('#rulesBox', e => e.open))) await page.click('#rulesBox summary'); };
const setSign = (page, v) => page.evaluate(v => { const e = document.getElementById('signText'); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();

  console.log('\n[免費版・沒登入] 不載入 Firebase，訂閱功能都有鎖');
  { const { page, ctx, errors, reqs } = await open(browser, null);
    ok(reqs.length === 0, '沒有連到任何 Firebase／Google 網址', reqs);
    ok(await page.$eval('body', b => b.classList.contains('free')), '頁面是免費版');
    ok(await vis(page, '#btnLogin') && !(await vis(page, '#btnLogout')), '只看到「訂閱者登入」');
    await page.fill('#src', '你好，我是Ben。');
    await page.click('#btnAdd'); ok(await gateOpen(page), '增加第二個文字框：跳出訂閱提示'); ok((await gateText(page)).includes('第二個文字框'), '提示寫出是哪個功能');
    ok((await gateText(page)).includes('訂閱者登入'), '沒登入：有「訂閱者登入」按鈕');
    await page.click('#gateBtns >> text=關閉'); ok(!(await gateOpen(page)), '可以關掉提示');
    ok(await page.$eval('#box2', e => e.hidden), '沒有出現第二個文字框');
    await page.click('#imgBox summary');
    await page.click('[data-key=theme] [data-val=custom]'); ok(await gateOpen(page), '底圖顏色「自選」：跳提示'); await page.click('#gateBtns >> text=關閉');
    ok(await page.evaluate(() => __pinyinTool.state.s.theme) !== 'custom', '底圖沒有被改成自選');
    await page.click('[data-key=colorOn] [data-val=on]'); ok(await gateOpen(page), '文字顏色「自選」：跳提示'); await page.click('#gateBtns >> text=關閉');
    await page.click('#signText'); ok(await gateOpen(page), '自訂署名：跳提示'); await page.click('#gateBtns >> text=關閉');
    ok(await page.$eval('#signText', e => e.readOnly), '署名欄是唯讀');
    await openRules(page); await page.click('#custom'); ok(await gateOpen(page), '自訂讀音規則：跳提示'); await page.click('#gateBtns >> text=關閉');
    ok(await page.$eval('#custom', e => e.value) === '', '規則欄沒有被寫入');
    ok(await page.$$eval('.pro-lock', n => n.length) >= 5, '鎖頭標記都在', await page.$$eval('.pro-lock', n => n.length));
    ok(errors.length === 0, '沒有頁面錯誤', errors); await ctx.close(); }

  console.log('\n[免費版] 以前存的訂閱設定，輸出時不套用');
  { const old = { custom: '你好=ni3 hao3', manual: {}, s: { theme: 'custom', customBg: '#FF0000', sign: true, signText: '@別人的帳號' }, blocks: [{ text: '你好', colorOn: 'on', han: '#00FF00' }, { text: '第二段' }] };
    const { page, ctx, errors } = await open(browser, null, { 'pinyinTool.v1': JSON.stringify(old) });
    await wait(400);
    const px = await pixel(page); ok(!(px[0] > 200 && px[1] < 60), '自選底色（紅）沒有套用', px);
    ok(await page.$eval('#box2', e => e.hidden), '第二個文字框不顯示');
    ok(await page.$eval('#signText', e => e.value) === '@cadadiaunosminutos_ben_chino', '署名顯示預設');
    ok(!(await page.$eval('#txtOut', e => e.textContent)).includes('第二段'), '文字版沒有第二段');
    ok(await page.evaluate(() => __pinyinTool.state.blocks.length) === 2, '本機資料沒有被刪（續訂後會回來）');
    ok(errors.length === 0, '沒有頁面錯誤', errors); await ctx.close(); }

  console.log('\n[訂閱中] 全部功能可用');
  { const cfg = { user: null, plan: { plan: 'year', expiresAt: FUTURE }, cloud: null };
    const { page, ctx, errors } = await open(browser, cfg);
    await page.click('#btnLogin'); await page.waitForFunction(() => __pinyinTool.isPro());
    ok(await vis(page, '#btnLogout') && !(await vis(page, '#btnLogin')), '登入後顯示登出');
    ok((await page.$eval('#acctInfo', e => e.textContent)).includes('訂閱中'), '顯示「訂閱中（到期…）」');
    ok(!(await page.$eval('body', b => b.classList.contains('free'))), '鎖頭拿掉');
    await page.click('#gateBtns >> text=先不要'); // 同步詢問
    await page.fill('#src', '你好，我是Ben。');
    await page.click('#btnAdd'); ok(!(await gateOpen(page)) && await vis(page, '#box2'), '可以增加第二個文字框');
    await page.fill('#src2', '第二段文字');
    await page.click('#imgBox summary');
    await page.click('[data-key=theme] [data-val=custom]'); ok(await page.evaluate(() => __pinyinTool.state.s.theme) === 'custom', '底圖自選可用');
    await page.fill('#cBg', '#ff0000'); await wait(300); const px = await pixel(page); ok(px[0] > 200 && px[1] < 60, '自選底色真的畫出來', px);
    await page.click('[data-key=colorOn] [data-val=on]'); ok(await vis(page, '#textColors'), '文字顏色自選可用');
    await page.fill('#signText', '@我的帳號'); ok(await page.evaluate(() => __pinyinTool.state.s.signText) === '@我的帳號', '自訂署名可用');
    await openRules(page); await page.fill('#custom', '你好=nǐ hǎo'); ok(await page.evaluate(() => __pinyinTool.state.custom) === '你好=nǐ hǎo', '自訂讀音規則可用');
    if (SHOT) await page.screenshot({ path: path.join(SHOT, 'pro.png') });
    // 登出回到免費
    await page.click('#btnLogout'); await page.waitForFunction(() => !__pinyinTool.isPro());
    ok(await page.$eval('body', b => b.classList.contains('free')), '登出後回到免費版');
    ok(errors.length === 0, '沒有頁面錯誤', errors); await ctx.close(); }

  console.log('\n[過期] 當免費版，並提示了解訂閱');
  { const cfg = { user: { uid: 'u2', email: 'old@example.com', emailVerified: true }, plan: { plan: 'month', expiresAt: PAST } };
    const { page, ctx, errors } = await open(browser, cfg); await wait(300);
    ok(await page.evaluate(() => __pinyinTool.isPro()) === false, '不是訂閱中');
    ok((await page.$eval('#acctInfo', e => e.textContent)).includes('免費版'), '顯示免費版');
    ok(await page.$('#acctInfo a') !== null, '有「了解訂閱」連結');
    await page.click('#btnAdd'); ok((await gateText(page)).includes('不是訂閱中'), '提示說帳號不是訂閱中');
    ok(!(await gateText(page)).includes('訂閱者登入'), '已登入：不再顯示登入按鈕');
    ok(!(await page.evaluate(() => (__calls || []).includes('getSettings'))), '不讀雲端設定');
    ok(errors.length === 0, '沒有頁面錯誤', errors); await ctx.close(); }

  console.log('\n[沒有方案資料的帳號] 當免費版');
  { const cfg = { user: { uid: 'u3', email: 'new@example.com', emailVerified: true }, plan: null };
    const { page, ctx, errors } = await open(browser, cfg); await wait(300);
    ok(await page.evaluate(() => __pinyinTool.isPro()) === false, '免費版');
    ok(errors.length === 0, '沒有頁面錯誤', errors); await ctx.close(); }

  console.log('\n[管理員] 視為訂閱中，信箱沒驗證就不算');
  { const { page, ctx } = await open(browser, { user: { uid: 'a', email: 'a2224907@gmail.com', emailVerified: true }, plan: null }); await wait(300);
    ok(await page.evaluate(() => __pinyinTool.isPro()) === true, '已驗證的管理員信箱：訂閱中'); ok((await page.$eval('#acctInfo', e => e.textContent)).includes('管理員'), '顯示管理員'); await ctx.close(); }
  { const { page, ctx } = await open(browser, { user: { uid: 'a', email: 'a2224907@gmail.com', emailVerified: false }, plan: null }); await wait(300);
    ok(await page.evaluate(() => __pinyinTool.isPro()) === false, '沒驗證的同信箱：不算'); await ctx.close(); }

  console.log('\n[雲端同步] 第一次：雲端沒資料 → 問要不要同步');
  { const cfg = { user: { uid: 'u1', email: 'teacher@example.com', emailVerified: true }, plan: { plan: 'year', expiresAt: FUTURE }, cloud: null };
    const { page, ctx, errors } = await open(browser, cfg, { 'pinyinTool.v1': JSON.stringify({ custom: '垃圾=lè sè', manual: {}, s: { signText: '@存在這台' }, blocks: [{ text: '不要上傳的內容', size: 'l' }] }) });
    await page.waitForSelector('#gate:not([hidden])'); ok((await gateText(page)).includes('要同步到雲端嗎'), '跳出同步詢問');
    ok(await page.evaluate(() => (window.__puts || []).length) === 0, '還沒按之前不上傳');
    await page.click('#gateBtns >> text=同步'); await wait(300);
    const puts = await page.evaluate(() => window.__puts || []);
    ok(puts.length === 1, '按同步後上傳一次', puts.length);
    const d = puts[0] || {};
    ok(d.s && d.s.signText === '@存在這台' && d.custom === '垃圾=lè sè', '上傳設定、署名、自訂規則');
    ok(Array.isArray(d.blocks) && d.blocks[0] && d.blocks[0].size === 'l' && !('text' in d.blocks[0]), '文字框只上傳樣式、不傳內容');
    ok(!JSON.stringify(d).includes('不要上傳的內容'), '文字內容沒有出現在上傳資料裡');
    ok(Object.keys(d).sort().join() === 'blocks,custom,manual,s', '欄位和資料庫規則一致', Object.keys(d));
    await page.click('#imgBox summary'); await page.fill('#signText', '@改過了');
    await wait(1900);
    ok(await page.evaluate(() => (window.__puts || []).length) === 2 && await page.evaluate(() => window.__puts[1].s.signText) === '@改過了', '改設定後自動再同步一次');
    ok((await page.$eval('#btnSync', e => e.textContent)).includes('開'), '按鈕顯示「雲端同步：開」');
    await page.click('#btnSync'); ok((await page.$eval('#btnSync', e => e.textContent)).includes('關'), '可以關掉同步');
    await page.fill('#signText', '@關掉之後'); await wait(1900);
    ok(await page.evaluate(() => (window.__puts || []).length) === 2, '關掉後不再上傳');
    ok(errors.length === 0, '沒有頁面錯誤', errors); await ctx.close(); }

  console.log('\n[雲端同步] 第一次：雲端已有資料 → 選擇用雲端的');
  { const cloud = { s: { signText: '@來自雲端', theme: 'jade' }, blocks: [{ size: 's', colorOn: 'off' }], custom: '一般=yì bān', manual: {}, updatedAt: Date.now() - 1000 };
    const cfg = { user: { uid: 'u1', email: 'teacher@example.com', emailVerified: true }, plan: { plan: 'year', expiresAt: FUTURE }, cloud };
    const { page, ctx, errors } = await open(browser, cfg);
    await page.waitForSelector('#gate:not([hidden])'); ok((await gateText(page)).includes('雲端已有設定'), '跳出「雲端已有設定」');
    await page.fill('#src', '你好'); await page.click('#gateBtns >> text=用雲端的'); await wait(300);
    ok(await page.evaluate(() => __pinyinTool.state.s.signText) === '@來自雲端' && await page.evaluate(() => __pinyinTool.state.s.theme) === 'jade', '套用雲端的設定');
    ok(await page.$eval('#src', e => e.value) === '你好', '打在框裡的文字沒被蓋掉');
    ok(await page.$eval('#custom', e => e.value) === '一般=yì bān', '自訂規則也同步下來');
    ok(await page.evaluate(() => (window.__puts || []).length) === 0, '選用雲端的不會把雲端蓋掉');
    ok(errors.length === 0, '沒有頁面錯誤', errors); await ctx.close(); }

  console.log('\n[雲端同步] 選「先不要」之後不再問');
  { const cfg = { user: { uid: 'u1', email: 'teacher@example.com', emailVerified: true }, plan: { plan: 'year', expiresAt: FUTURE }, cloud: null };
    const { page, ctx } = await open(browser, cfg);
    await page.waitForSelector('#gate:not([hidden])'); await page.click('#gateBtns >> text=先不要'); await wait(200);
    await page.reload(); await page.waitForSelector('#src'); await wait(500);
    ok(!(await gateOpen(page)), '重新整理後不再跳詢問'); ok(await page.evaluate(() => (window.__puts || []).length) === 0, '沒有上傳'); await ctx.close(); }

  console.log('\n[雲端同步] 已同步過：別台改過的雲端設定，開頁面時套用');
  { const cfg = { user: { uid: 'u1', email: 'teacher@example.com', emailVerified: true }, plan: { plan: 'year', expiresAt: FUTURE },
      cloud: { s: { signText: '@別台改的' }, blocks: [{}], custom: '', manual: {}, updatedAt: Date.now() } };
    const { page, ctx } = await open(browser, cfg, { 'pinyinTool.sync.u1': JSON.stringify({ ts: Date.now() - 100000, on: true }) });
    await wait(600);
    ok(await page.evaluate(() => __pinyinTool.state.s.signText) === '@別台改的', '雲端比較新：直接套用'); ok(!(await gateOpen(page)), '不再詢問'); await ctx.close(); }

  console.log('\n[雲端同步] 兩台裝置：不互相蓋掉');
  { const U = { uid: 'u1', email: 'teacher@example.com', emailVerified: true }, T0 = Date.now() - 60000;
    const base = () => ({ user: U, plan: { plan: 'year', expiresAt: FUTURE }, cloud: { s: { signText: '@原本' }, blocks: [{}], custom: '', manual: {}, updatedAt: T0 } });
    const ls = { 'pinyinTool.sync.u1': JSON.stringify({ ts: T0, on: true }) };
    { const { page, ctx, errors } = await open(browser, base(), ls); await wait(2300);
      const n0 = await page.evaluate(() => (window.__puts || []).length);
      await page.evaluate(() => { __cfg.cloud = { s: { signText: '@別台改的' }, blocks: [{}], custom: '', manual: {}, updatedAt: Date.now() + 1000 }; });
      await setSign(page, '@這台改的'); await wait(2200);
      ok(await page.evaluate(() => (window.__puts || []).length) === n0, '上傳前發現雲端比較新：不上傳、不蓋掉別台');
      ok(await page.evaluate(() => __pinyinTool.state.s.signText) === '@別台改的', '改套用雲端的版本');
      ok((await page.$eval('#syncMsg', e => e.textContent)).includes('另一台剛改過'), '畫面提示請再調整一次');
      await setSign(page, '@再改一次'); await wait(2200);
      ok(await page.evaluate(() => (window.__puts || []).length) === n0 + 1 && await page.evaluate(() => __cfg.cloud.s.signText) === '@再改一次', '再改一次就正常上傳');
      ok(errors.length === 0, '沒有頁面錯誤', errors); await ctx.close(); }
    { const { page, ctx } = await open(browser, base(), ls); await wait(2300);
      await page.evaluate(() => { __cfg.cloud = { s: { signText: '@切回來要看到' }, blocks: [{}], custom: '', manual: {}, updatedAt: Date.now() + 1000 }; window.dispatchEvent(new Event('focus')); }); await wait(500);
      ok(await page.evaluate(() => __pinyinTool.state.s.signText) === '@切回來要看到', '切回這個頁面時，雲端有新設定就先套用'); await ctx.close(); }
    { const cfg = base(); cfg.cloud.updatedAt = Date.now() + 5000;
      const { page, ctx } = await open(browser, cfg, {}); await page.waitForSelector('#gate:not([hidden])');
      await setSign(page, '@保留這台的'); await page.click('#gateBtns >> text=保留這台'); await wait(500);
      ok(await page.evaluate(() => __cfg.cloud.s.signText) === '@保留這台的', '第一次選「保留這台」：確實用這台蓋掉雲端'); await ctx.close(); }
  }

  console.log('\n[手機版面] 「雲端已有設定」三個按鈕同一排；預覽圖不會被選字');
  { const cfg = { user: { uid: 'u1', email: 'teacher@example.com', emailVerified: true }, plan: { plan: 'year', expiresAt: FUTURE },
      cloud: { s: {}, blocks: [{}], custom: '', manual: {}, updatedAt: Date.now() } };
    const { page, ctx } = await open(browser, cfg, {}); await page.waitForSelector('#gate:not([hidden])');
    for (const w of [393, 375, 360]) {
      await page.setViewportSize({ width: w, height: 800 }); await wait(150);
      const tops = await page.$$eval('#gateBtns button', bs => bs.map(b => Math.round(b.getBoundingClientRect().top)));
      ok(tops.length === 3 && new Set(tops).size === 1, w + ' 寬：三個按鈕在同一排', tops);
    }
    await page.click('#gateBtns >> text=先不要同步'); await page.fill('#src', '我是台灣人');
    const us = await page.$eval('#cv', e => getComputedStyle(e).userSelect + '|' + (getComputedStyle(e).webkitTouchCallout || 'none'));
    ok(us.startsWith('none'), '預覽圖不能選字', us);
    const prevented = await page.$eval('#cv', e => { const ev = new Event('selectstart', { cancelable: true }); e.dispatchEvent(ev); return ev.defaultPrevented; });
    ok(prevented, '長按選字被擋下');
    await ctx.close(); }

  console.log('\n[楷體字型] 手機載入網路楷體，Windows／Mac 用系統的');
  { const UAS = { iPhone: ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', true],
      Android: ['Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36', true],
      Windows: ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36', false],
      Mac: ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', false] };
    for (const [name, [ua, want]] of Object.entries(UAS)) {
      const ctx = await browser.newContext({ userAgent: ua, viewport: { width: 393, height: 800 } }); const page = await ctx.newPage();
      await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '/* stub */' }));
      await page.goto('http://127.0.0.1:' + server.address().port + '/index.html'); await page.waitForSelector('#src');
      ok(!(await page.$('link[href*="LXGW"]')), name + '：沒打字前不載入字型');
      await page.fill('#src', '我是楷體'); await wait(400);
      const has = !!(await page.$('link[href*="LXGW"]'));
      ok(has === want, name + (want ? '：打字後載入霞鶩文楷' : '：不載入，用系統楷體'), has);
      if (want) { await page.click('#fontSeg [data-val=hei]').catch(() => {}); }
      await ctx.close(); }
    const ctx = await browser.newContext({ userAgent: UAS.iPhone[0], viewport: { width: 393, height: 800 } }); const page = await ctx.newPage();
    await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '/* stub */' }));
    await page.goto('http://127.0.0.1:' + server.address().port + '/index.html'); await page.waitForSelector('#src');
    await page.evaluate(() => { document.querySelector('[data-val=hei]').click(); }); await page.fill('#src', '黑體不載入'); await wait(300);
    ok(!(await page.$('link[href*="LXGW"]')), 'iPhone：選黑體時不載入楷體字型'); await ctx.close(); }

  console.log('\n[過期後] 不讀、不寫雲端');
  { const cfg = { user: { uid: 'u1', email: 'teacher@example.com', emailVerified: true }, plan: { plan: 'year', expiresAt: PAST },
      cloud: { s: { signText: '@雲端' }, blocks: [{}], custom: '', manual: {}, updatedAt: Date.now() } };
    const { page, ctx } = await open(browser, cfg, { 'pinyinTool.sync.u1': JSON.stringify({ ts: 1, on: true }) });
    await wait(600);
    ok(!(await page.evaluate(() => __calls.includes('getSettings') || __calls.includes('put'))), '沒有讀也沒有寫'); await ctx.close(); }

  await browser.close(); server.close();
  console.log('\n通過 ' + pass + '，失敗 ' + fail); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

'use strict';
/* Magician 的桌面外殼。
   做的事：開一個黑色的視窗、把 Magician 的畫面放進去、把這個程式自己對外的路全部關掉、把對話框接到使用者自己裝的 agent。
   - 畫面是組出來的：工作區的「模板.html」（畫面與計算的程式）＋帶著行情的成品裡的資料，組成一個檔再載入。
     所以 agent（或使用者自己）改了工作區的模板或指標庫，這裡重新組、重新載入，不用另外裝 Python；對話會接回來。
     改壞了載不起來，就退回上一個能用的畫面，並把錯誤交給畫面（它會告訴 agent）。
   - 視窗只載入那一個組好的檔；其他任何網址（http、https、別的本機檔）一律擋掉。
   - 不開任何在聽的埠（沒有本機伺服器、沒有遠端除錯埠）。
   - 這個程式自己的網路整個關掉：網域一律查不到、代理指到不存在的地方、背景連線關掉。要讓畫面自己連外（接 API、即時行情），要改的是這個檔。
   - 網頁那一邊沒有 Node 的能力（sandbox、contextIsolation）；它只拿得到 preload.js 給的四個函式（送話、停、畫面好了、收回答）。
   - 對話框接的 agent 是使用者自己裝的指令工具（agent.js 啟動的另一個程式）；連到模型公司的是那個工具，不是這個程式。 */
const { app, BrowserWindow, Menu, session, dialog, nativeTheme, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const agent = require('./agent');

const BG = '#111111', FG = '#efefef';
const ICON = path.join(__dirname, 'resources', 'icon.ico');
/* 原版在哪（模板、指標庫、策略檔、產檔程式、帶行情的成品）：裝好的軟體是跟著安裝檔放進去的 resources\Magician\；開發時是隔壁的 Magician\ 資料夾 */
const SRC = path.join(app.isPackaged ? process.resourcesPath : path.join(__dirname, '..'), 'core');
/* 行情從哪一份成品拿：指令後面給的 → 環境變數 MAGICIAN_HTML → 原版那一份。工作區裡有自己產的 Magician.html 就用那一份 */
const argHtml = process.argv.slice(1).find(a => /\.html?$/i.test(a));
const BASE = path.resolve(argHtml || process.env.MAGICIAN_HTML || path.join(SRC, 'Magician.html'));
const MARK = '<!--DATA-->', TPL_NAME = '模板.html', LIB_NAME = '指標庫.tsv', STRAT_NAME = '策略.tsv';

/* 這個程式自己不連任何地方（要在 app ready 之前設） */
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
app.commandLine.appendSwitch('proxy-server', 'http://127.0.0.1:9');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('disable-sync');
app.commandLine.appendSwitch('no-pings');
app.setName('Magician');
if (process.platform === 'win32') app.setAppUserModelId('Magician');
nativeTheme.themeSource = 'dark';

/* 測試用（只在開發時）：設了 MAGICIAN_USERDATA 就用另外的使用者資料夾——設定、工作區、「只開一個」的鎖都跟平常那一份分開，測試才不會動到使用者正開著的視窗 */
if (!app.isPackaged && process.env.MAGICIAN_USERDATA) app.setPath('userData', path.resolve(process.env.MAGICIAN_USERDATA));
if (!app.requestSingleInstanceLock()) app.quit();

let win = null, AG = null;
let WORK = '', PAGE = '', GOOD = '', HOME = '';
const sameFile = u => { try { return new URL(u).href.split('#')[0] === HOME } catch (e) { return false } };
const okUrl = u => sameFile(u) || /^(about:blank|about:srcdoc|blob:|data:|devtools:|chrome-devtools:)/.test(u);

/* ---------- 組出畫面 ---------- */
/* 「指標庫.tsv」→ 畫面要的那一串（跟 產檔.py 的 read_library 同一個格式）。寫得不對的那幾列不收，原因一起回傳；公式本身由畫面檢查 */
const LIB_COLS = ['代號', '名稱', '分類', '畫在哪', '公式', '參數', '說明'], LIB_AT = { 'K線上': 0, '副圖': 1, '標記': 2 };
function parseLib(text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/), out = [], errs = [];
  if (!lines[0] || lines[0].split('\t').map(x => x.trim()).join('\t') !== LIB_COLS.join('\t')) return { lib: null, err: '第一列要是這幾欄（用 tab 分隔）：' + LIB_COLS.join('、') };
  lines.slice(1).forEach((line, i) => {
    if (!line.trim()) return;
    const c = line.split('\t').map(x => x.trim()); while (c.length < LIB_COLS.length) c.push('');
    const [lid, nm, cat, at, formula, params, note] = c, where = `第 ${i + 2} 列`;
    if (!lid || !nm || !formula || !Object.prototype.hasOwnProperty.call(LIB_AT, at)) { errs.push(`${where}：代號、名稱、公式都要填，畫在哪要寫 K線上、副圖、標記 其中一個`); return }
    if (out.some(x => x[0] === lid)) { errs.push(`${where}：代號 ${lid} 重複了`); return }
    const ps = []; let bad = '';
    for (const part of params.split(/[,，]/).map(x => x.trim()).filter(Boolean)) {
      const m = /^([A-Z][A-Z0-9]{0,3})\s*[=＝]\s*(\d{1,7}(?:\.\d{1,4})?)$/.exec(part);
      if (!m) { bad = part; break }
      ps.push([m[1], +m[2]]);
    }
    if (bad) { errs.push(`${where}：參數「${bad}」看不懂，要寫成 N=20 這樣（名稱用大寫英文字母開頭、最多 4 個英數字）`); return }
    out.push([lid, nm, cat, LIB_AT[at], formula, ps, note]);
  });
  return { lib: out, err: errs.join('；') };
}
/* 組一次：回傳 { ok, err 組不出來的原因, lib 指標庫有問題的地方 }。tplFile：用哪一份模板（平常是工作區的；工作區的壞了、又沒有上一個能用的，才用原版） */
function assemble(tplFile) {
  try {
    const tpl = fs.readFileSync(tplFile, 'utf8');
    if (tpl.split(MARK).length !== 2) return { ok: false, err: `模板.html 裡要剛好有一行 ${MARK}（行情從那裡放進來）` };
    const own = path.join(WORK, 'Magician.html'), base = fs.existsSync(own) ? own : BASE;
    const html = fs.readFileSync(base, 'utf8');
    const meta = /<script type="application\/json" id="meta">([\s\S]*?)<\/script>/.exec(html);
    if (!meta) return { ok: false, err: '找不到行情（Magician.html 裡沒有資料）' };
    const bars = html.match(/<script type="application\/octet-stream" id="bars-[^"]+">[^<]*<\/script>/g) || [];
    const m = JSON.parse(meta[1]); let libErr = '';
    const libFile = path.join(WORK, LIB_NAME), stFile = path.join(WORK, STRAT_NAME);
    if (fs.existsSync(libFile)) {   /* 工作區有指標庫：用它蓋掉成品裡帶的那一份 */
      const r = parseLib(fs.readFileSync(libFile, 'utf8'));
      libErr = r.err;
      if (r.lib) m.lib = r.lib;
    }
    /* 策略用工作區的策略檔（原文交給畫面自己讀）：一打開就是使用者自己的策略，上次哪幾個有打勾才接得回來 */
    if (fs.existsSync(stFile) && fs.statSync(stFile).size <= 2000000) { m.stratText = fs.readFileSync(stFile, 'utf8'); delete m.strats; delete m.strat }
    if (booted) m.live = 1;   /* 這一次開著的期間重新載入的：新出現的策略是 agent 剛寫的，直接畫在圖上（一打開時沒看過的先不打勾） */
    const head = '<script type="application/json" id="meta">' + JSON.stringify(m).replace(/</g, '\\u003c') + '</script>';
    const tmp = PAGE + '.tmp';
    fs.writeFileSync(tmp, tpl.replace(MARK, () => [head, ...bars].join('\n')), 'utf8');
    fs.renameSync(tmp, PAGE);
    return { ok: true, err: '', lib: libErr };
  } catch (e) { return { ok: false, err: String(e && e.message || e) } }
}

/* ---------- 載入、重新載入、壞了退回 ---------- */
let booted = false, talkSnap = '[]', autoN = 0;        /* 對話的備份（重新載入後交回畫面）；使用者上一句之後，自動請 agent 修了幾次 */
let load = null, dirty = false, dirtyT = null, pendingNote = null;
const READY_MS = 15000;
const evt = ev => { if (win && !win.isDestroyed()) win.webContents.send('agent:event', ev) };
async function snapTalk() {
  try { const t = await win.webContents.executeJavaScript('JSON.stringify(TALK)'); if (typeof t === 'string' && t.length < 4e6) talkSnap = t } catch (e) { /* 畫面壞了：用上一次的備份 */ }
}
/* 開始載入（或重新載入）：記著這一次是哪一份、之後畫面有沒有回報「好了」。note：載入好以後要交給畫面的話（哪個檔有問題） */
function startLoad(note, restore) {
  clearTimeout(load && load.timer);
  const me = load = { errs: [], ready: false, note, restore, timer: setTimeout(() => { if (load === me && !me.ready) broken(me) }, READY_MS) };
  if (win.webContents.getURL()) win.webContents.reload(); else win.loadURL(HOME);
}
/* 這一次載不起來：退回上一個能用的那一份（沒有就用原版的模板重組），再載入，並把錯誤交給畫面 */
function broken(me) {
  const why = (me.errs.slice(0, 3).join('；') || '畫面沒有載入完成').slice(0, 500);
  let ok = false;
  try { if (fs.existsSync(GOOD)) { fs.copyFileSync(GOOD, PAGE); ok = true } } catch (e) { ok = false }
  if (!ok) ok = assemble(path.join(SRC, TPL_NAME)).ok;
  if (!ok || me.fallback) { dialog.showErrorBox('Magician', '畫面載入失敗：\n' + why + '\n\n工作區的「模板.html」可能改壞了；把工作區「原版」資料夾裡的模板.html 複製回來就能還原。\n' + WORK); return }
  startLoad({ type: 'filebad', what: 'page', text: why }, true);
  load.fallback = true;
}
/* 工作區的模板或指標庫變了：重新組、重新載入（agent 還在做事就等它這一輪結束） */
async function rebuild() {
  dirty = false;
  if (!win || win.isDestroyed()) return;
  const r = assemble(path.join(WORK, TPL_NAME));
  await snapTalk();
  if (!r.ok) { evt({ type: 'filebad', what: 'page', text: r.err, n: autoN }); return }
  startLoad(r.lib ? { type: 'filebad', what: 'lib', text: r.lib } : null, true);
}
function touched() {
  dirty = true; clearTimeout(dirtyT);
  dirtyT = setTimeout(() => { if (dirty && !(AG && AG.isBusy())) rebuild() }, 500);
}

/* 外殼加在畫面上的樣式：上排當成視窗的標題列（空白的地方可以拖視窗），右上角留位置給最小化、放大、關閉三顆鈕。
   上排最右邊那一段本來就是空的（對話欄正上方），三顆鈕剛好放在那裡；右邊的空白跟著少一段，「績效報告」才會還在價格座標正上方 */
const shellCss = w => `
#bar{-webkit-app-region:drag;padding-right:${w + 8}px}
#bar>*{-webkit-app-region:no-drag}
#bar>#barsp,#bar>.vr{-webkit-app-region:drag}
#barsp{max-width:calc(var(--tw,clamp(250px,24vw,340px)) - ${w + 11}px)}
`;
const CTRL_W = 138;   /* Windows 右上角三顆鈕的寬度 */

function createWindow() {
  win = new BrowserWindow({
    width: 1600, height: 940, minWidth: 1100, minHeight: 600,
    backgroundColor: BG, icon: ICON, title: 'Magician', show: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: BG, symbolColor: FG, height: 40 },
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, spellcheck: false, webviewTag: false, preload: path.join(__dirname, 'preload.js') }
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.on('did-finish-load', async () => {
    try {
      await win.webContents.insertCSS(shellCss(CTRL_W));
      const h = await win.webContents.executeJavaScript("(document.getElementById('bar')||{}).offsetHeight||40");
      win.setTitleBarOverlay({ color: BG, symbolColor: FG, height: Math.max(28, Math.min(60, Math.round(h))) });
    } catch (e) { /* 樣式套不上只是少了黑色標題列，不影響使用 */ }
  });
  /* 畫面裡沒接住的錯誤：記下來。載不起來時拿它當原因；載起來了但有錯，也交給畫面 */
  win.webContents.on('console-message', (e, level, message, line) => {
    const lv = typeof level === 'number' ? level : (e && e.level === 'error' ? 3 : 0), msg = typeof message === 'string' ? message : String(e && e.message || '');
    const ln = typeof line === 'number' ? line : (e && e.lineNumber);
    if (lv >= 3 && load && load.errs.length < 8 && msg) load.errs.push(msg.slice(0, 300) + (ln ? `（第 ${ln} 行）` : ''));
  });
  win.on('closed', () => { win = null });
  startLoad(pendingNote, false);
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { if (AG) AG.dispose(); for (const f of [TPL_NAME, LIB_NAME, 'Magician.html']) if (WORK) fs.unwatchFile(path.join(WORK, f)) });   /* 關掉時把 agent 的程式一起結束，不留在背景 */

/* 畫面回報「好了」：這一份能用，留一份當「上一個能用的」；重新載入的把對話交回去；有要講的（哪個檔有問題）也交過去 */
ipcMain.on('page:ready', e => {
  if (!win || win.isDestroyed() || e.sender !== win.webContents || !load || load.ready) return;
  const me = load; me.ready = true; clearTimeout(me.timer); booted = true;
  try { fs.copyFileSync(PAGE, GOOD) } catch (err) { /* 留不下來只是下次沒得退 */ }
  if (me.restore) { let talk = []; try { talk = JSON.parse(talkSnap) } catch (err) { talk = [] } evt({ type: 'talk', talk, n: autoN }) }
  if (me.note) evt({ ...me.note, n: autoN });
  /* 載起來了，但開頭這一小段時間裡有錯誤：也告訴畫面（只在重新載入時，也就是剛改過檔的時候） */
  setTimeout(() => { if (load === me && me.restore && !me.note && me.errs.length) evt({ type: 'filebad', what: 'warn', text: me.errs.slice(0, 3).join('；').slice(0, 500), n: autoN }) }, 1500);
});

/* 每一個視窗（主畫面、另外開的績效報告）都套同一組限制 */
app.on('web-contents-created', (_e, wc) => {
  wc.on('will-navigate', (e, url) => { if (!sameFile(url)) e.preventDefault() });
  wc.on('will-attach-webview', e => e.preventDefault());
  /* 只准開空白的新視窗：績效報告就是先開一個空白視窗，再由主畫面把內容放進去 */
  wc.setWindowOpenHandler(({ url }) => (url === '' || url === 'about:blank')
    ? { action: 'allow', overrideBrowserWindowOptions: { backgroundColor: BG, icon: ICON, autoHideMenuBar: true, useContentSize: true,
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, webviewTag: false } } }
    : { action: 'deny' });
  /* 沒有選單，所以自己接幾個鍵：F5／Ctrl+R 重新組一次再載入、F12 開發者工具 */
  wc.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown') return;
    const key = String(k.key).toLowerCase();
    if (key === 'f5' || (k.control && !k.alt && key === 'r')) { e.preventDefault(); if (win && wc === win.webContents && !(AG && AG.isBusy())) rebuild() }
    else if (key === 'f12') { e.preventDefault(); wc.toggleDevTools() }
  });
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  const ses = session.defaultSession;
  /* 視窗裡發出去的每一個要求都看一遍：不是那一個組好的檔（或瀏覽器自己內部的）就取消 */
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !okUrl(d.url) }));
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));   /* 麥克風、攝影機、通知、位置…一律不給 */
  ses.setPermissionCheckHandler(() => false);
  if (!fs.existsSync(BASE)) {
    dialog.showErrorBox('Magician', '找不到 Magician.html：\n' + BASE + (app.isPackaged ? '' : '\n\n請先在 core 資料夾執行「產檔.py」。'));
    app.quit(); return;
  }
  const userData = app.getPath('userData'), pageDir = path.join(userData, 'page');
  fs.mkdirSync(pageDir, { recursive: true });
  PAGE = path.join(pageDir, 'Magician.html'); GOOD = path.join(pageDir, '上一個能用的.html'); HOME = pathToFileURL(PAGE).href;
  /* agent：建工作區、把原版的檔帶過去。它每一輪結束時，有改到模板或指標庫就重新載入；使用者自己送的話把「自動修了幾次」歸零 */
  AG = agent.create({ getWindow: () => win, userData, srcDir: SRC, onDone: () => { if (dirty) { clearTimeout(dirtyT); setTimeout(rebuild, 300) } else snapTalk() }, onSend: auto => { autoN = auto ? autoN + 1 : 0 } });
  WORK = AG.workDir;
  let r = assemble(path.join(WORK, TPL_NAME));
  if (!r.ok) {   /* 工作區的模板組不起來：先用原版的開，並告訴畫面 */
    const why = r.err; r = assemble(path.join(SRC, TPL_NAME));
    if (!r.ok) { dialog.showErrorBox('Magician', '畫面組不起來：\n' + r.err); app.quit(); return }
    pendingNote = { type: 'filebad', what: 'page', text: why };
  } else if (r.lib) pendingNote = { type: 'filebad', what: 'lib', text: r.lib };
  for (const f of [TPL_NAME, LIB_NAME, 'Magician.html']) fs.watchFile(path.join(WORK, f), { interval: 700 }, (cur, prev) => { if (cur.mtimeMs !== prev.mtimeMs || cur.size !== prev.size) touched() });   /* 只是被讀取（存取時間變了）不算改 */
  createWindow();
  /* 測試用：設了 MAGICIAN_SHOT 就在畫面好了以後存一張截圖（只在開發時有用，裝好的軟體不理這兩個測試開關） */
  if (!app.isPackaged && process.env.MAGICIAN_SHOT) setTimeout(async () => {
    const out = process.env.MAGICIAN_SHOT, res = {};
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    try {
      const wc = win.webContents;
      fs.writeFileSync(out, (await wc.capturePage()).toPNG());
      res.bar = await wc.executeJavaScript("(()=>{const R=e=>e.getBoundingClientRect(),b=document.getElementById('bar'),r=document.getElementById('repbtn'),c=document.getElementById('chart');return{barH:b.offsetHeight,rep:[R(r).left,R(r).right],chartRight:R(c).right,w:innerWidth,ls:Object.keys(localStorage)}})()");
      /* 一打開的樣子（圖上幾個指標、幾個策略有打勾）先記下來，再把策略全部打勾，後面才有報告可以看 */
      res.first = await wc.executeJavaScript("(()=>{const r={inds:ST.inds.length,on:onStrats().length,strats:STRATS.length};ST.sh=[];stratSync();return r})()");
      await sleep(1500);
      /* 績效報告：另外開的空白視窗，主畫面把內容放進去 */
      await wc.executeJavaScript("document.getElementById('repbtn').click()", true);
      await sleep(2500);
      const all = BrowserWindow.getAllWindows();
      res.windows = all.length;
      const rep = all.find(w => w !== win);
      if (rep) {
        res.repTitle = rep.getTitle(); res.repUrl = rep.webContents.getURL(); res.repSize = rep.getContentSize();
        res.repTabs = await rep.webContents.executeJavaScript("[...document.querySelectorAll('nav label')].map(x=>x.textContent).join()");
        try { fs.writeFileSync(out.replace(/\.png$/, '_報告.png'), (await rep.webContents.capturePage()).toPNG()) } catch (e) { res.repShot = String(e && e.message || e) }
        /* 在報告視窗點一筆的編號：主畫面要跳到那一筆 */
        await rep.webContents.executeJavaScript("document.querySelector('.p6 tbody tr td').click()", true);
        await sleep(300);
        res.sel = await wc.executeJavaScript("typeof BT==='object'&&BT?[BT.sel,BT.T.length]:null");
      }
      /* 連外的要求有沒有被擋：故意要一個外面的網址，應該失敗 */
      res.fetchBlocked = await wc.executeJavaScript("fetch('https://example.com/').then(()=>'通了（不應該）',e=>'擋掉了')");
      res.navBlocked = await wc.executeJavaScript("(()=>{try{const w=window.open('https://example.com/');return w?'開了（不應該）':'擋掉了'}catch(e){return '擋掉了'}})()", true);
      await sleep(500); res.windowsAfter = BrowserWindow.getAllWindows().length;
    } catch (e) { res.err = String(e && e.stack || e) }
    fs.writeFileSync(out.replace(/\.png$/, '.json'), JSON.stringify(res, null, 1));
  }, 6000);
  /* 測試用：設了 MAGICIAN_BREAK 就自己把工作區的檔改壞再改回來，看畫面有沒有退回、對話有沒有接回來、有沒有通知 agent（配 MAGICIAN_NOAGENT：不真的啟動 agent，只記下要送的話） */
  if (!app.isPackaged && process.env.MAGICIAN_BREAK) setTimeout(async () => {
    const res = { steps: [] }, sleep = ms => new Promise(r => setTimeout(r, ms)), tplF = path.join(WORK, TPL_NAME), libF = path.join(WORK, LIB_NAME);
    const tpl0 = fs.readFileSync(tplF, 'utf8'), lib0 = fs.readFileSync(libF, 'utf8');
    const settle = async () => { let q = 0; for (let k = 0; k < 600 && q < 30; k++) { await sleep(100); q = !dirty && load && load.ready && !AG.isBusy() ? q + 1 : 0 } await sleep(1200) };
    const look = async name => { await settle(); let v = null; try { v = await win.webContents.executeJavaScript("({talk:TALK.map(m=>[m.w,m.t.slice(0,160)]),title:document.title,lib:LIB.map(L=>L.nm),mark:!!document.getElementById('__mark')})", true) } catch (e) { v = { err: String(e) } } res.steps.push({ name, ...v, sent: AG.dryLog().map(x => [x.auto, x.text.slice(0, 200)]), fallback: !!(load && load.fallback) }) };
    try {
      await win.webContents.executeJavaScript("TALK.push({w:'me',t:'測試用的一句話',ts:''});renderTalk()", true);
      await look('一開始');
      fs.writeFileSync(tplF, tpl0 + '\n<i id="__mark"></i>', 'utf8'); await look('模板加了一個記號');
      fs.writeFileSync(tplF, tpl0.replace('/*PURE-BEGIN*/', '/*PURE-BEGIN*/ )))('), 'utf8'); await look('模板改壞（語法錯）');
      fs.writeFileSync(tplF, tpl0, 'utf8'); await look('模板改回來');
      fs.writeFileSync(tplF, tpl0 + '\n<script>沒有這個函式()</script>', 'utf8'); await look('模板載得起來但有錯');
      fs.writeFileSync(tplF, tpl0, 'utf8'); await look('模板再改回來');
      fs.writeFileSync(libF, lib0 + '\nX1\t測試新高\t測試\tK線上\tHHV(H,N)\tN=20\t\n壞的\t\t\t哪裡\t\t\t\n', 'utf8'); await look('指標庫加一個對的、一個壞的');
      fs.writeFileSync(libF, lib0, 'utf8'); await look('指標庫改回來');
    } catch (e) { res.err = String(e && e.stack || e) }
    try { fs.writeFileSync(tplF, tpl0, 'utf8'); fs.writeFileSync(libF, lib0, 'utf8') } catch (e) { /* 測試夾 */ }
    fs.writeFileSync(process.env.MAGICIAN_BREAK, JSON.stringify(res, null, 1));
  }, 7000);
  /* 測試用：設了 MAGICIAN_SAY 就在畫面好了以後替使用者送出這一句（MAGICIAN_SAY2 是接著的第二句），等 agent 回完（連它被自動通知去修檔的那幾輪、畫面重新載入都等完），
     把對話、每一句花多久、圖上的策略存成 MAGICIAN_SAY_OUT 那個檔 */
  if (!app.isPackaged && process.env.MAGICIAN_SAY && process.env.MAGICIAN_SAY_OUT) setTimeout(async () => {
    const res = { secs: [] }, wc = win.webContents, sleep = ms => new Promise(r => setTimeout(r, ms));
    const js = async code => { for (let k = 0; k < 60; k++) { try { return await wc.executeJavaScript(code, true) } catch (e) { await sleep(500) } } throw new Error('畫面一直沒有回應') };
    try {
      res.before = await js("({shell:!!SHELL,strats:STRATS.map(s=>s.nm)})");
      for (const say of [process.env.MAGICIAN_SAY, process.env.MAGICIAN_SAY2].filter(Boolean)) {
        const t0 = Date.now();
        await js(`(()=>{document.getElementById('msgin').value=${JSON.stringify(say)};document.getElementById('withctx').checked=false;const mm=${JSON.stringify(process.env.MAGICIAN_SAY_MODEL || '')};if(mm&&AGBY.has(mm)){AG.m=mm;AG.e=0;AG.f=${process.env.MAGICIAN_SAY_FAST ? 'true' : 'false'};renderAg()}document.getElementById('send').click();return BUSY})()`);
        let first = 0, think = false, quiet = 0;
        for (let k = 0; k < 4800 && quiet < 40; k++) {   /* 連續 4 秒都沒事（不忙、沒有在重新載入、沒有等著重組）才算這一句做完 */
          await sleep(100);
          let st = null; try { st = await wc.executeJavaScript("[BUSY,!!AIMSG,!!document.querySelector('#thread .think')]") } catch (e) { st = null }
          if (st && st[2]) think = true; if (st && !first && st[1]) first = Date.now() - t0;
          quiet = st && !st[0] && !dirty && load && load.ready && !AG.isBusy() ? quiet + 1 : 0;
        }
        res.secs.push({ firstText: first / 1000, done: (Date.now() - t0) / 1000 - 4, sawThinking: think });
      }
      res.after = await js("({busy:BUSY,talk:TALK.map(m=>[m.w,m.t.slice(0,300),m.tip||'']),strats:STRATS.map(s=>[s.nm,s.G.L,s.G.XL,s.G.S,s.G.XS]),onChart:onStrats().map(s=>s.nm),barmsg:document.getElementById('barmsg').textContent,lib:LIB.map(L=>L.nm)})");
      if (process.env.MAGICIAN_SAY_EVAL) res.eval = await js(process.env.MAGICIAN_SAY_EVAL);
      fs.writeFileSync(process.env.MAGICIAN_SAY_OUT.replace(/\.json$/, '.png'), (await wc.capturePage()).toPNG());
    } catch (e) { res.err = String(e && e.stack || e) }
    fs.writeFileSync(process.env.MAGICIAN_SAY_OUT, JSON.stringify(res, null, 1));
  }, 7000);
});

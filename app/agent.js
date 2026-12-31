'use strict';
/* 把對話框接到使用者自己裝好、自己登入的 agent 指令工具（Claude Code 與 Codex；畫面上選哪一家的模型就啟動哪一家）。
   Magician 自己不提供模型、也不連網：這裡只是啟動那個工具（一個另外的程式），用管道把你打的話交給它、把它的回答拿回來。
   連到模型公司的是那個工具自己，跟你平常在終端機用它是同一回事。
   - 工作區：使用者資料夾底下的 workspace。裡面是 Magician 可以改的全部東西：策略.tsv、指標庫.tsv、模板.html（整個畫面與計算）、產檔.py，
     第一次啟動時從原版複製過去（原版另外留一份在 workspace\原版）。agent 在這裡工作，使用者要什麼就改這裡的檔：
     策略檔一變，外殼把內容交給畫面、圖上照它重標；模板或指標庫變了，外殼重新組出畫面再載入（main.js）。
   - 權限：照那個工具平常的規矩，另外讓它可以直接改工作區裡的檔（Claude：acceptEdits；Codex：workspace-write）；要先問人才能做的事，在這裡問不到，就是不做。
   - 兩家各記各的對話：中途換另一家，另一家不知道前面跟這一家談了什麼（策略檔是共用的，它讀得到）。
   - 兩家的程式都是開著不關（第一句才啟動，之後每一句直接送），關掉 Magician 時一起結束。 */
const { ipcMain, app } = require('electron');
const { spawn, spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MODELS = { 'opus-5.6': 'claude-opus-5-6', 'fable-5.2': 'claude-fable-5-2', 'sonnet-5.6': 'claude-sonnet-5-6', 'haiku-5.5': 'claude-haiku-5-5', 'opus-5.5': 'claude-opus-5-5', 'sonnet-5.5': 'claude-sonnet-5-5' };
const CODEX = ['gpt-6.3-astra', 'gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6.1-sol', 'gpt-6-luna'];   /* Codex 的模型：代號原樣交給它 */
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const STRAT_NAME = '策略.tsv', MAXTEXT = 20000, MAXFILE = 2000000;
const SEEDS = ['策略.tsv', '指標庫.tsv', '模板.html', '產檔.py'];   /* 工作區裡 agent 可以改的檔（從原版複製過去） */
const KNOWN = ['策略.tsv', '指標庫.tsv', '模板.html', '產檔.py'];

const GUIDE = fs.readFileSync(path.join(__dirname, '工作區說明.md'), 'utf8');   /* 給 agent 的說明：每次啟動寫進工作區的 CLAUDE.md、AGENTS.md */

/* 在 PATH 裡找使用者裝的指令。Windows 上用 npm 裝的工具是 .cmd，不能直接啟動，要經過 cmd.exe；
   那時候參數只准是這個檔自己組的固定字（模型代號、等級、對話編號），使用者打的話一律從標準輸入給，不會進到指令列 */
function findTool(name) {
  if (process.platform !== 'win32') return { file: name };
  for (const d of String(process.env.PATH || process.env.Path || '').split(';').filter(Boolean))
    for (const ext of ['.exe', '.cmd']) {
      const f = path.join(d, name + ext);
      try { if (fs.statSync(f).isFile()) return { file: f, cmd: ext === '.cmd' } } catch (e) { /* 這個資料夾沒有 */ }
    }
  return null;
}
function launch(name, args, cwd) {
  const t = findTool(name), opt = { cwd, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] };
  if (!t) { const e = new Error('ENOENT'); e.code = 'ENOENT'; throw e }
  if (!t.cmd) return spawn(t.file, args, opt);
  if (!args.every(a => /^[\w.=:\-]+$/.test(a)) || /["&|<>^%!]/.test(t.file)) throw new Error('指令的路徑或參數裡有不能用的字元');
  return spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', '""' + t.file + '" ' + args.join(' ') + '"'], { ...opt, windowsVerbatimArguments: true });
}
const MISSING = { claude: '找不到 claude 這個指令。請先安裝 Claude Code 並登入，再重開 Magician。', codex: '找不到 codex 這個指令。請先安裝 Codex 並登入，再重開 Magician。' };

function create({ getWindow, userData, srcDir, onDone, onSend }) {
  const WORK = path.join(userData, 'workspace'), STRAT = path.join(WORK, STRAT_NAME);
  let child = null, busy = false, busyWith = '', sid = '', cur = '', stopT = null;
  let csid = '';   /* Codex 的對話編號 */
  let stratEdited = false;   /* 使用者上一句之後，agent 有沒有改過策略檔（有的話，策略檔有錯就由畫面自動請它修；畫面重新載入也還記得） */
  const DRY = !app.isPackaged && !!process.env.MAGICIAN_NOAGENT, dry = [];   /* 測試用（只在開發時）：不啟動 agent，只記下要送給它的話 */

  const send = ev => { const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send('agent:event', ev) };
  function prepare() {
    fs.mkdirSync(WORK, { recursive: true });
    for (const f of ['CLAUDE.md', 'AGENTS.md']) fs.writeFileSync(path.join(WORK, f), GUIDE, 'utf8');   /* 每次啟動都寫成這一版的說明（Claude 讀 CLAUDE.md，Codex 讀 AGENTS.md） */
    /* 把原版的檔帶進工作區。規則：工作區沒有 → 複製；工作區那一份沒被改過（跟當初複製的一樣）而原版換新了 → 跟著換新；改過的 → 不動（那是使用者自己的版本）。
       原版另外放一份在「原版」資料夾，每次啟動都換成最新的，給 agent 還原用 */
    const sha = f => crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex');
    const noteFile = path.join(WORK, '.原版記錄.json'), orig = path.join(WORK, '原版');
    let note = {}; try { note = JSON.parse(fs.readFileSync(noteFile, 'utf8')) || {} } catch (e) { note = {} }
    fs.mkdirSync(orig, { recursive: true });
    for (const name of SEEDS) {
      const src = srcDir ? path.join(srcDir, name) : '', dst = path.join(WORK, name);
      try {
        if (!src || !fs.existsSync(src)) continue;
        const h = sha(src);
        fs.copyFileSync(src, path.join(orig, name));
        if (!fs.existsSync(dst)) { fs.copyFileSync(src, dst); note[name] = h }
        else if (note[name] && note[name] !== h && sha(dst) === note[name]) { fs.copyFileSync(src, dst); note[name] = h }
        else if (!note[name] && sha(dst) === h) note[name] = h;
      } catch (e) { /* 這個檔帶不過去：其他的照做 */ }
    }
    try { fs.writeFileSync(noteFile, JSON.stringify(note), 'utf8') } catch (e) { /* 記不下來只是下次不會自動換新 */ }
  }
  function pushStrats() {
    try {
      if (!fs.existsSync(STRAT)) return;
      if (fs.statSync(STRAT).size > MAXFILE) return;
      send({ type: 'strats', text: fs.readFileSync(STRAT, 'utf8'), edited: stratEdited });
    } catch (e) { /* 檔案正在被寫：下一次變動再讀 */ }
  }
  const base = p => String(p || '').split(/[\\/]/).pop();
  /* agent 動了什麼：畫面上不寫原始指令（一般人看不懂），只講白話（看了策略檔、改了策略檔…）；原始的那一行放在滑鼠提示。
     這裡只分類：act＝read 看了、edit 改了、run 執行了別的指令、web 上網、other 用了別的工具；what＝哪個檔或哪個工具；raw＝原本那一行 */
  const bare = c => String(c || '').replace(/^\s*(?:"[^"]*"|\S+)\s+(?:-NoProfile\s+|-NoLogo\s+|-NonInteractive\s+)*(?:-Command|-c|\/c|-lc)\s+/i, '').replace(/^"|"$/g, '');
  const WRITES = /(Set-Content|Add-Content|Out-File|WriteAllText|WriteAllLines|WriteAllBytes|AppendAllText|apply_patch|\btee\b|\bsed\s+-i|Move-Item|Copy-Item|Remove-Item|Rename-Item|New-Item|(^|[\s;|)])>>?\s*['"]?[^\s&|>])/i;
  const GUIDES = ['CLAUDE.md', 'AGENTS.md'];
  function cmdTool(command) {
    const raw = bare(command), w = WRITES.test(raw);
    const f = KNOWN.find(k => raw.includes(k));
    if (f) return { act: w ? 'edit' : 'read', what: f, raw };
    if (!w && GUIDES.some(g => raw.includes(g))) return { act: 'read', what: GUIDES[0], raw };
    return { act: 'run', what: '', raw };
  }
  const tool = t => { if (t.act === 'edit' && t.what === STRAT_NAME) stratEdited = true; toolSend(t) };
  const toolSend = t => send({ type: 'tool', act: t.act, what: GUIDES.includes(t.what) ? GUIDES[0] : String(t.what || '').slice(0, 60), raw: String(t.raw || '').slice(0, 300) });
  function claudeTool(name, input) {
    const i = input && typeof input === 'object' ? input : {}, f = base(i.file_path || i.notebook_path);
    if (name === 'Write' || name === 'Edit' || name === 'MultiEdit' || name === 'NotebookEdit') return { act: 'edit', what: f, raw: `${name} ${f}` };
    if (name === 'Read') return { act: 'read', what: f, raw: `Read ${f}` };
    if (name === 'Bash' || name === 'PowerShell') return cmdTool(i.command);
    if (name === 'WebSearch' || name === 'WebFetch') return { act: 'web', what: '', raw: name };
    if (name === 'Glob' || name === 'Grep' || name === 'LS') return { act: 'run', what: '', raw: `${name} ${String(i.pattern || i.path || '').slice(0, 80)}` };
    return { act: 'other', what: name, raw: name };
  }
  function onLine(line) {
    let o; try { o = JSON.parse(line) } catch (e) { return }
    if (!o || typeof o !== 'object') return;
    if (o.session_id && typeof o.session_id === 'string') sid = o.session_id;
    if (o.type === 'assistant' && o.message && Array.isArray(o.message.content)) {
      for (const b of o.message.content) {
        if (b.type === 'text' && b.text) send({ type: 'text', text: String(b.text) });
        else if (b.type === 'tool_use') tool(claudeTool(String(b.name), b.input));
      }
    } else if (o.type === 'result') {
      done(o.is_error ? String(o.result || o.subtype || '出錯了') : '');
    }
  }
  function done(error) {
    if (!busy) return;
    busy = false; clearTimeout(stopT);
    send({ type: 'done', error: error || '' });
    pushStrats();
    if (onDone) try { onDone() } catch (e) { /* 外殼那邊出錯不影響這裡 */ }
  }
  /* 讀一個程式的輸出：一行一筆 JSON 交給 each；它結束時叫 onExit */
  function wire(c, each, onExit) {
    let buf = '';
    c.errTail = '';
    c.stdout.setEncoding('utf8'); c.stderr.setEncoding('utf8');
    c.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) each(line) } });
    c.stderr.on('data', d => { c.errTail = (c.errTail + d).slice(-600) });
    c.on('error', e => onExit(-1, e && e.code === 'ENOENT' ? MISSING[c.kind] : String(e && e.message || e)));
    c.on('close', code => onExit(code, ''));   /* close：輸出都讀完了才算結束 */
    c.stdin.on('error', () => { /* 對方已經關了：close 那邊會處理 */ });
  }
  const tail = c => c.errTail.trim().split(/\r?\n/).slice(-3).join(' ');
  /* Claude Code：開著不關，話一行一行寫進它的標準輸入 */
  function start(model, effort) {
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--model', MODELS[model], '--effort', EFFORTS[effort]];
    if (sid) args.push('--resume', sid);
    cur = model + '|' + effort;
    const c = launch('claude', args, WORK);
    child = c; c.kind = 'claude';
    wire(c, onLine, (code, err) => { if (child !== c) return; child = null; if (busy && busyWith === 'claude') done(err || tail(c) || `agent 的程式結束了（代碼 ${code}）`) });
  }
  /* Codex：也是開著不關（每一句都重新啟動太慢）。用它給別的程式接的那個模式（codex app-server，走標準輸入輸出，不開埠）：
     一行一筆 JSON，我們送要求（有 id）、它回結果，另外一直送通知過來（回答的字一小段一小段、動了什麼、這一輪結束）。
     流程：initialize → initialized → thread/start（或 thread/resume 接回上一段）→ 每一句 turn/start；喊停是 turn/interrupt。
     協定是照這台 codex-cli 0.178.0 自己產的型別寫的（codex app-server generate-ts）；它標著實驗性質，之後的版本可能會變 */
  let cx = null;
  function cxLine(c, line) {
    let o; try { o = JSON.parse(line) } catch (e) { return }
    if (!o || typeof o !== 'object' || cx !== c) return;
    if (o.id != null && !o.method) {   /* 我們送的要求的結果 */
      const w = c.wait.get(o.id); if (!w) return;
      c.wait.delete(o.id);
      if (o.error) w.rej(new Error(String(o.error && o.error.message || '要求失敗'))); else w.res(o.result || {});
      return;
    }
    if (o.id != null && o.method) {   /* 它反過來問我們的（要人按同意之類）：這裡問不到人，一律回不支援，它就不做那件事 */
      try { c.stdin.write(JSON.stringify({ id: o.id, error: { code: -32601, message: 'not supported' } }) + '\n') } catch (e) { /* 已經關了 */ }
      return;
    }
    const p = o.params && typeof o.params === 'object' ? o.params : {};
    if (p.threadId && c.threadId && p.threadId !== c.threadId) return;
    if (o.method === 'item/agentMessage/delta' && typeof p.delta === 'string') {
      if (c.lastItem && c.lastItem !== p.itemId) send({ type: 'text', text: '\n\n' });   /* 同一輪裡的下一段話：空一行 */
      c.lastItem = p.itemId; c.got.add(p.itemId);
      send({ type: 'text', text: p.delta });
    } else if (o.method === 'item/completed' && p.item && typeof p.item === 'object') {
      const it = p.item;
      if (it.type === 'agentMessage') { if (!c.got.has(it.id) && it.text) { send({ type: 'text', text: (c.lastItem ? '\n\n' : '') + String(it.text) }); c.lastItem = it.id } }
      else if (it.type === 'commandExecution') { c.lastItem = ''; tool(cmdTool(it.command)) }
      else if (it.type === 'fileChange' && Array.isArray(it.changes)) { c.lastItem = ''; for (const x of it.changes.slice(0, 6)) tool({ act: 'edit', what: base(x && x.path), raw: `改檔 ${base(x && x.path)}` }) }
      else if (it.type === 'webSearch') { c.lastItem = ''; tool({ act: 'web', what: '', raw: '上網查資料' }) }
      else if (it.type === 'mcpToolCall' || it.type === 'dynamicToolCall') { c.lastItem = ''; tool({ act: 'other', what: String(it.tool || it.server || '外加工具'), raw: String(it.tool || it.server || '') }) }
    } else if (o.method === 'error' && p.error && !p.willRetry) c.err = String(p.error.message || '出錯了');
    else if (o.method === 'turn/completed' && p.turn) {
      const st = p.turn.status;
      c.turnId = '';
      if (busy && busyWith === 'codex') done(st === 'failed' ? String(p.turn.error && p.turn.error.message || c.err || '這一輪失敗了') : st === 'interrupted' ? '已經停下來' : '');
    }
  }
  function cxReq(c, method, params) {
    return new Promise((res, rej) => {
      const id = ++c.nid; c.wait.set(id, { res, rej });
      try { c.stdin.write(JSON.stringify({ id, method, params }) + '\n') } catch (e) { c.wait.delete(id); rej(e) }
    });
  }
  async function codexTurn(text, model, effort, fast) {
    if (!cx) {
      const c = launch('codex', ['app-server'], WORK);
      cx = c; c.kind = 'codex'; c.nid = 0; c.wait = new Map(); c.threadId = ''; c.turnId = ''; c.lastItem = ''; c.got = new Set(); c.err = '';
      wire(c, line => cxLine(c, line), (code, err) => {
        for (const w of c.wait.values()) w.rej(new Error(err || tail(c) || '程式結束了')); c.wait.clear();
        if (cx !== c) return; cx = null;
        if (busy && busyWith === 'codex') done(err || tail(c) || `agent 的程式結束了（代碼 ${code}）`);
      });
      await cxReq(c, 'initialize', { clientInfo: { name: 'magician', title: 'Magician', version: '0.1.0' }, capabilities: null });
      c.stdin.write(JSON.stringify({ method: 'initialized' }) + '\n');
    }
    const c = cx, tier = fast ? 'fast' : 'default';
    if (!c.threadId) {
      const set = { model, cwd: WORK, approvalPolicy: 'never', sandbox: 'workspace-write' };
      let r = null;
      if (csid) { try { r = await cxReq(c, 'thread/resume', { threadId: csid, excludeTurns: true, ...set }) } catch (e) { r = null } }   /* 接回上一段；接不回來就開新的 */
      if (!r) r = await cxReq(c, 'thread/start', set);
      c.threadId = csid = String(r.thread && r.thread.id || '');
      if (!c.threadId) throw new Error('Codex 沒有給對話編號');
    }
    c.lastItem = ''; c.got.clear(); c.err = '';
    const r = await cxReq(c, 'turn/start', { threadId: c.threadId, input: [{ type: 'text', text, text_elements: [] }], model, effort: EFFORTS[effort], serviceTier: tier });
    c.turnId = String(r.turn && r.turn.id || '');
  }
  /* 結束 agent 的程式。Windows 上連它底下開的程式一起結束（經過 cmd.exe 啟動的，只結束最外面那一層會留下裡面的） */
  function killProc(c, sync) {
    if (!c || c.exitCode !== null) return;
    try {
      if (process.platform === 'win32' && c.pid) (sync ? spawnSync : spawn)('taskkill', ['/pid', String(c.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' });
      else c.kill();
    } catch (e) { /* 已經結束 */ }
  }
  function kill(sync) { const c = child; child = null; killProc(c, sync) }
  function killCodex(sync) { const c = cx; cx = null; killProc(c, sync) }

  const fromMain = e => { const w = getWindow(); return !!w && !w.isDestroyed() && e.sender === w.webContents };
  ipcMain.on('page:ready', e => { if (fromMain(e)) pushStrats() });
  ipcMain.on('agent:stop', e => {
    if (!fromMain(e) || !busy) return;
    if (busyWith === 'codex') {
      const c = cx;
      if (c && c.threadId && c.turnId) cxReq(c, 'turn/interrupt', { threadId: c.threadId, turnId: c.turnId }).catch(() => { /* 等下面的時間到 */ });
      clearTimeout(stopT); stopT = setTimeout(() => { if (busy) { killCodex(); done('已經停下來') } }, 3000);
      return;
    }
    if (child) { try { child.stdin.write(JSON.stringify({ type: 'control_request', request_id: 'stop-' + process.hrtime.bigint(), request: { subtype: 'interrupt' } }) + '\n') } catch (err) { /* 寫不進去就直接關 */ } }
    clearTimeout(stopT); stopT = setTimeout(() => { if (busy) { kill(); done('已經停下來') } }, 3000);
  });
  ipcMain.on('agent:send', (e, m) => {
    if (!fromMain(e)) return;
    if (busy) return;
    const text = m && typeof m.text === 'string' ? m.text.slice(0, MAXTEXT).trim() : '';
    const isCodex = !!m && CODEX.includes(m.model);
    const model = m && (isCodex || Object.prototype.hasOwnProperty.call(MODELS, m.model)) ? m.model : '';
    const effort = m && Number.isInteger(m.effort) && m.effort >= 0 && m.effort < EFFORTS.length ? m.effort : -1;
    if (!text || !model || effort < 0) { send({ type: 'done', error: '送出的內容不對（模型或 effort 不是清單裡的）' }); return }
    busy = true; busyWith = isCodex ? 'codex' : 'claude';
    if (m.auto !== true) stratEdited = false;
    if (onSend) try { onSend(m.auto === true) } catch (e) { /* 同上 */ }
    if (DRY) { dry.push({ text, auto: m.auto === true }); setTimeout(() => done(''), 200); return }   /* 測試用：不真的啟動 agent */
    const fail = err => done(err && err.code === 'ENOENT' ? MISSING[busyWith] : String(err && err.message || err));
    if (isCodex) { codexTurn(text, model, effort, m.fast === true).catch(fail); return }
    try {
      if (child && cur !== model + '|' + effort) kill();   /* 換了模型或 effort：重開那個工具，接著同一段對話 */
      if (!child) start(model, effort);
      child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: text + (m.ultra === true ? '\n\nultracode' : '') }] } }) + '\n');
    } catch (err) { fail(err) }
  });

  prepare();
  fs.watchFile(STRAT, { interval: 700 }, (cur, prev) => { if (cur.mtimeMs !== prev.mtimeMs || cur.size !== prev.size) pushStrats() });   /* agent（或使用者自己）改了策略檔：交給畫面 */
  return { workDir: WORK, stratFile: STRAT, dispose() { fs.unwatchFile(STRAT); kill(true); killCodex(true) }, isBusy: () => busy, dryLog: () => dry };
}
module.exports = { create };

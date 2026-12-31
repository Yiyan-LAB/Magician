'use strict';
/* 外殼給畫面的橋：畫面只拿得到這四個函式，拿不到 Node、拿不到別的。
   send：把一句話交給 agent；stop：叫它停；ready：畫面好了；onEvent：agent 的回答、策略檔的內容從這裡送回畫面 */
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('magicianShell', {
  send: m => ipcRenderer.send('agent:send', m),
  stop: () => ipcRenderer.send('agent:stop'),
  ready: () => ipcRenderer.send('page:ready'),
  onEvent: cb => { if (typeof cb === 'function') ipcRenderer.on('agent:event', (_e, ev) => { try { cb(ev) } catch (e) { /* 畫面那邊出錯不影響橋 */ } }) }
});

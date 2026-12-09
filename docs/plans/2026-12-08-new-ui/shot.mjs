import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [,, outDir, base, listJson] = process.argv;
const shots = JSON.parse(listJson);
mkdirSync(outDir, { recursive: true });
const debug = 9300 + Math.floor(Math.random() * 60);
const profile = mkdtempSync(join(tmpdir(), 'kk-shot-'));
const chrome = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=' + debug, '--user-data-dir=' + profile, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets = [];
for (let i = 0; i < 60; i++) { try { targets = await (await fetch('http://127.0.0.1:' + debug + '/json')).json(); if (targets.length) break; } catch {} await sleep(250); }
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}, ms = 15000) => new Promise((r) => { const i = ++id; pending.set(i, r); setTimeout(() => { if (pending.has(i)) { pending.delete(i); r({}); } }, ms); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
await send('Page.enable');
const report = [];
for (const s of shots) {
  console.error('shot', s.name);
  const mobile = s.w < 600;
  await send('Emulation.setDeviceMetricsOverride', { width: s.w, height: s.h ?? (mobile ? 844 : 900), deviceScaleFactor: mobile ? 2 : 1, mobile });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: s.scheme ?? 'light' }] });
  await send('Page.navigate', { url: base + s.path });
  for (let i = 0; i < 60; i++) { if (await ev("document.readyState === 'complete'")) break; await sleep(100); }
  await sleep(s.wait ?? 900);
  if (s.eval) { await ev(s.eval); await sleep(s.after ?? 400); }
  if (s.key) { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: s.key, code: s.key, windowsVirtualKeyCode: 9 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: s.key, code: s.key, windowsVirtualKeyCode: 9 }); await sleep(300); }
  if (s.focusBefore) { await ev(`document.querySelector(${JSON.stringify(s.focusBefore)}).focus()`); await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await sleep(300); }
  if (s.hover) { const p = await ev(s.hover); if (p) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y }); await sleep(400); } }
  const info = await ev(s.probe ?? 'document.title');
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!s.full }, 40000);
  if (!shot.result) { console.error('no capture', s.name); continue; }
  writeFileSync(join(outDir, s.name + '.png'), Buffer.from(shot.result.data, 'base64'));
  if (s.cropSel) {
    const box = await ev(`(() => { const r = document.querySelector(${JSON.stringify(s.cropSel)})?.getBoundingClientRect(); return r && { x: Math.max(0, r.x - 24), y: Math.max(0, r.y - 24), width: r.width + 48, height: r.height + 48 }; })()`);
    if (box) { const part = await send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 1 } }); writeFileSync(join(outDir, s.name + '-crop.png'), Buffer.from(part.result.data, 'base64')); }
  }
  for (const [suffix, clip] of Object.entries(s.crops ?? {})) {
    const part = await send('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 } });
    writeFileSync(join(outDir, s.name + '-' + suffix + '.png'), Buffer.from(part.result.data, 'base64'));
  }
  report.push({ name: s.name, info });
}
ws.close(); chrome.kill(); await sleep(300); rmSync(profile, { recursive: true, force: true });
console.log(JSON.stringify(report));

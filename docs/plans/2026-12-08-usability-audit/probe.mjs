import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const shots = join(here, 'shots');
mkdirSync(shots, { recursive: true });
const BASE = process.env.KK_BASE ?? 'http://localhost:4321';
const AXE = readFileSync(process.env.AXE ?? '/tmp/crumble/node_modules/axe-core/axe.min.js', 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function open({ width = 390, height = 844, scheme = 'light', reduced = false, port = 9351 } = {}) {
  const mobile = width < 600;
  const profile = mkdtempSync(join(tmpdir(), 'crumble-'));
  const chrome = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--disable-gpu', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  let targets = [];
  for (let i = 0; i < 60; i++) { try { targets = await (await fetch('http://127.0.0.1:' + port + '/json')).json(); if (targets.length) break; } catch {} await sleep(200); }
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map(); const logs = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.args.map((a) => a.value).join(' ')); else if (m.method === 'Runtime.exceptionThrown') logs.push('EXC ' + m.params.exceptionDetails.exception?.description); };
  const send = (method, params = {}, ms = 20000) => new Promise((r, rej) => { const i = ++id; pending.set(i, r); setTimeout(() => { if (pending.has(i)) { pending.delete(i); rej(new Error('timeout ' + method)); } }, ms); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, 15000); if (r.error) throw new Error(r.error.message); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text); return r.result.result.value; };
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable'); await send('CSS.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile });
  if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }, { name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__vib=[];try{Object.defineProperty(Navigator.prototype,'vibrate',{configurable:true,value:function(p){window.__vib.push({p:JSON.stringify(p),t:performance.now()});return true;}})}catch(e){}" });
  const tag = width + '-' + scheme + (reduced ? '-reduced' : '');
  const api = {
    send, ev, sleep, logs, tag, mobile,
    async goto(path) { await send('Page.navigate', { url: BASE + path }); await sleep(200); for (let i = 0; i < 60 && (await ev('document.readyState')) !== 'complete'; i++) await sleep(100); await sleep(600); await ev('document.querySelector("astro-dev-toolbar")?.remove(); 0'); },
    async shot(name, clip) { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); const f = join(shots, name + '-' + tag + '.png'); writeFileSync(f, Buffer.from(r.result.data, 'base64')); return f; },
    async axe(context = 'document') { await ev(AXE + ';0'); return ev('axe.run(' + context + ', { runOnly: { type: "tag", values: ["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa","best-practice"] } }).then(r => r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, n: v.nodes.length, nodes: v.nodes.slice(0,6).map(n => ({ t: n.target.join(" "), s: (n.failureSummary||"").split("\\n").slice(1,2).join(" ").slice(0,160) })) })))'); },
    async states(selector, pseudos = ['hover', 'active', 'focus-visible']) {
      const n = await ev('(() => { document.querySelectorAll("[data-crumble-i]").forEach(e => e.removeAttribute("data-crumble-i")); const els = [...document.querySelectorAll(' + JSON.stringify(selector) + ')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; }); els.forEach((e, i) => e.setAttribute("data-crumble-i", i)); return els.length; })()');
      const doc = await send('DOM.getDocument', { depth: -1 });
      const out = [];
      const props = ['background-color','color','border-color','box-shadow','outline-style','outline-width','outline-color','transform','translate','scale','opacity','filter','text-decoration-line','border-width'];
      const read = (i) => ev('(() => { const e = document.querySelector("[data-crumble-i=\\"' + i + '\\"]"); const s = getComputedStyle(e); const r = e.getBoundingClientRect(); const name = (e.getAttribute("aria-label") || e.textContent || e.value || e.getAttribute("title") || "").replace(/\\s+/g, " ").trim().slice(0, 40); return { tag: e.tagName.toLowerCase(), cls: (e.className && e.className.baseVal === undefined ? e.className : "").toString().slice(0, 60), id: e.id, role: e.dataset.role || "", name, w: Math.round(r.width), h: Math.round(r.height), s: Object.fromEntries(' + JSON.stringify(props) + '.map(p => [p, s.getPropertyValue(p)])) }; })()');
      for (let i = 0; i < n; i++) {
        const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '[data-crumble-i="' + i + '"]' });
        const nodeId = q.result?.nodeId; if (!nodeId) continue;
        const base = await read(i);
        const row = { ...base, s: undefined, diff: {} };
        for (const p of pseudos) {
          await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: p === 'focus-visible' ? ['focus', 'focus-visible'] : [p] });
          const after = await read(i);
          await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
          row.diff[p] = Object.keys(base.s).filter((k) => base.s[k] !== after.s[k]).map((k) => k + ':' + after.s[k].slice(0, 40));
        }
        out.push(row);
      }
      return out;
    },
    async tap(selector) {
      const r = await ev('(() => { const e = document.querySelector(' + JSON.stringify(selector) + '); if (!e) return null; e.scrollIntoView({ block: "center" }); const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()');
      if (!r) throw new Error('no element ' + selector);
      await sleep(150);
      const r2 = await ev('(() => { const b = document.querySelector(' + JSON.stringify(selector) + ').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()');
      if (mobile) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r2.x, y: r2.y }] }); await sleep(60); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
      else { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: r2.x, y: r2.y, button: 'left', clickCount: 1 }); }
      await sleep(250);
    },
    async key(key, code = key, keyCode = 0, shift = false) { const mod = shift ? 8 : 0; const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : undefined; await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: keyCode, modifiers: mod, ...(text ? { text, unmodifiedText: text } : {}) }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode, modifiers: mod }); await sleep(80); },
    async tabOrder(max = 40) { const seq = []; await ev('document.activeElement && document.activeElement.blur(); 0'); for (let i = 0; i < max; i++) { await this.key('Tab', 'Tab', 9); seq.push(await ev('(() => { const e = document.activeElement; if (!e || e === document.body) return "body"; const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return { d: (e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + (e.dataset.role ? "@" + e.dataset.role : "") + " " + (e.getAttribute("aria-label") || e.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 30)), ring: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0 || s.boxShadow !== "none", onscreen: r.bottom > 0 && r.top < innerHeight && r.width > 0 }; })()')); } return seq; },
    async motion() { return ev('(() => { const out = []; for (const e of document.querySelectorAll("*")) { const s = getComputedStyle(e); const td = s.transitionDuration.split(",").map(parseFloat); const ad = s.animationDuration.split(",").map(parseFloat); if (td.some(x => x > 0.01) || (s.animationName !== "none" && ad.some(x => x > 0.01))) out.push((e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + "." + String(e.className).split(" ").slice(0, 2).join(".")).slice(0, 50) + " t=" + s.transitionDuration + "/" + s.transitionProperty.slice(0, 40) + " a=" + s.animationName + "/" + s.animationDuration); } return out; })()'); },
    async vib() { return ev('window.__vib.splice(0)'); },
    async close() { try { ws.close(); } catch {} chrome.kill(); await sleep(300); rmSync(profile, { recursive: true, force: true }); },
  };
  return api;
}

if (process.argv[2]) {
  const job = await import(join(process.cwd(), process.argv[2]));
  const res = await job.default(open);
  writeFileSync(process.argv[3] ?? '/tmp/crumble/out.json', JSON.stringify(res, null, 1));
  console.log('ok');
  process.exit(0);
}

// Test harness: loads index.html in jsdom with a fake Apps Script server.
const fs = require('fs');
const { JSDOM, VirtualConsole } = require('jsdom');
const HTML = fs.readFileSync(process.env.KP_HTML || require('path').join(__dirname, '..', 'index.html'), 'utf8');

function makeServer(opts = {}) {
  const S = { body: opts.body || '{}', files: opts.files || [], inbox: opts.inbox !== false, cleanupFails: !!opts.cleanupFails, log: [] };
  S.fetch = async (url, o = {}) => {
    const u = new URL(url);
    let out;
    if ((o.method || 'GET') === 'POST') {
      S.log.push('POST');
      try { JSON.parse(o.body); } catch (e) { out = JSON.stringify({ error: 'invalid json' }); return resp(out); }
      S.body = o.body;
      if (S.inbox && !S.cleanupFails) {
        const env = JSON.parse(o.body); const done = (env.data && env.data.inboxDone) || [];
        const ids = new Set(done.map(x => x && x.id));
        S.files.forEach(f => { if (ids.has(f.id)) f.trashed = true; });
      }
      out = JSON.stringify({ ok: true });
    } else if (u.searchParams.get('inbox') && S.inbox) {
      S.log.push('GET-inbox');
      out = JSON.stringify({ kind: 'claude-inbox', v: 1, items: S.files.filter(f => !f.trashed).map(({ id, name, created, text }) => ({ id, name, created, text })) });
    } else {
      S.log.push(u.searchParams.get('inbox') ? 'GET-inbox(old)' : 'GET');
      out = S.body || '{}';
    }
    return resp(out);
  };
  return S;
}
function resp(t) { return { ok: true, status: 200, text: async () => t, json: async () => JSON.parse(t) }; }

function device(server, origin, seed = {}) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push('jsdomError: ' + (e.stack || e.message)));
  vc.on('error', e => errors.push('console.error: ' + e));
  const dom = new JSDOM(HTML, {
    url: origin, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.fetch = server.fetch;
      w.localStorage.setItem('syncUrl', 'https://script.example/exec');
      Object.entries(seed).forEach(([k, v]) => w.localStorage.setItem(k, JSON.stringify(v)));
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
      w.HTMLDialogElement && (w.HTMLDialogElement.prototype.showModal = function () { this.open = true; });
      w.scrollTo = () => {};
      w.URL.createObjectURL = () => 'blob:x';
    }
  });
  return { dom, w: dom.window, errors };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
module.exports = { makeServer, device, sleep };

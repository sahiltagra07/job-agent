#!/usr/bin/env node
// Local dashboard for $JOBAGENT_HOME.  ja dashboard [--port 4477]
// Binds to 127.0.0.1 only. Shows the pipeline and lets the user review prepared applications
// (approve / request changes / skip). Its only write is jobs/<id>/review.json via review.mjs.
// It never submits, uploads or sends anything: /jobagent:apply does that, after a final yes in chat.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { homePath, readJsonl, parseArgs, dueInfo, nextDate, today } from './lib.mjs';
import { reviewStatus, recordReview } from './review.mjs';
import { startRevision, readRevision } from './revise.mjs';

const args = parseArgs(process.argv.slice(2));
const PORT = Number(args.port || process.env.JOBAGENT_DASHBOARD_PORT || 4477);
const AUTO_REVISE = !args['no-auto-revise']; // Request changes → headless /jobagent:prepare <id>
const HOST = '127.0.0.1';
const TOKEN = crypto.randomBytes(24).toString('hex'); // per-process; embedded in the page only
const ORIGINS = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`]);

// Files a job folder may expose, and how to serve them.
const JOB_FILES = {
  'resume.pdf': 'application/pdf',
  'resume.html': 'text/html; charset=utf-8',
  'cover-letter.md': 'text/plain; charset=utf-8',
  'company.md': 'text/plain; charset=utf-8',
  'jd.md': 'text/plain; charset=utf-8',
  'analysis.json': 'application/json; charset=utf-8',
  'answers.json': 'application/json; charset=utf-8',
};

function safeJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function state() {
  const jobs = readJsonl(homePath('tracker', 'applications.jsonl')).map((t) => {
    const dir = homePath('jobs', t.job_id);
    const a = safeJson(path.join(dir, 'analysis.json')) || {};
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => JOB_FILES[f]) : [];
    const answers = safeJson(path.join(dir, 'answers.json'));
    return {
      job_id: t.job_id,
      company: t.company,
      title: t.title,
      location: t.location || a.location || '',
      url: t.url || a.url || '',
      status: t.status,
      fit: t.fit_score ?? a.fit_score ?? null,
      recommendation: a.recommendation || '',
      reason: a.reason || '',
      salary: a.salary || '',
      red_flags: Array.isArray(a.red_flags) ? a.red_flags.map((f) => (typeof f === 'string' ? f : f.text || f.flag || JSON.stringify(f))) : [],
      notes: t.notes || '',
      next_action: t.next_action || '',
      next_date: nextDate(t),
      due: dueInfo(t),
      updated_at: t.updated_at || t.created_at || '',
      history: t.history || [],
      files,
      answers: Array.isArray(answers) ? answers : Array.isArray(answers?.answers) ? answers.answers : null,
      review: files.includes('resume.pdf') || fs.existsSync(path.join(dir, 'resume.json')) ? reviewStatus(t.job_id) : null,
      revision: readRevision(t.job_id),
    };
  });
  const prefs = safeJson(homePath('preferences.json')) || {};
  const inboxDir = homePath('inbox');
  const inbox = fs.existsSync(inboxDir) ? fs.readdirSync(inboxDir).filter((f) => !f.startsWith('.')).sort().reverse() : [];
  const day = new Date().toISOString().slice(0, 10);
  const appliedToday = jobs.filter((j) => j.history.some((h) => h.status === 'applied' && String(h.at).startsWith(day))).length;
  return { generated_at: new Date().toISOString(), today: today(), auto_revise: AUTO_REVISE, jobs, inbox, limits: prefs.limits || {}, autonomy: prefs.autonomy, applied_today: appliedToday };
}

const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-src 'self'; object-src 'self'; frame-ancestors 'self'";
function send(res, code, type, body, extra = {}) {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': CSP, ...extra });
  res.end(body);
}
const json = (res, code, obj) => send(res, code, 'application/json; charset=utf-8', JSON.stringify(obj));

function readBody(req, max = 16384) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) {
        reject(new Error('Body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// Only this dashboard's own page may write: same origin, JSON body, per-process token.
function guard(req, res) {
  if (!ORIGINS.has(req.headers.origin || '')) return json(res, 403, { error: 'Bad origin' }), false;
  if (req.headers['x-jobagent-token'] !== TOKEN) return json(res, 403, { error: 'Bad token — reload the page' }), false;
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) return json(res, 415, { error: 'JSON only' }), false;
  return true;
}
const isTracked = (jobId) => readJsonl(homePath('tracker', 'applications.jsonl')).some((t) => t.job_id === jobId);

async function handleReview(req, res, jobId) {
  if (!guard(req, res)) return;
  const body = JSON.parse(await readBody(req));
  if (!isTracked(jobId)) return json(res, 404, { error: 'Unknown job' });
  const review = recordReview(jobId, body.decision, body.note || '');
  let revision = null;
  if (body.decision === 'changes_requested' && AUTO_REVISE) {
    try {
      revision = startRevision(jobId);
    } catch (e) {
      revision = { status: 'failed', error: e.message };
    }
  }
  return json(res, 200, { ok: true, review: reviewStatus(jobId), revision, at: review.at });
}

async function handleRevise(req, res, jobId) {
  if (!guard(req, res)) return;
  await readBody(req);
  if (!isTracked(jobId)) return json(res, 404, { error: 'Unknown job' });
  return json(res, 200, { ok: true, revision: startRevision(jobId) });
}

const server = http.createServer(async (req, res) => {
  // Refuse other Host headers (DNS-rebinding protection).
  const host = (req.headers.host || '').split(':')[0];
  if (!['127.0.0.1', 'localhost'].includes(host)) return send(res, 403, 'text/plain', 'Forbidden');
  const url = new URL(req.url, `http://${HOST}`);
  try {
    if (req.method === 'POST') {
      const m = url.pathname.match(/^\/api\/review\/([a-z0-9][a-z0-9._-]*)$/);
      if (m && !m[1].includes('..')) return await handleReview(req, res, m[1]);
      const r = url.pathname.match(/^\/api\/revise\/([a-z0-9][a-z0-9._-]*)$/);
      if (r && !r[1].includes('..')) return await handleRevise(req, res, r[1]);
      return send(res, 404, 'text/plain', 'Not found');
    }
    if (req.method !== 'GET') return send(res, 405, 'text/plain', 'Method not allowed');
    if (url.pathname === '/') return send(res, 200, 'text/html; charset=utf-8', PAGE.replace('__TOKEN__', TOKEN));
    if (url.pathname === '/api/state') return json(res, 200, state());
    const m = url.pathname.match(/^\/jobs\/([a-z0-9][a-z0-9._-]*)\/([a-z.-]+)$/);
    if (m && JOB_FILES[m[2]] && !m[1].includes('..')) {
      const file = homePath('jobs', m[1], m[2]);
      if (!fs.existsSync(file)) return send(res, 404, 'text/plain', 'Not found');
      // Rendered resume HTML is shown in a sandbox: no scripts, no same-origin access.
      const extra = m[2] === 'resume.html' ? { 'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:" } : {};
      return send(res, 200, JOB_FILES[m[2]], fs.readFileSync(file), extra);
    }
    const log = url.pathname.match(/^\/logs\/(revise-[a-z0-9._-]+\.log)$/);
    if (log && !log[1].includes('..') && fs.existsSync(homePath('logs', log[1]))) return send(res, 200, 'text/plain; charset=utf-8', fs.readFileSync(homePath('logs', log[1])));
    const inbox = url.pathname.match(/^\/inbox\/([A-Za-z0-9._-]+\.md)$/);
    if (inbox && fs.existsSync(homePath('inbox', inbox[1]))) return send(res, 200, 'text/plain; charset=utf-8', fs.readFileSync(homePath('inbox', inbox[1])));
    return send(res, 404, 'text/plain', 'Not found');
  } catch (e) {
    return json(res, 400, { error: String(e.message || e) });
  }
});

server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Try: ja dashboard --port ${PORT + 1}` : e.message);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  console.log(`jobagent dashboard: http://localhost:${PORT}  (this machine only; Ctrl+C to stop)`);
});

const PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="jobagent-token" content="__TOKEN__">
<title>jobagent</title>
<script>(function(){try{var t=new URLSearchParams(location.search).get('theme')||localStorage.getItem('jobagent-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}})()</script>
<style>
:root{--bg:#F5F6F8;--surface:#fff;--sunken:#EEF0F4;--line:#E1E4EA;--fg:#111827;--muted:#596273;--accent:#2F5BEA;--on-accent:#fff;--accent-soft:#E7EDFF;--accent-ink:#2443B8;--warn-soft:#FFF0E2;--warn:#9A4A0B;--shadow:0 1px 2px rgba(16,24,40,.08);--paper:#fff;color-scheme:light}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#0C0F14;--surface:#151920;--sunken:#1A1F28;--line:#2A303B;--fg:#E8EBF1;--muted:#A0A9B8;--accent:#7B97FF;--on-accent:#0C0F14;--accent-soft:#1D2850;--accent-ink:#B4C4FF;--warn-soft:#3A2410;--warn:#F6B77E;--shadow:0 1px 2px rgba(0,0,0,.4);color-scheme:dark}}
:root[data-theme=dark]{--bg:#0C0F14;--surface:#151920;--sunken:#1A1F28;--line:#2A303B;--fg:#E8EBF1;--muted:#A0A9B8;--accent:#7B97FF;--on-accent:#0C0F14;--accent-soft:#1D2850;--accent-ink:#B4C4FF;--warn-soft:#3A2410;--warn:#F6B77E;--shadow:0 1px 2px rgba(0,0,0,.4);color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,system-ui,sans-serif;background:var(--bg);color:var(--fg);-webkit-font-smoothing:antialiased}
main{max-width:1360px;margin:0 auto;padding:28px 32px 48px;display:flex;flex-direction:column;gap:24px}
main>*{min-width:0}
@media (max-width:700px){main{padding:20px 16px 40px}}
h1,h2,h3{margin:0;letter-spacing:-.01em}h1{font-size:22px;font-weight:650}h2{font-size:15px;font-weight:600}h3{font-size:13px;font-weight:600}
.display{font-size:18px;font-weight:650}
a{color:var(--accent-ink)}code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.92em;color:var(--fg)}
.muted{color:var(--muted)}.small{font-size:12px}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.spread{justify-content:space-between}.grow{flex:1;min-width:0}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.panel{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:18px;display:flex;flex-direction:column;gap:12px}
header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px}
.brand{display:flex;align-items:center;gap:12px}
.search{display:flex;align-items:center;gap:8px;height:40px;padding:0 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface);color:var(--muted);width:260px;max-width:100%}
.controls{justify-content:flex-end}
.search input{border:0;outline:0;background:transparent;color:var(--fg);font:inherit;flex:1;min-width:0}
.search:focus-within{border-color:var(--accent)}
.seg{display:flex;padding:3px;gap:2px;border:1px solid var(--line);border-radius:10px;background:var(--sunken)}
.seg button{height:32px;padding:0 12px;border:0;border-radius:7px;background:transparent;color:var(--muted);font-weight:500;font-size:13px;cursor:pointer}
.seg button[aria-pressed=true]{background:var(--surface);color:var(--fg);box-shadow:var(--shadow)}
.icon-btn{width:40px;height:40px;display:grid;place-items:center;border:1px solid var(--line);border-radius:10px;background:var(--surface);color:var(--fg);cursor:pointer;padding:0}
button{font:inherit;color:inherit}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.btn{height:40px;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:0 16px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:var(--fg);font-weight:500;cursor:pointer;text-decoration:none;font-size:14px}
.btn.sm{height:34px;padding:0 12px;font-size:13px;border-radius:8px}
.btn.primary{background:var(--accent);border-color:var(--accent);color:var(--on-accent);font-weight:600}
.btn.ghost{border-color:transparent;background:transparent;color:var(--muted)}
.btn:disabled{opacity:.5;cursor:default}
.note{display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:10px;background:var(--sunken);color:var(--muted);font-size:13px}
.toast{padding:12px 14px;border-radius:10px;background:var(--accent-soft);color:var(--accent-ink);font-size:14px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}
.kpi{padding:16px;border:1px solid var(--line);border-radius:12px;background:var(--surface);display:flex;flex-direction:column;gap:6px}
.kpi .v{font-size:28px;font-weight:650;line-height:1;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.kpi .n{font-size:12px;color:var(--muted)}.kpi .n.warn{color:var(--warn)}.kpi .n.acc{color:var(--accent-ink)}
.bar{height:4px;border-radius:4px;background:var(--sunken);overflow:hidden}.bar i{display:block;height:100%;background:var(--accent)}
.duo{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(380px,100%),1fr));gap:16px}
.item{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--line)}
.item .t{font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dot{width:8px;height:8px;border-radius:50%;flex:none;background:var(--muted)}
.fit{display:inline-block;min-width:34px;text-align:center;padding:2px 8px;border-radius:7px;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;background:var(--sunken);color:var(--fg)}
.fit.hi{background:var(--accent-soft);color:var(--accent-ink)}.fit.lo{background:var(--warn-soft);color:var(--warn)}
.pill{display:inline-block;font-size:11px;font-weight:600;padding:2px 8px;border-radius:999px;background:var(--sunken);color:var(--muted)}
.pill.line{background:transparent;border:1px solid var(--line);font-weight:500}
.pill.acc{background:var(--accent-soft);color:var(--accent-ink)}.pill.warn{background:var(--warn-soft);color:var(--warn)}
.count{font-size:12px;padding:2px 8px;border-radius:999px;font-weight:600}
.board-wrap{overflow-x:auto;padding-bottom:4px}
.board{display:grid;grid-template-columns:repeat(5,minmax(220px,1fr));gap:14px;min-width:1150px}
.col{display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:14px;background:var(--sunken);min-height:200px}
.col-h{display:flex;align-items:center;gap:8px;padding:2px 4px}.col-h span:last-child{margin-left:auto;font-size:12px;color:var(--muted)}
.card{display:flex;flex-direction:column;gap:8px;width:100%;text-align:left;padding:14px;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--fg);cursor:pointer;transition:transform .18s cubic-bezier(.16,1,.3,1),box-shadow .18s,border-color .18s}
.card:hover{transform:translateY(-1px);box-shadow:0 4px 14px rgba(16,24,40,.10);border-color:color-mix(in srgb,var(--accent) 35%,var(--line))}
.card .top{display:flex;align-items:flex-start;gap:10px}.card .ttl{flex:1;min-width:0;font-weight:600;line-height:1.3}
.card .sub{font-size:13px;color:var(--muted)}
.card .next{font-size:12px;color:var(--muted);border-top:1px dashed var(--line);padding-top:8px}.card .next.due{color:var(--warn);font-weight:500}
.empty{padding:18px 8px;text-align:center;font-size:12px;color:var(--muted);border:1px dashed var(--line);border-radius:10px}
.tbl-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:12px;background:var(--surface)}
table{border-collapse:separate;border-spacing:0;width:100%;font-size:13px}
th,td{text-align:left;vertical-align:top;padding:11px 16px;border-bottom:1px solid var(--line)}
thead th{font-size:12px;font-weight:600;color:var(--muted)}tbody tr:last-child>*{border-bottom:0}
.linkish{border:0;background:transparent;padding:0;font-weight:600;cursor:pointer;text-align:left;color:var(--fg)}
.linkish:hover{color:var(--accent-ink)}
tr.need>*{background:var(--warn-soft)}tr.need td{color:var(--warn)}
dialog{border:0;padding:0;background:transparent;color:var(--fg);max-width:none;max-height:none}
dialog::backdrop{background:rgba(8,12,18,.45)}
dialog.drawer{margin:0 0 0 auto;height:100%;width:440px;max-width:100%}
.drawer-in{height:100%;overflow-y:auto;background:var(--surface);border-left:1px solid var(--line);padding:24px;display:flex;flex-direction:column;gap:18px;box-shadow:-12px 0 32px rgba(0,0,0,.18)}
.scorebox{display:flex;gap:12px;align-items:center;padding:14px;border-radius:12px;background:var(--sunken)}
.scorebox .s{font-size:32px;font-weight:700;line-height:1;font-variant-numeric:tabular-nums}
.facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.fact{padding:12px;border:1px solid var(--line);border-radius:10px}
.hist{display:flex;gap:10px;font-size:13px}.hist span:first-child{width:96px;flex:none;color:var(--muted);font-variant-numeric:tabular-nums}
.files{display:flex;flex-wrap:wrap;gap:6px}.files a{font-size:12px;padding:4px 10px;border-radius:999px;border:1px solid var(--line);text-decoration:none;color:var(--fg)}
.files a:hover{border-color:var(--accent)}
.callout{padding:12px;border-radius:10px;border:1px dashed var(--line);font-size:13px;color:var(--muted)}
.callout.warn{border-style:solid;border-color:transparent;background:var(--warn-soft);color:var(--warn)}
.callout.acc{border-style:solid;border-color:transparent;background:var(--accent-soft);color:var(--accent-ink)}
dialog.review{width:calc(100% - 32px);max-width:1360px;height:calc(100vh - 32px);margin:16px auto}
.review-in{height:100%;display:flex;flex-direction:column;background:var(--bg);border:1px solid var(--line);border-radius:16px;overflow:hidden}
.review-h{display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px;padding:16px 20px;border-bottom:1px solid var(--line);background:var(--surface)}
.rv{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);gap:20px;padding:20px}
.rv .paper{display:flex;flex-direction:column;gap:10px;min-height:0}
.rv iframe{flex:1;width:100%;border:1px solid var(--line);border-radius:12px;background:var(--paper);box-shadow:var(--shadow)}
.rv .side{overflow-y:auto;display:flex;flex-direction:column;gap:16px;padding-right:4px;min-height:0}
.rv .side>*{flex:none}
@media (max-width:900px){.rv{grid-template-columns:1fr;overflow-y:auto}.rv iframe{height:70vh;flex:none}.rv .side{overflow:visible}}
pre{margin:0;white-space:pre-wrap;padding:14px;border-radius:10px;background:var(--sunken);font-family:inherit;font-size:13px;line-height:1.5}
textarea{width:100%;min-height:76px;resize:vertical;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--fg);font:inherit;font-size:13px}
textarea:focus{border-color:var(--accent);outline:0}
</style></head><body><main>
<header>
<div class="brand">
<svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="10" fill="var(--accent)"/><path d="M11 15h14v10a2 2 0 0 1-2 2H13a2 2 0 0 1-2-2V15Zm4-4h6a2 2 0 0 1 2 2v2h-10v-2a2 2 0 0 1 2-2Z" fill="none" stroke="var(--on-accent)" stroke-width="1.8" stroke-linejoin="round"/></svg>
<div><h1>jobagent</h1><div class="muted small" id="gen">Loading…</div></div>
</div>
<div class="row controls">
<label class="search"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span class="sr">Filter by company or role</span><input id="q" type="search" placeholder="Filter company or role" autocomplete="off"></label>
<div class="seg" role="group" aria-label="Minimum fit score" id="fit"><button type="button" data-v="0" aria-pressed="true">Any fit</button><button type="button" data-v="70" aria-pressed="false">70+</button><button type="button" data-v="80" aria-pressed="false">80+</button></div>
<div class="seg" role="group" aria-label="View" id="view"><button type="button" data-v="board" aria-pressed="true">Board</button><button type="button" data-v="list" aria-pressed="false">List</button></div>
<button type="button" class="icon-btn" id="theme" aria-label="Switch theme"></button>
</div>
</header>
<div class="note"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true" style="flex:none"><path d="M12 3 5 6v6c0 4 3 7.5 7 9 4-1.5 7-5 7-9V6l-7-3Z"/><path d="m9 12 2 2 4-4"/></svg><span>Nothing is submitted from this page. Your review decisions stay on this computer, and <code>/jobagent:apply</code> in Claude Code asks for a final yes before each submit.</span></div>
<div class="toast" id="toast" role="status" hidden></div>
<section class="kpis" id="tiles" aria-label="Summary"></section>
<section class="duo">
<div class="panel" id="due" aria-labelledby="due-h"></div>
<div class="panel" id="reviewq" aria-labelledby="rq-h"></div>
</section>
<section style="display:flex;flex-direction:column;gap:12px" aria-labelledby="pipe-h">
<div class="row spread"><h2 class="display" id="pipe-h">Pipeline</h2><span class="muted small" id="shown"></span></div>
<div id="pipe"></div>
</section>
<section class="panel" aria-labelledby="inbox-h"><h2 id="inbox-h">Inbox digests</h2><div id="inbox" class="row"></div></section>
</main>
<dialog id="dlg" class="drawer" aria-label="Job details"><div class="drawer-in" id="dbody"></div></dialog>
<dialog id="rdlg" class="review" aria-labelledby="rtitle"><div class="review-in"><div class="review-h" id="rhead"></div><div class="rv" id="rbody"></div></div></dialog>
<script>
const TOKEN=document.querySelector('meta[name=jobagent-token]').content;
const COLS=[{k:'found',label:'Found',has:['found'],dot:'var(--muted)'},{k:'shortlisted',label:'Shortlisted',has:['shortlisted'],dot:'#8B7CF6'},{k:'tailored',label:'Ready to apply',has:['tailored'],dot:'var(--accent)'},{k:'applied',label:'Applied',has:['applied'],dot:'#22A3B5'},{k:'interview',label:'Interviewing',has:['screening','interview','offer'],dot:'var(--warn)'}];
const STAGE={found:'Found',shortlisted:'Shortlisted',tailored:'Ready to apply',applied:'Applied',screening:'Screening',interview:'Interview',offer:'Offer',rejected:'Rejected',withdrawn:'Withdrawn',archived:'Archived'};
const ORDER=Object.keys(STAGE);
const CLOSED=['rejected','withdrawn','archived'];
const DLABEL={approved:'Approved',changes_requested:'Changes requested',skipped:'Skipped'};
const ICON={
  sun:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>',
  x:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  arrow:'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  ext:'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  check:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>'
};
let S=null;const UI={min:0,view:'board'};
try{const v=new URLSearchParams(location.search).get('view')||localStorage.getItem('jobagent-view');if(v==='list'||v==='board')UI.view=v}catch(e){}
const el=(t,p={},...k)=>{const e=document.createElement(t);for(const[a,v]of Object.entries(p)){if(v==null||v===false)continue;if(a==='class')e.className=v;else if(a==='text')e.textContent=v;else if(a==='html')e.innerHTML=v;else if(a.startsWith('on'))e.addEventListener(a.slice(2),v);else e.setAttribute(a,v)}for(const c of k.flat())if(c!=null&&c!==false)e.append(c);return e};
const rc=(node,...k)=>node.replaceChildren(...k.flat().filter(c=>c!=null&&c!==false));
const icon=n=>el('span',{html:ICON[n],style:'display:inline-flex'});
const safeUrl=u=>/^https?:\\/\\//.test(u||'')?u:null;
const fitCls=f=>f==null?'':f>=75?'hi':f>=60?'':'lo';
const fitWord=f=>f==null?'Not scored':f>=75?'Strong fit':f>=60?'Good fit':'Stretch';
const fitEl=f=>el('span',{class:'fit '+fitCls(f),text:f==null?'–':String(f),title:fitWord(f)});
const fmtDate=s=>{if(!s)return'';const d=/^\\d{4}-\\d{2}-\\d{2}$/.test(s)?new Date(s+'T00:00:00'):new Date(s);return isNaN(d)?s:d.toLocaleDateString(undefined,{month:'short',day:'numeric'})};
const fmtTime=s=>{const d=new Date(s);return isNaN(d)?s:d.toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})};
const upper1=s=>s?s[0].toUpperCase()+s.slice(1):s;
const reviewable=j=>j.status==='tailored'&&j.files.includes('resume.pdf');
const needsReview=j=>reviewable(j)&&(!j.review||!j.review.decision||!j.review.valid);
const isApproved=j=>reviewable(j)&&j.review&&j.review.decision==='approved'&&j.review.valid;
function toast(t){const b=document.getElementById('toast');b.textContent=t;b.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>b.hidden=true,12000)}
function reviewTag(j){if(!reviewable(j))return null;const r=j.review,v=j.revision;
  if(v&&v.status==='running')return el('span',{class:'pill acc',text:'Claude is revising…'});
  if(v&&(v.status==='failed'||v.status==='unknown')&&r&&r.decision==='changes_requested'&&!r.valid)return el('span',{class:'pill warn',text:v.status==='failed'?'Revision failed':'Revision ended · check log'});
  if(!r||!r.decision)return el('span',{class:'pill warn',text:'Needs review'});
  if(!r.valid)return r.decision==='changes_requested'?el('span',{class:'pill warn',text:'Revised · needs review'}):el('span',{class:'pill warn',text:DLABEL[r.decision]+' · files changed'});
  return el('span',{class:'pill '+(r.decision==='approved'?'acc':''),text:DLABEL[r.decision]});}
function nextStep(j){
  if(j.revision&&j.revision.status==='running')return{t:'Claude is revising this application'};
  if(reviewable(j)){const r=j.review;
    if(!r||!r.decision)return{t:j.due?upper1(j.due.reason)+' · needs your review':'Needs your review',due:!!j.due};
    if(!r.valid)return{t:r.decision==='changes_requested'?'Revision ready · review again':'Files changed · review again',due:true};
    if(r.decision==='approved')return{t:'Approved · run /jobagent:apply'};
    if(r.decision==='skipped')return{t:'Skipped'};}
  if(j.next_action){const d=j.next_date;return{t:(d?fmtDate(d)+': ':'')+(j.next_action.slice(d?d.length:0).replace(/^[\\s:–-]+/,'')||'Next action'),due:!!j.due};}
  if(j.due)return{t:upper1(j.due.reason),due:true};
  return{t:{found:'Not prepared yet',shortlisted:'Not prepared yet',tailored:'Not prepared yet',applied:'Waiting to hear back',screening:'In screening',interview:'Interviewing',offer:'Offer received'}[j.status]||STAGE[j.status]||j.status};}
function setPressed(group,v){for(const b of document.querySelectorAll('#'+group+' button'))b.setAttribute('aria-pressed',String(b.dataset.v===String(v)))}
function themeNow(){const t=document.documentElement.dataset.theme;return t||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}
function paintTheme(){const b=document.getElementById('theme'),d=themeNow()==='dark';b.innerHTML=d?ICON.sun:ICON.moon;b.setAttribute('aria-label',d?'Switch to light theme':'Switch to dark theme')}
function render(){
  const q=document.getElementById('q').value.trim().toLowerCase();
  const jobs=S.jobs.filter(j=>(!q||(j.company+' '+j.title).toLowerCase().includes(q))&&(UI.min===0||(j.fit??-1)>=UI.min));
  document.getElementById('gen').textContent='Updated '+new Date(S.generated_at).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})+' · refreshes every 30s · this computer only';
  const n=(...s)=>S.jobs.filter(j=>s.includes(j.status)).length;
  const toReview=S.jobs.filter(needsReview),approved=S.jobs.filter(isApproved);
  const revised=toReview.filter(j=>j.review&&j.review.decision==='changes_requested').length;
  const week=Date.now()-7*864e5,fresh=S.jobs.filter(j=>j.history[0]&&Date.parse(j.history[0].at)>=week).length;
  const inFlightDue=S.jobs.filter(j=>['applied','screening','interview'].includes(j.status)&&j.due).length;
  const nextIv=S.jobs.filter(j=>['screening','interview'].includes(j.status)&&j.next_date&&j.next_date>=S.today).map(j=>j.next_date).sort()[0];
  const cap=S.limits.applications_per_day;
  const tiles=[
    ['Tracked',S.jobs.length,fresh?fresh+' added this week':'',''],
    ['Needs review',toReview.length,toReview.length?(revised?revised+' revised draft'+(revised>1?'s':''):'Waiting on you'):'All caught up',toReview.length?'warn':''],
    ['Ready to submit',approved.length,approved.length?'Approved by you':'Nothing approved yet',approved.length?'acc':''],
    ['Applied',n('applied'),inFlightDue?inFlightDue+' follow-up'+(inFlightDue>1?'s':'')+' due':'',inFlightDue?'warn':''],
    ['Interviewing',n('screening','interview','offer'),nextIv?'Next: '+fmtDate(nextIv):'',''],
    ['Applied today',S.applied_today+' / '+(cap??'–'),cap?'Daily cap '+cap:'No daily cap set','',cap?Math.min(100,100*S.applied_today/cap):null]];
  rc(document.getElementById('tiles'),...tiles.map(([k,v,note,tone,pct])=>el('div',{class:'kpi'},el('span',{class:'small muted',style:'font-weight:500',text:k}),el('span',{class:'v',text:String(v)}),
    pct!=null?el('div',{class:'bar','aria-hidden':'true'},el('i',{style:'width:'+pct+'%'})):null,note?el('span',{class:'n '+tone,text:note}):null)));
  const due=S.jobs.filter(j=>j.due&&!CLOSED.includes(j.status)).sort((a,b)=>(a.next_date||'').localeCompare(b.next_date||''));
  rc(document.getElementById('due'),el('div',{class:'row spread'},el('h2',{id:'due-h',text:'Due today'}),due.length?el('span',{class:'count pill warn',text:due.length+' to decide'}):null),
    ...(due.length?due.map(j=>el('div',{class:'item'},el('span',{class:'dot',style:'background:var(--warn)'}),
      el('div',{class:'grow'},el('div',{class:'t'},j.title,el('span',{class:'muted',style:'font-weight:400',text:' · '+j.company})),el('div',{class:'small muted',text:(j.due.overdue?'Overdue · ':'')+upper1(j.due.reason)+' · '+STAGE[j.status]})),
      el('button',{type:'button',class:'btn sm',onclick:()=>reviewable(j)?openReview(j):open(j)},reviewable(j)?'Review':'Open'))):[el('div',{class:'item muted small',text:'Nothing due. Follow-ups and posting deadlines show up here.'})]));
  const rq=S.jobs.filter(reviewable).sort((a,b)=>(needsReview(b)-needsReview(a))||((b.fit??-1)-(a.fit??-1)));
  rc(document.getElementById('reviewq'),el('div',{class:'row spread'},el('h2',{id:'rq-h',text:'Review queue'}),el('span',{class:'small muted',text:rq.length?rq.length+' prepared application'+(rq.length>1?'s':''):''})),
    ...(rq.length?rq.map(j=>el('div',{class:'item'},fitEl(j.fit),el('div',{class:'grow'},el('div',{class:'t'},j.title,el('span',{class:'muted',style:'font-weight:400',text:' · '+j.company})),el('div',{style:'margin-top:2px'},reviewTag(j))),
      el('button',{type:'button',class:'btn sm primary',onclick:()=>openReview(j)},'Review',icon('arrow')))):[el('div',{class:'item muted small'},'No prepared applications yet. Run ',el('code',{text:'/jobagent:prepare'}),' in Claude Code.')]));
  setPressed('fit',UI.min);setPressed('view',UI.view);
  const closed=jobs.filter(j=>CLOSED.includes(j.status)).length;
  document.getElementById('shown').textContent=jobs.length+' of '+S.jobs.length+' jobs shown'+(UI.view==='board'&&closed?' · '+closed+' closed (see List)':'');
  rc(document.getElementById('pipe'),UI.view==='board'?board(jobs):list(jobs));
  const ib=document.getElementById('inbox');rc(ib,...(S.inbox.length?S.inbox.slice(0,10).map(f=>el('a',{href:'/inbox/'+encodeURIComponent(f),target:'_blank',text:f.replace(/\\.md$/,'')})):[el('span',{class:'muted small'},'No digests yet. Set up the daily scan (docs/scheduling.md).')]));
}
function board(jobs){return el('div',{class:'board-wrap'},el('div',{class:'board'},...COLS.map(c=>{
  const js=jobs.filter(j=>c.has.includes(j.status)).sort((a,b)=>(!!b.due-!!a.due)||((b.fit??-1)-(a.fit??-1)));
  return el('div',{class:'col'},el('div',{class:'col-h'},el('span',{class:'dot',style:'background:'+c.dot}),el('h3',{text:c.label}),el('span',{text:String(js.length)})),
    ...(js.length?js.map(card):[el('div',{class:'empty',text:jobs.length===S.jobs.length?'Nothing here':'No jobs match'})]));})));}
function card(j){const nx=nextStep(j);return el('button',{type:'button',class:'card',onclick:()=>open(j),'aria-label':j.title+' at '+j.company+', fit '+(j.fit??'none')},
  el('span',{class:'top'},el('span',{class:'ttl',text:j.title}),fitEl(j.fit)),
  el('span',{class:'sub',text:[j.company,j.location].filter(Boolean).join(' · ')}),
  el('span',{class:'row',style:'gap:6px'},j.recommendation?el('span',{class:'pill line',text:j.recommendation.replace(/-/g,' ')}):null,reviewTag(j)),
  el('span',{class:'next'+(nx.due?' due':''),text:nx.t}));}
function list(jobs){const rows=[...jobs].sort((a,b)=>(ORDER.indexOf(a.status)-ORDER.indexOf(b.status))||((b.fit??-1)-(a.fit??-1)));
  return el('div',{class:'tbl-wrap'},el('table',{style:'min-width:860px'},el('thead',{},el('tr',{},...[['Fit','8%'],['Role','32%'],['Location','18%'],['Stage','14%'],['Next step','28%']].map(([h,w])=>el('th',{scope:'col',style:'width:'+w,text:h})))),
    el('tbody',{},...(rows.length?rows.map(j=>{const nx=nextStep(j);return el('tr',{},el('td',{},fitEl(j.fit)),el('th',{scope:'row'},el('button',{type:'button',class:'linkish',onclick:()=>open(j),text:j.title}),el('div',{class:'muted',style:'font-weight:400',text:j.company})),
      el('td',{class:'muted',text:j.location||'–'}),el('td',{},STAGE[j.status]||j.status,' ',reviewTag(j)),el('td',{class:nx.due?'':'muted',style:nx.due?'color:var(--warn);font-weight:500':null,text:nx.t}))}):[el('tr',{},el('td',{colspan:'5',class:'muted',text:'No jobs match.'}))]))));}
function copyBtn(text){return el('button',{type:'button',class:'btn sm',onclick:e=>{navigator.clipboard&&navigator.clipboard.writeText(text);e.currentTarget.textContent='Copied'}},'Copy');}
function fileLinks(j){const u=safeUrl(j.url);return el('div',{class:'files'},u?el('a',{href:u,target:'_blank',rel:'noopener noreferrer',text:'Posting ↗'}):null,...j.files.map(f=>el('a',{href:'/jobs/'+j.job_id+'/'+f,target:'_blank',text:f})));}
function open(j){const nx=nextStep(j),u=safeUrl(j.url);
  rc(document.getElementById('dbody'),
    el('div',{class:'row',style:'align-items:flex-start;flex-wrap:nowrap'},el('div',{class:'grow'},el('div',{class:'small muted',style:'font-weight:600;margin-bottom:4px',text:STAGE[j.status]||j.status}),el('h2',{style:'font-size:22px;line-height:1.2',text:j.title}),el('div',{class:'muted',style:'margin-top:4px',text:[j.company,j.location].filter(Boolean).join(' · ')})),
      el('button',{type:'button',class:'icon-btn',style:'width:36px;height:36px','aria-label':'Close',onclick:()=>document.getElementById('dlg').close(),html:ICON.x})),
    el('div',{class:'scorebox'},el('span',{class:'s',style:j.fit>=75?'color:var(--accent-ink)':j.fit!=null&&j.fit<60?'color:var(--warn)':null,text:j.fit==null?'–':String(j.fit)}),el('div',{},el('div',{style:'font-weight:600',text:fitWord(j.fit)}),el('div',{class:'small muted',text:'Fit score'+(j.recommendation?' · recommendation: '+j.recommendation.replace(/-/g,' '):'')})),el('span',{style:'margin-left:auto'},reviewTag(j))),
    j.reason?el('div',{style:'display:flex;flex-direction:column;gap:6px'},el('h3',{text:'Why it fits'}),el('p',{class:'muted',style:'margin:0',text:j.reason})):null,
    j.red_flags.length?el('div',{class:'callout warn'},el('b',{text:'Red flags'}),el('ul',{style:'margin:4px 0 0;padding-left:18px'},...j.red_flags.map(f=>el('li',{text:f})))):null,
    el('div',{class:'facts'},el('div',{class:'fact'},el('div',{class:'small muted',text:'Salary'}),el('div',{style:'font-weight:600',text:j.salary||'Not stated'})),el('div',{class:'fact'},el('div',{class:'small muted',text:'Next step'}),el('div',{style:'font-weight:600'+(nx.due?';color:var(--warn)':''),text:nx.t}))),
    j.notes?el('p',{class:'muted',style:'margin:0',text:j.notes}):null,
    j.files.length||u?el('div',{style:'display:flex;flex-direction:column;gap:8px'},el('h3',{text:'Files'}),fileLinks(j)):null,
    j.history.length?el('div',{style:'display:flex;flex-direction:column;gap:8px'},el('h3',{text:'History'}),...j.history.map(h=>el('div',{class:'hist'},el('span',{text:fmtTime(h.at)}),el('span',{text:STAGE[h.status]||h.status})))):null,
    el('div',{style:'margin-top:auto;display:flex;flex-direction:column;gap:10px'},
      reviewable(j)?el('button',{type:'button',class:'btn primary',style:'height:44px',onclick:()=>{document.getElementById('dlg').close();openReview(j)}},'Review application',icon('arrow'))
        :el('div',{class:'callout'},'No application prepared yet. To draft a tailored resume, cover letter and form answers, run in Claude Code:',el('div',{class:'row',style:'margin-top:8px'},el('code',{class:'grow',text:'/jobagent:prepare '+j.job_id}),copyBtn('/jobagent:prepare '+j.job_id))),
      u?el('a',{class:'btn',href:u,target:'_blank',rel:'noopener noreferrer'},'Open posting',icon('ext')):null));
  history.replaceState(null,'',location.search+'#job='+j.job_id);
  document.getElementById('dlg').showModal();}
function openReview(j){
  const close=()=>document.getElementById('rdlg').close();
  rc(document.getElementById('rhead'),
    el('div',{class:'grow',style:'min-width:240px'},el('div',{class:'small muted',style:'font-weight:600',text:'Application review'}),el('h2',{id:'rtitle',style:'font-size:20px'},j.title,el('span',{class:'muted',style:'font-weight:500',text:' · '+j.company}))),
    j.due?el('span',{class:'pill warn',text:upper1(j.due.reason)}):null,reviewTag(j),
    el('button',{type:'button',class:'btn sm',onclick:close},'Close',icon('x')));
  const side=el('div',{class:'side'});
  const frame=el('div',{class:'paper'},el('div',{class:'row spread'},el('h3',{},'Resume ',el('span',{class:'muted',style:'font-weight:400',text:'· the exact file that will be uploaded'})),el('a',{href:'/jobs/'+j.job_id+'/resume.pdf',target:'_blank',class:'small',style:'font-weight:500',text:'Open PDF ↗'})),
    el('iframe',{src:'/jobs/'+j.job_id+'/'+(j.files.includes('resume.html')?'resume.html':'resume.pdf'),title:'Tailored resume'}));
  rc(document.getElementById('rbody'),frame,side);
  const r=j.review||{},v=j.revision;
  side.append(el('div',{class:'panel'},
    el('div',{class:'row',style:'flex-wrap:nowrap'},el('span',{style:'font-size:34px;font-weight:700;line-height:1;font-variant-numeric:tabular-nums'+(j.fit>=75?';color:var(--accent-ink)':''),text:j.fit==null?'–':String(j.fit)}),
      el('div',{class:'grow'},el('div',{style:'font-weight:600',text:fitWord(j.fit)+(j.recommendation?' · '+j.recommendation.replace(/-/g,' '):'')}),el('div',{class:'small muted',text:[j.location,j.salary].filter(Boolean).join(' · ')}))),
    j.reason?el('p',{class:'muted',style:'margin:0',text:j.reason}):null,
    j.red_flags.length?el('div',{class:'callout warn'},el('b',{text:'Red flags'}),el('ul',{style:'margin:4px 0 0;padding-left:18px'},...j.red_flags.map(f=>el('li',{text:f})))):null,
    fileLinks(j)));
  if(r.decision)side.append(el('div',{class:'callout'+(r.valid&&r.decision==='approved'?' acc':r.valid?'':' warn')},'Current decision: ',el('b',{text:DLABEL[r.decision]}),' · '+fmtTime(r.at),
    r.valid?null:el('div',{text:'The resume, cover letter or answers changed after this decision, so it no longer counts. Review again.'}),r.note?el('div',{text:'Note: '+r.note}):null));
  if(v)side.append(el('div',{class:'callout'+(v.status==='failed'?' warn':'')},
    el('b',{text:v.status==='running'?'Claude is revising this application':v.status==='done'?'Last revision finished':v.status==='failed'?'Last revision failed':'Last revision ended'}),
    ' · started '+fmtTime(v.started_at)+(v.finished_at?' · finished '+fmtTime(v.finished_at):''),
    v.note?el('div',{text:'Your note: '+v.note}):null,v.error?el('div',{text:v.error}):null,
    el('div',{class:'row',style:'margin-top:6px'},v.log?el('a',{href:'/logs/'+v.log,target:'_blank',text:'View log'}):null,
      (v.status==='failed'||v.status==='unknown')&&r.decision==='changes_requested'?el('button',{type:'button',class:'btn sm',onclick:async e=>{const b=e.currentTarget;b.disabled=true;const res=await fetch('/api/revise/'+encodeURIComponent(j.job_id),{method:'POST',headers:{'Content-Type':'application/json','X-Jobagent-Token':TOKEN},body:'{}'});const o=await res.json();b.textContent=res.ok?'Started':'Error: '+o.error;load()}},'Retry revision'):null)));
  const ans=el('div',{class:'panel',style:'padding:0;gap:0;overflow:hidden'},el('h3',{style:'padding:14px 16px;font-size:14px;border-bottom:1px solid var(--line)',text:'Form answers'}));
  if(j.answers&&j.answers.length)ans.append(el('div',{style:'overflow-x:auto'},el('table',{},el('thead',{},el('tr',{},el('th',{scope:'col',style:'width:38%',text:'Question'}),el('th',{scope:'col',style:'width:24%',text:'Answer'}),el('th',{scope:'col',style:'width:38%',text:'Source'}))),
    el('tbody',{},...j.answers.map(a=>el('tr',{class:a.needs_input?'need':null},el('th',{scope:'row',style:'font-weight:500',text:a.question||''}),el('td',{style:a.needs_input?'font-weight:600':null,text:a.needs_input?('Needs your input'+(a.answer?': '+a.answer:'')):(a.answer??'')}),el('td',{class:a.needs_input?'small':'small muted',text:a.source||''})))))));
  else ans.append(el('p',{class:'muted small',style:'margin:0;padding:14px 16px',text:'No answers.json for this job yet; the form answers will be shown in chat before submitting.'}));
  side.append(ans);
  const cl=el('pre',{text:'Loading…'});side.append(el('div',{class:'panel'},el('h3',{style:'font-size:14px',text:'Cover letter'}),cl));
  if(j.files.includes('cover-letter.md'))fetch('/jobs/'+j.job_id+'/cover-letter.md').then(x=>x.text()).then(t=>cl.textContent=t).catch(()=>cl.textContent='Could not load.');else cl.textContent='No cover letter.';
  const note=el('textarea',{id:'rnote',placeholder:'e.g. Shorten the summary; lead with the release automation.'});
  const msg=el('div',{class:'small',role:'status'});
  const needs=(j.answers||[]).filter(a=>a.needs_input).length;
  const decide=async d=>{
    if(d==='changes_requested'&&!note.value.trim()){msg.className='small';msg.style.color='var(--warn)';msg.textContent='Add a note so Claude knows what to change.';note.focus();return}
    btns.forEach(b=>b.disabled=true);msg.style.color='';msg.className='small muted';msg.textContent='Saving…';
    try{const res=await fetch('/api/review/'+encodeURIComponent(j.job_id),{method:'POST',headers:{'Content-Type':'application/json','X-Jobagent-Token':TOKEN},body:JSON.stringify({decision:d,note:note.value})});
      const out=await res.json();if(!res.ok)throw new Error(out.error||res.status);
      const rv=out.revision;
      msg.className='callout'+(d==='approved'?' acc':'');msg.textContent='Saved: '+DLABEL[d]+'. '+(d==='approved'?'Run /jobagent:apply in Claude Code to submit, with a final yes.':d==='changes_requested'?(rv&&rv.status==='running'?'Claude is now revising it in the background (/jobagent:prepare '+j.job_id+'). It usually takes a few minutes; this page updates when it is done and the application comes back for review.':rv&&rv.error?'Could not start the revision: '+rv.error+'. Run /jobagent:prepare '+j.job_id+' in Claude Code instead.':'Run /jobagent:prepare '+j.job_id+' in Claude Code to revise it.'):'');
      await load();setTimeout(()=>{close();toast(d==='approved'?'Approved: '+j.title+' at '+j.company+'. Next step: in Claude Code, run /jobagent:apply. Claude fills the form and stops for your final yes before submitting.':d==='changes_requested'&&rv&&rv.status==='running'?'Claude is revising '+j.company+' in the background. It comes back here for review when done (usually a few minutes).':msg.textContent)},700)}catch(e){msg.className='small';msg.style.color='var(--warn)';msg.textContent='Not saved: '+e.message}finally{btns.forEach(b=>b.disabled=false)}};
  const btns=[el('button',{type:'button',class:'btn primary',style:'height:44px',onclick:()=>decide('approved')},icon('check'),'Approve'),el('button',{type:'button',class:'btn',style:'height:44px',onclick:()=>decide('changes_requested')},'Request changes'),el('button',{type:'button',class:'btn ghost',style:'height:44px',onclick:()=>decide('skipped')},'Skip')];
  side.append(el('div',{class:'panel'},el('h2',{text:'Your decision'}),
    needs?el('p',{class:'small',style:'margin:0;color:var(--warn)',text:needs+' form answer'+(needs>1?'s need':' needs')+' your input. You can still approve; Claude will ask before submitting.'}):null,
    el('label',{for:'rnote',class:'small muted',style:'font-weight:600',text:'Note for Claude (needed for “Request changes”)'}),note,
    el('div',{class:'row'},...btns),msg,
    el('p',{class:'small muted',style:'margin:0',text:'Approving records that you reviewed exactly these files. If any of them change, the approval is cleared.'})));
  history.replaceState(null,'',location.search+'#review='+j.job_id);
  document.getElementById('rdlg').showModal();
}
for(const id of['dlg','rdlg']){const d=document.getElementById(id);d.addEventListener('click',e=>{if(e.target===d)d.close()})}
for(const id of['dlg','rdlg'])document.getElementById(id).addEventListener('close',()=>{if(!document.getElementById('dlg').open&&!document.getElementById('rdlg').open)history.replaceState(null,'',location.pathname+location.search)});
document.getElementById('fit').addEventListener('click',e=>{const b=e.target.closest('button');if(b){UI.min=+b.dataset.v;S&&render()}});
document.getElementById('view').addEventListener('click',e=>{const b=e.target.closest('button');if(b){UI.view=b.dataset.v;try{localStorage.setItem('jobagent-view',UI.view)}catch(x){}S&&render()}});
document.getElementById('theme').addEventListener('click',()=>{const t=themeNow()==='dark'?'light':'dark';document.documentElement.dataset.theme=t;try{localStorage.setItem('jobagent-theme',t)}catch(x){}paintTheme()});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',paintTheme);paintTheme();
let deep=true;
async function load(){try{S=await (await fetch('/api/state')).json();render();if(deep){deep=false;const m=location.hash.match(/^#(review|job)=([a-z0-9._-]+)$/);const j=m&&S.jobs.find(x=>x.job_id===m[2]);if(j)(m[1]==='review'&&reviewable(j)?openReview(j):open(j))}}catch(e){document.getElementById('gen').textContent='Could not load data: '+e.message}}
document.getElementById('q').addEventListener('input',()=>S&&render());
load();let tick=0;setInterval(()=>{tick++;const busy=S&&S.jobs.some(j=>j.revision&&j.revision.status==='running');if((busy||tick%3===0)&&!document.getElementById('dlg').open&&!document.getElementById('rdlg').open)load()},10000);
</script></body></html>`;

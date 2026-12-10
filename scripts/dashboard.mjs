#!/usr/bin/env node
// Local dashboard for $JOBAGENT_HOME.  ja dashboard [--port 4477]
// Binds to 127.0.0.1 only. Shows the pipeline and lets the user review prepared applications
// (approve / request changes / skip). Its only write is jobs/<id>/review.json via review.mjs.
// It never submits, uploads or sends anything: /jobagent:apply does that, after a final yes in chat.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { homePath, readJsonl, parseArgs } from './lib.mjs';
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
  const today = new Date().toISOString().slice(0, 10);
  const appliedToday = jobs.filter((j) => j.history.some((h) => h.status === 'applied' && String(h.at).startsWith(today))).length;
  return { generated_at: new Date().toISOString(), auto_revise: AUTO_REVISE, jobs, inbox, limits: prefs.limits || {}, autonomy: prefs.autonomy, applied_today: appliedToday };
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
<style>
:root{--bg:#fafaf9;--fg:#1c1917;--muted:#78716c;--panel:#fff;--line:#e7e5e4;--accent:#2563eb;--ok:#15803d;--warn:#b45309;--bad:#b91c1c}
@media (prefers-color-scheme:dark){:root{--bg:#1c1917;--fg:#f5f5f4;--muted:#a8a29e;--panel:#292524;--line:#44403c;--accent:#60a5fa;--ok:#4ade80;--warn:#fbbf24;--bad:#f87171}}
*{box-sizing:border-box}body{margin:0;font:14px/1.45 system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--fg)}
main{max-width:1200px;margin:0 auto;padding:24px 16px 48px}
h1{font-size:22px;margin:0}h2{font-size:15px;margin:0 0 10px}h3{font-size:14px;margin:14px 0 6px}
.muted{color:var(--muted)}.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin:18px 0}
.card{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px}
.big{font-size:26px;font-variant-numeric:tabular-nums}
.board{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;align-items:start}
.col h2 span{color:var(--muted);font-weight:400}
.job{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:8px;cursor:pointer}
.job:hover{border-color:var(--accent)}.job .t{font-weight:600}.job .c{color:var(--muted);font-size:13px}
.fit{display:inline-block;min-width:34px;text-align:center;border-radius:6px;padding:1px 6px;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;border:1px solid var(--line)}
.fit.hi{color:var(--ok);border-color:var(--ok)}.fit.mid{color:var(--warn);border-color:var(--warn)}.fit.lo{color:var(--bad);border-color:var(--bad)}
.tag{font-size:11px;border:1px solid var(--line);border-radius:999px;padding:0 7px;color:var(--muted);margin-right:4px}
.tag.approved{color:var(--ok);border-color:var(--ok)}.tag.changes_requested,.tag.stale{color:var(--warn);border-color:var(--warn)}.tag.skipped{color:var(--muted)}.tag.todo{color:var(--accent);border-color:var(--accent)}
input,select,textarea,button{font:inherit}
input,select,textarea{padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--fg)}
textarea{width:100%;min-height:64px}
button{padding:7px 14px;border-radius:8px;border:1px solid var(--line);background:var(--panel);color:var(--fg);cursor:pointer}
button.primary{background:var(--ok);border-color:var(--ok);color:#fff}button.warn{border-color:var(--warn);color:var(--warn)}
button:disabled{opacity:.5;cursor:default}
dialog{border:1px solid var(--line);border-radius:12px;background:var(--panel);color:var(--fg);padding:20px;width:calc(100% - 32px)}
dialog.small{max-width:760px}dialog.wide{max-width:1300px;height:calc(100vh - 40px)}
dialog::backdrop{background:rgba(0,0,0,.45)}
.rv{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:16px;height:calc(100% - 70px)}
@media (max-width:900px){.rv{grid-template-columns:1fr;height:auto}.rv iframe{height:70vh}}
.rv iframe{width:100%;height:100%;border:1px solid var(--line);border-radius:8px;background:#fff}
.rv .side{overflow:auto;padding-right:4px}
a{color:var(--accent)}pre{white-space:pre-wrap;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:10px;font-size:13px;font-family:inherit}
table{border-collapse:collapse;width:100%;font-size:13px}td,th{border-bottom:1px solid var(--line);padding:6px;text-align:left;vertical-align:top}
tr.need td{background:color-mix(in srgb,var(--warn) 12%,transparent)}
ul{margin:4px 0;padding-left:18px}.files a{margin-right:10px}
.banner{border-left:3px solid var(--warn);padding:6px 10px;background:var(--panel);margin:8px 0;font-size:13px}
.decide{position:sticky;bottom:0;background:var(--panel);border-top:1px solid var(--line);padding-top:10px;margin-top:12px}
.msg{font-size:13px;margin-top:6px}
</style></head><body><main>
<div class="row" style="justify-content:space-between"><div><h1>jobagent</h1><div class="muted" id="gen"></div></div>
<div class="row"><input id="q" placeholder="Filter company or role" aria-label="Filter"><select id="min" aria-label="Minimum fit"><option value="0">Any fit</option><option value="60">Fit ≥ 60</option><option value="75">Fit ≥ 75</option></select></div></div>
<div class="banner">Your review decisions are saved locally. Nothing is submitted from here: run <code>/jobagent:apply</code> in Claude Code, which only takes approved applications and asks for a final yes before each submit.</div>
<div class="banner" id="toast" hidden style="border-left-color:var(--accent);font-size:14px"></div>
<div class="tiles" id="tiles"></div>
<div class="card" id="reviewq" style="margin-bottom:16px"></div>
<div class="board" id="board"></div>
<div class="card" style="margin-top:16px"><h2>Inbox digests</h2><div id="inbox" class="muted"></div></div>
</main>
<dialog id="dlg" class="small"><div id="dbody"></div><form method="dialog" style="text-align:right;margin-top:12px"><button>Close</button></form></dialog>
<dialog id="rdlg" class="wide"><div class="row" style="justify-content:space-between"><h2 id="rtitle" style="margin:0"></h2><form method="dialog"><button>Close</button></form></div><div class="rv" id="rbody"></div></dialog>
<script>
const TOKEN=document.querySelector('meta[name=jobagent-token]').content;
const COLS=[['tailored','Ready to apply'],['shortlisted','Shortlisted'],['found','Found'],['applied','Applied'],['screening','Screening'],['interview','Interview'],['offer','Offer'],['rejected','Rejected'],['withdrawn','Withdrawn'],['archived','Archived']];
const DLABEL={approved:'Approved',changes_requested:'Changes requested',skipped:'Skipped'};
let S=null;
function toast(t){const b=document.getElementById('toast');b.textContent=t;b.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>b.hidden=true,12000)}
const el=(t,p={},...k)=>{k=k.filter(c=>c!=null&&c!==false);const e=document.createElement(t);for(const[a,v]of Object.entries(p)){if(v==null)continue;if(a==='class')e.className=v;else if(a==='text')e.textContent=v;else if(a.startsWith('on'))e.addEventListener(a.slice(2),v);else e.setAttribute(a,v)}for(const c of k)if(c!=null&&c!==false)e.append(c);return e};
const safeUrl=u=>/^https?:\\/\\//.test(u||'')?u:null;
const fitEl=f=>el('span',{class:'fit '+(f==null?'':f>=75?'hi':f>=60?'mid':'lo'),text:f==null?'–':String(f)});
const reviewable=j=>j.status==='tailored'&&j.files.includes('resume.pdf');
function revTag(j){const v=j.revision;if(!v)return null;
  if(v.status==='running')return el('span',{class:'tag todo',text:'Claude is revising…'});
  if(v.status==='failed'||v.status==='unknown')return el('span',{class:'tag stale',text:'revision '+(v.status==='failed'?'failed':'ended — check log')});
  return null;}
function reviewTag(j){const r=j.review;if(!reviewable(j))return null;if(j.revision&&j.revision.status==='running')return revTag(j);
  if(!r||!r.decision)return el('span',{class:'tag todo',text:'needs review'});
  if(!r.valid)return r.decision==='changes_requested'?el('span',{class:'tag todo',text:'revised · needs review'}):el('span',{class:'tag stale',text:DLABEL[r.decision]+' · files changed'});
  return el('span',{class:'tag '+r.decision,text:DLABEL[r.decision]});}
function render(){
  const q=document.getElementById('q').value.toLowerCase(),min=+document.getElementById('min').value;
  const jobs=S.jobs.filter(j=>(!q||(j.company+' '+j.title).toLowerCase().includes(q))&&(min===0||(j.fit??-1)>=min));
  document.getElementById('gen').textContent='Updated '+new Date(S.generated_at).toLocaleString()+' · refreshes every 30s';
  const n=s=>S.jobs.filter(j=>j.status===s).length;
  const toReview=S.jobs.filter(j=>reviewable(j)&&(!j.review||!j.review.decision||!j.review.valid));
  const approved=S.jobs.filter(j=>reviewable(j)&&j.review&&j.review.decision==='approved'&&j.review.valid);
  const tiles=[['Tracked',S.jobs.length],['Needs review',toReview.length],['Approved, ready to submit',approved.length],['Applied',n('applied')],['Interviewing',n('interview')+n('screening')],['Applied today',S.applied_today+' / '+(S.limits.applications_per_day??'–')]];
  document.getElementById('tiles').replaceChildren(...tiles.map(([k,v])=>el('div',{class:'card'},el('div',{class:'muted',text:k}),el('div',{class:'big',text:String(v)}))));
  const rq=S.jobs.filter(reviewable).sort((a,b)=>(b.fit??-1)-(a.fit??-1));
  document.getElementById('reviewq').replaceChildren(el('h2',{text:'Application review'}),
    ...(rq.length?rq.map(j=>el('div',{class:'row',style:'justify-content:space-between;border-bottom:1px solid var(--line);padding:6px 0'},
      el('div',{class:'row'},fitEl(j.fit),el('b',{text:j.title}),el('span',{class:'muted',text:'— '+j.company}),reviewTag(j),j.revision&&j.revision.status!=='running'?revTag(j):null),
      el('button',{class:'primary',onclick:()=>openReview(j)},'Review'))):[el('div',{class:'muted',text:'No prepared applications yet. Run /jobagent:prepare in Claude Code.'})]));
  const board=document.getElementById('board');board.replaceChildren();
  for(const[s,label]of COLS){const js=jobs.filter(j=>j.status===s).sort((a,b)=>(b.fit??-1)-(a.fit??-1));if(!js.length&&!['tailored','shortlisted','found','applied'].includes(s))continue;
    board.append(el('div',{class:'col'},el('h2',{},label+' ',el('span',{text:'('+js.length+')'})),...(js.length?js.map(card):[el('div',{class:'muted',text:'Nothing here'})])));}
  const ib=document.getElementById('inbox');ib.replaceChildren(...(S.inbox.length?S.inbox.slice(0,10).map(f=>el('div',{},el('a',{href:'/inbox/'+encodeURIComponent(f),target:'_blank',text:f}))):[document.createTextNode('No digests yet. Set up the daily scan (docs/scheduling.md).')]));
}
function card(j){return el('div',{class:'job',tabindex:'0',onclick:()=>reviewable(j)?openReview(j):open(j),onkeydown:e=>{if(e.key==='Enter')(reviewable(j)?openReview(j):open(j))}},
  el('div',{class:'row',style:'justify-content:space-between'},el('span',{class:'t',text:j.title}),fitEl(j.fit)),
  el('div',{class:'c',text:j.company}),el('div',{class:'c',text:j.location}),
  el('div',{},j.recommendation?el('span',{class:'tag',text:j.recommendation}):null,reviewTag(j)),
  reviewable(j)?el('button',{class:'primary',style:'margin-top:8px;width:100%',onclick:e=>{e.stopPropagation();openReview(j)}},'Review application →'):el('div',{class:'muted',style:'font-size:12px;margin-top:6px',text:'Not prepared yet · click for details'}));}
function details(j){const u=safeUrl(j.url);return[
  el('div',{class:'row'},fitEl(j.fit),el('span',{class:'tag',text:j.status}),j.recommendation?el('span',{class:'tag',text:j.recommendation}):null),
  el('p',{class:'muted',text:[j.location,j.salary].filter(Boolean).join(' · ')}),
  j.reason?el('p',{text:j.reason}):null,
  j.red_flags.length?el('div',{},el('b',{text:'Red flags'}),el('ul',{},...j.red_flags.map(f=>el('li',{text:f})))):null,
  j.notes?el('p',{class:'muted',text:j.notes}):null,
  el('p',{class:'files'},u?el('a',{href:u,target:'_blank',rel:'noopener',text:'Posting ↗'}):null,...j.files.map(f=>el('a',{href:'/jobs/'+j.job_id+'/'+f,target:'_blank',text:f})))];}
function open(j){
  document.getElementById('dbody').replaceChildren(el('h2',{text:j.title+' — '+j.company}),
    reviewable(j)?null:el('div',{class:'banner'},'No application prepared for this job yet, so there is nothing to review. To prepare one (tailored resume, cover letter, form answers), run in Claude Code: ',el('code',{text:'/jobagent:prepare '+j.job_id}),' ',el('button',{onclick:e=>{navigator.clipboard&&navigator.clipboard.writeText('/jobagent:prepare '+j.job_id);e.target.textContent='Copied'}},'Copy')),
    ...details(j).filter(Boolean),
    el('details',{},el('summary',{text:'History'}),el('ul',{},...j.history.map(h=>el('li',{text:new Date(h.at).toLocaleString()+' — '+h.status})))));
  document.getElementById('dlg').showModal();
}
async function openReview(j){
  document.getElementById('rtitle').textContent='Review: '+j.title+' — '+j.company;
  const side=el('div',{class:'side'});
  const frame=el('div',{style:'display:flex;flex-direction:column;gap:6px;min-height:0'},el('div',{class:'row'},el('b',{text:'Resume (exact file to upload)'}),el('a',{href:'/jobs/'+j.job_id+'/resume.pdf',target:'_blank',text:'Open PDF ↗'})),el('iframe',{src:'/jobs/'+j.job_id+'/'+(j.files.includes('resume.html')?'resume.html':'resume.pdf'),title:'Tailored resume',style:'flex:1'}));
  document.getElementById('rbody').replaceChildren(frame,side);
  const r=j.review||{};
  side.append(...details(j).filter(Boolean));
  if(r.decision)side.append(el('div',{class:'banner'},'Current decision: ',el('b',{text:DLABEL[r.decision]}),' · '+new Date(r.at).toLocaleString(),
    r.valid?null:el('div',{text:'The resume, cover letter or answers changed after this decision, so it no longer counts. Review again.'}),r.note?el('div',{text:'Note: '+r.note}):null));
  const v=j.revision;
  if(v)side.append(el('div',{class:'banner'},
    el('b',{text:v.status==='running'?'Claude is revising this application':v.status==='done'?'Last revision finished':v.status==='failed'?'Last revision failed':'Last revision ended'}),
    ' · started '+new Date(v.started_at).toLocaleString()+(v.finished_at?' · finished '+new Date(v.finished_at).toLocaleString():''),
    v.note?el('div',{text:'Your note: '+v.note}):null, v.error?el('div',{text:v.error}):null,
    el('div',{},v.log?el('a',{href:'/logs/'+v.log,target:'_blank',text:'View log'}):null,
      (v.status==='failed'||v.status==='unknown')&&r.decision==='changes_requested'?el('button',{style:'margin-left:10px',onclick:async e=>{e.target.disabled=true;const res=await fetch('/api/revise/'+encodeURIComponent(j.job_id),{method:'POST',headers:{'Content-Type':'application/json','X-Jobagent-Token':TOKEN},body:'{}'});const o=await res.json();e.target.textContent=res.ok?'Started':'Error: '+o.error;load()}},'Retry revision'):null)));
  side.append(el('h3',{text:'Form answers'}));
  if(j.answers&&j.answers.length){side.append(el('table',{},el('tr',{},el('th',{text:'Question'}),el('th',{text:'Answer'}),el('th',{text:'From'})),
    ...j.answers.map(a=>el('tr',{class:a.needs_input?'need':null},el('td',{text:a.question||''}),el('td',{text:a.needs_input?('Needs your input'+(a.answer?': '+a.answer:'')):(a.answer??'')}),el('td',{class:'muted',text:a.source||''})))));}
  else side.append(el('p',{class:'muted',text:'No answers.json for this job yet; the form answers will be shown in chat before submitting.'}));
  side.append(el('h3',{text:'Cover letter'}));
  const cl=el('pre',{text:'Loading…'});side.append(cl);
  if(j.files.includes('cover-letter.md'))fetch('/jobs/'+j.job_id+'/cover-letter.md').then(r=>r.text()).then(t=>cl.textContent=t).catch(()=>cl.textContent='Could not load.');else cl.textContent='No cover letter.';
  const note=el('textarea',{placeholder:'Note for Claude (required for "Request changes"), e.g. "Shorten the summary; lead with the release automation."'});
  const msg=el('div',{class:'msg muted'});
  const needs=(j.answers||[]).filter(a=>a.needs_input).length;
  const decide=async d=>{
    if(d==='changes_requested'&&!note.value.trim()){msg.textContent='Add a note saying what to change.';note.focus();return}
    btns.forEach(b=>b.disabled=true);msg.textContent='Saving…';
    try{const res=await fetch('/api/review/'+encodeURIComponent(j.job_id),{method:'POST',headers:{'Content-Type':'application/json','X-Jobagent-Token':TOKEN},body:JSON.stringify({decision:d,note:note.value})});
      const out=await res.json();if(!res.ok)throw new Error(out.error||res.status);
      const rv=out.revision;
      msg.textContent='Saved: '+DLABEL[d]+'. '+(d==='approved'?'Run /jobagent:apply in Claude Code to submit, with a final yes.':d==='changes_requested'?(rv&&rv.status==='running'?'Claude is now revising it in the background (/jobagent:prepare '+j.job_id+'). It usually takes a few minutes; this page updates when it is done and the application comes back for review.':rv&&rv.error?'Could not start the revision: '+rv.error+'. Run /jobagent:prepare '+j.job_id+' in Claude Code instead.':'Run /jobagent:prepare '+j.job_id+' in Claude Code to revise it.'):'');
      await load();setTimeout(()=>{document.getElementById('rdlg').close();toast(d==='approved'?'Approved: '+j.title+' at '+j.company+'. Next step: in Claude Code, run /jobagent:apply. Claude fills the form and stops for your final yes before submitting.':d==='changes_requested'&&rv&&rv.status==='running'?'Claude is revising '+j.company+' in the background. It comes back here for review when done (usually a few minutes).':msg.textContent)},700)}catch(e){msg.textContent='Not saved: '+e.message}finally{btns.forEach(b=>b.disabled=false)}};
  const btns=[el('button',{class:'primary',onclick:()=>decide('approved')},'Approve'),el('button',{class:'warn',onclick:()=>decide('changes_requested')},'Request changes'),el('button',{onclick:()=>decide('skipped')},'Skip')];
  side.append(el('div',{class:'decide'},el('h3',{text:'Your decision'}),
    needs?el('p',{class:'msg',style:'color:var(--warn)',text:needs+' form answer(s) need your input. You can still approve; Claude will ask for them before submitting.'}):null,
    note,el('div',{class:'row',style:'margin-top:8px'},...btns),msg,
    el('p',{class:'muted',style:'font-size:12px',text:'Approving records that you reviewed exactly these files. If they change, the approval is cleared.'})));
  history.replaceState(null,'','#review='+j.job_id);
  document.getElementById('rdlg').showModal();
}
document.getElementById('rdlg').addEventListener('close',()=>history.replaceState(null,'',location.pathname));
let deep=true;
async function load(){try{S=await (await fetch('/api/state')).json();render();if(deep){deep=false;const m=location.hash.match(/^#review=([a-z0-9._-]+)$/);const j=m&&S.jobs.find(x=>x.job_id===m[1]&&reviewable(x));if(j)openReview(j)}}catch(e){document.getElementById('gen').textContent='Could not load data: '+e.message}}
document.getElementById('q').addEventListener('input',()=>S&&render());document.getElementById('min').addEventListener('change',()=>S&&render());
load();let tick=0;setInterval(()=>{tick++;const busy=S&&S.jobs.some(j=>j.revision&&j.revision.status==='running');if((busy||tick%3===0)&&!document.getElementById('dlg').open&&!document.getElementById('rdlg').open)load()},10000);
</script></body></html>`;

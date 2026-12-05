import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const shots = ['dense-hold','firework-hold','mixed-scroll','short-enter','symbol-exit','wallpaper','word-hold'];
const dims = ['composition','depth','material','atmosphere','legibility'];
const header = ['run','reviewer','fixture','side',...dims].join(',');
export const keys = [1,2].flatMap(set => shots.map(shot => 'set-'+set+'-midnight-gold-'+shot));
const sides = ['A','B'];
const fail = message => { throw Error(message); };
const validRun = run => { if (!/^\d{1,20}$/.test(run)) fail('Expected numeric GitHub Actions run ID'); };

// This page contains neutral image keys only, never the reveal key or metrics.
export function reviewHtml(run) {
  validRun(run);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SkyLetter blind review</title>
<style>body{background:#141821;color:#eee;font:16px system-ui;margin:0 auto;padding:16px;max-width:1200px}h1{font-size:1.4rem}label,button,select,input{font:inherit}input,button,select{padding:8px;min-height:44px;box-sizing:border-box}button{cursor:pointer}.pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}figure{margin:0;text-align:center}img{width:100%;height:min(48vh,480px);object-fit:contain;background:#090d16}table{width:100%;border-collapse:collapse}th,td{padding:6px;text-align:center}td:first-child{text-align:left}select{width:100%;max-width:100px}nav{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}#status{min-height:1.4em}@media(max-width:600px){body{padding:8px}img{height:auto;max-height:44vh}th,td{padding:3px}input{max-width:100%}}</style>
<h1>SkyLetter — blind A/B review</h1><p>Review independently without opening the evidence artifact or consulting other reviewers. Scores: 1 poor, 2 weak, 3 acceptable, 4 strong, 5 exceptional. Judge text legibility; on the wallpaper fixture judge visual clarity without text.</p>
<label>Anonymous reviewer ID <input id="reviewer" maxlength="40" autocomplete="off" placeholder="e.g. R01"></label><p id="progress" aria-live="polite"></p><h2 id="title"></h2><div class="pair"><figure><img id="A" alt="Candidate A"><figcaption>A</figcaption></figure><figure><img id="B" alt="Candidate B"><figcaption>B</figcaption></figure></div><table><thead><tr><th>Criterion</th><th>A</th><th>B</th></tr></thead><tbody id="scores"></tbody></table><nav><button id="prev">Previous</button><button id="next">Next</button><button id="download">Download completed CSV</button></nav><p id="status" role="status"></p><p>Keep this tab open until you download your CSV. The page stores scores only in this tab and sends nothing over the network.</p>
<script>const keys=${JSON.stringify(keys)},dims=${JSON.stringify(dims)},run=${JSON.stringify(run)},header=${JSON.stringify(header)},sides=['A','B'];const data=Object.fromEntries(keys.map(k=>[k,{A:{},B:{}}]));let index=0;const el=id=>document.getElementById(id);const labels={composition:'Composition',depth:'Spatial depth',material:'Material realism',atmosphere:'Emotional atmosphere',legibility:'Text legibility / clarity'};const complete=k=>sides.every(s=>dims.every(d=>Number.isInteger(data[k][s][d])));function progress(){el('progress').textContent=(index+1)+' / '+keys.length+' pairs · '+keys.filter(complete).length+' completed';}function show(){const k=keys[index];el('title').textContent=k;for(const s of sides)el(s).src=k+'-'+s+'.png';const body=el('scores');body.replaceChildren();for(const d of dims){const row=body.insertRow();row.insertCell().textContent=labels[d];for(const s of sides){const select=document.createElement('select');select.setAttribute('aria-label',labels[d]+' '+s);for(const v of ['',1,2,3,4,5]){const opt=document.createElement('option');opt.value=v;opt.textContent=v||'—';select.append(opt);}select.value=data[k][s][d]??'';select.onchange=()=>{if(select.value)data[k][s][d]=Number(select.value);else delete data[k][s][d];progress();};row.insertCell().append(select);}}el('prev').disabled=index===0;el('next').disabled=index===keys.length-1;progress();}el('prev').onclick=()=>{index--;show();};el('next').onclick=()=>{index++;show();};el('download').onclick=()=>{const reviewer=el('reviewer').value.trim();if(!/^[A-Za-z0-9_-]{1,40}$/.test(reviewer)){el('status').textContent='Enter an anonymous ID using letters, digits, _ or -.';return;}const missing=keys.findIndex(k=>!complete(k));if(missing>=0){index=missing;show();el('status').textContent='Complete every score before exporting.';return;}const csv=[header,...keys.flatMap(k=>sides.map(s=>[run,reviewer,k,s,...dims.map(d=>data[k][s][d])].join(',')))].join('\\n')+'\\n';const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download='scores-'+run+'-'+reviewer+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);el('status').textContent='CSV prepared. Keep it private until independent scoring is complete.';};show();</script></html>`;
}

export async function prepare(dir, run) {
  validRun(run);
  const files = (await readdir(dir)).filter(n=>/\.png$/i.test(n)).sort();
  const expected = keys.flatMap(k=>sides.map(s=>k+'-'+s+'.png')).sort();
  if (JSON.stringify(files)!==JSON.stringify(expected)) fail('Expected exactly the 28 neutral blind PNGs');
  await writeFile(join(dir,'index.html'),reviewHtml(run));
}

export function parseScores(csv, run) {
  validRun(run);
  const lines = csv.replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/);
  if (lines.shift()!==header) fail('Wrong score CSV header');
  const scores = new Map(); let reviewer;
  for (const line of lines) {
    const [packet,id,key,side,...values] = line.split(',');
    if (packet!==run || !/^[A-Za-z0-9_-]{1,40}$/.test(id??'') || (reviewer && id!==reviewer)) fail('Wrong run or invalid/mixed reviewer ID');
    reviewer=id;
    const cell=key+':'+side;
    if (!keys.includes(key) || !sides.includes(side) || scores.has(cell) || values.length!==dims.length || values.some(x=>! /^[1-5]$/.test(x))) fail('Invalid or duplicate score row: '+cell);
    scores.set(cell,values.map(Number));
  }
  if (scores.size!==keys.length*2) fail('Incomplete score file');
  return {reviewer,scores};
}

export function evaluate(run, reveal, csvs) {
  validRun(run);
  if (!Array.isArray(csvs) || csvs.length<3) fail('At least three independent reviewer files are required');
  const reviewers=csvs.map(csv=>parseScores(csv,run));
  if (new Set(reviewers.map(r=>r.reviewer)).size!==reviewers.length) fail('Duplicate reviewer ID');
  if (!Array.isArray(reveal) || reveal.length!==keys.length) fail('Invalid reveal length');
  const contrastModes={sky:['procedural','sky-only'],perspective:['sky-only','hybrid']};
  const used=new Set(),sets=new Map(),fixtures=new Map();
  for (const row of reveal) {
    const {key,fixture,contrast,A,B}=row;
    if (!keys.includes(key) || used.has(key) || fixture!==key.slice(6) || !Object.hasOwn(contrastModes,contrast)) fail('Invalid reveal row');
    const [control,candidate]=contrastModes[contrast];
    if (!((A===control&&B===candidate)||(B===control&&A===candidate))) fail('Invalid reveal modes');
    const set=key.slice(0,5);
    if (sets.has(set)&&sets.get(set)!==contrast) fail('Mixed contrast within a neutral set');
    sets.set(set,contrast); used.add(key);
    const list=fixtures.get(contrast)??[]; list.push(row); fixtures.set(contrast,list);
  }
  if (new Set(sets.values()).size!==2 || [...fixtures.values()].some(list=>list.length!==7||new Set(list.map(r=>r.fixture)).size!==7)) fail('Expected seven distinct fixtures per contrast');
  const results={};
  for (const [contrast,rows] of fixtures) {
    const candidate=contrastModes[contrast][1],n=reviewers.length;
    let total=0,wins=0,legibilityLoss=false;
    const perFixture=rows.map(r=>{
      const c=r.A===candidate?'A':'B',b=c==='A'?'B':'A';
      const sums=dims.map((_,i)=>reviewers.reduce((v,rev)=>v+rev.scores.get(r.key+':'+c)[i]-rev.scores.get(r.key+':'+b)[i],0));
      const sum=sums.reduce((a,x)=>a+x,0);total+=sum;if(sum>0)wins++;if(sums[4]<0)legibilityLoss=true;
      return {fixture:r.fixture,meanDelta:sum/(n*dims.length),dimensions:Object.fromEntries(dims.map((d,i)=>[d,sums[i]/n]))};
    });
    const denominator=n*dims.length*rows.length;
    results[contrast]={meanDelta:total/denominator,wins,legibilityLoss,artGate:total*2>=denominator&&wins>=5&&!legibilityLoss,perFixture};
  }
  const sky=results.sky.artGate,perspective=results.perspective.artGate;
  return {run,reviewers:reviewers.map(r=>r.reviewer),results,artRecommendation:sky?(perspective?'evaluate-hybrid':'evaluate-sky-only'):(perspective?'perspective-requires-procedural-sky-test':'retain-procedural'),promotionAuthorized:false,note:'Art gate only. Technical, performance, production integration and physical-device signoff remain separate.'};
}

async function main(args) {
  const [command,run,dir,...files]=args;
  if (command==='prepare' && dir && !files.length) { await prepare(dir,run); return; }
  if (command==='score' && dir && files.length>=3) {
    const reveal=JSON.parse(await readFile(dir,'utf8'));
    const csvs=await Promise.all(files.map(file=>readFile(file,'utf8')));
    console.log(JSON.stringify(evaluate(run,reveal,csvs),null,2)); return;
  }
  fail('Usage: node review.mjs prepare RUN_ID BLIND_DIR | score RUN_ID REVEAL_JSON SCORES1.csv SCORES2.csv SCORES3.csv [...]');
}
if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) await main(process.argv.slice(2));

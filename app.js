'use strict';
/* 전형노트 공유판 · © 2026 홍진선 · 허락 없이 복사·배포 금지 */
const APP_VER='1.2.0';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=(a,b)=>b?Math.round(a/b*100):0;
const p2=n=>String(n).padStart(2,'0');
const ymd=t=>t.getFullYear()+'-'+p2(t.getMonth()+1)+'-'+p2(t.getDate());
const today=()=>ymd(new Date());
const DOW='일월화수목금토';
const dLabel=d=>{if(!d)return '';const t=new Date(d+'T00:00:00');return isNaN(t)?d:`${t.getMonth()+1}.${t.getDate()}(${DOW[t.getDay()]})`};
const fmtAt=a=>{if(!a)return '';const t=new Date(a);return isNaN(t)?'':`${p2(t.getMonth()+1)}.${p2(t.getDate())} ${p2(t.getHours())}:${p2(t.getMinutes())}`};
const ldate=a=>{const t=new Date(a);return isNaN(t)?'':ymd(t)};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const val=id=>($('#'+id)?.value||'').trim();
const daysAgo=n=>{const t=new Date();t.setDate(t.getDate()-n);return ymd(t)};
const CIRC=['①','②','③','④'];
const CATS=['동호회','지역','오픈'];
const catOf=o=>o&&CATS.includes(o.cat)?o.cat:'동호회';
const divLabel=o=>o&&o.div?`${catOf(o)} ${o.div}부`:'';
const divKey=k=>{const m=/^(동호회|지역|오픈) (\d+)부$/.exec(k);return m?CATS.indexOf(m[1])*100+(+m[2]):999};
function toast(t){const e=$('#toast');e.textContent=t;e.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>e.hidden=true,2800)}
function status(h){const e=$('#status');e.innerHTML=h||'';e.hidden=!h}
function segPick(sel,cb){$(sel).addEventListener('click',e=>{const b=e.target.closest('button');if(!b||!b.dataset.v)return;$(sel).querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));cb(b.dataset.v,b)})}
function segSet(sel,v){$(sel).querySelectorAll('button').forEach(x=>x.classList.toggle('on',x.dataset.v===v))}

/* ================= 저장소 (이 휴대폰의 IndexedDB) ================= */
const DB={db:null,
  open(){return new Promise((res,rej)=>{const r=indexedDB.open('jnote',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>{this.db=r.result;res()};r.onerror=()=>rej(r.error)})},
  get(k){return new Promise((res,rej)=>{const q=this.db.transaction('kv').objectStore('kv').get(k);q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)})},
  set(k,v){return new Promise((res,rej)=>{const tx=this.db.transaction('kv','readwrite');tx.objectStore('kv').put(v,k);tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error)})},
  clear(){return new Promise((res,rej)=>{const tx=this.db.transaction('kv','readwrite');tx.objectStore('kv').clear();tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error)})}};
const COLS=['matches','lessons','gear','qa','library','videos','weekly','analyses'];
const KEYS=['profile','ai','license','progress','gearReview','lastBackup'];
const S={profile:{},ai:{prov:'openai',key:'',model:''},license:null,progress:null,gearReview:null,lastBackup:null};
COLS.forEach(k=>S[k]=[]);
async function save(k){try{await DB.set(k,S[k])}catch(e){toast('저장하지 못했습니다: '+(e.message||e))}}
function upsert(col,obj){const i=S[col].findIndex(x=>x.id===obj.id);if(i>=0)S[col][i]=obj;else S[col].push(obj);return save(col)}
async function removeRec(col,id){S[col]=S[col].filter(x=>x.id!==id);await save(col)}

/* ================= 사용 코드 확인 ================= */
const PUB={kty:'EC',crv:'P-256',x:'a7Y5lz7vkZAF6NVhazUg2HeuLGvT3N4ZILi8w7wAjO0',y:'MrAaAHtohHw5pXze6SKjShejuN1HSYsbjYJKxx4zwUM'};
const b64dec=s=>{s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';return Uint8Array.from(atob(s),c=>c.charCodeAt(0))};
async function verifyCode(code){
  code=String(code||'').replace(/\s+/g,'');const m=/(JN1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/.exec(code);if(!m)return null;
  const [,d,s]=m[1].split('.');if(!crypto?.subtle)throw new Error('보안 연결(https)에서 열어야 코드를 확인할 수 있습니다.');
  try{const key=await crypto.subtle.importKey('jwk',PUB,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
    const data=b64dec(d);const ok=await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,b64dec(s),data);if(!ok)return null;
    const [name,issued,id]=new TextDecoder().decode(data).split('|');return {name,issued,id,code:m[1]}}catch(e){return null}}

/* ================= AI 연결 ================= */
const PROV={
  openai:{name:'ChatGPT (OpenAI)',def:'chat-latest',ph:'sk-… 형태의 키',help:'platform.openai.com에 로그인 → API keys에서 키를 만듭니다. Billing에서 결제 수단을 등록하고 크레딧을 충전해야 작동합니다.'},
  gemini:{name:'Gemini (Google)',def:'gemini-flash-latest',ph:'AIza… 형태의 키',help:'aistudio.google.com에 로그인 → Get API key에서 만듭니다. 무료 사용 한도가 있으며, 한도와 데이터 이용 조건은 구글 안내를 확인하세요.'},
  anthropic:{name:'Claude (Anthropic)',def:'claude-sonnet-5-5',ph:'sk-ant-… 형태의 키',help:'console.anthropic.com에 로그인 → API Keys에서 만듭니다. Billing에서 크레딧을 충전해야 작동합니다.'}};
const aiReady=()=>!!S.ai?.key;
function aiErr(st,m){return st===401||st===403?'API 키가 맞지 않거나 권한이 없습니다. 설정에서 키를 확인해 주세요.':st===429?'사용 한도를 넘었거나 크레딧이 부족합니다. API 계정의 결제·한도를 확인하거나 잠시 뒤 다시 해 주세요.':st===404?'모델 이름을 찾을 수 없습니다. 설정에서 모델을 비우거나 목록에서 다시 골라 주세요.':`AI 요청이 실패했습니다(${st}). ${m||''}`}
function splitData(u){const m=/^data:([^;]+);base64,(.*)$/.exec(u);return m?{mime:m[1],data:m[2]}:null}
async function ask(prompt,o={}){
  if(!aiReady())throw new Error('AI가 연결되지 않았습니다. 오른쪽 위 설정에서 API 키를 넣어 주세요.');
  const ai=S.ai,model=ai.model||PROV[ai.prov].def,imgs=(o.images||[]).map(splitData).filter(Boolean);
  let url,headers={'Content-Type':'application/json'},body,pick;
  if(ai.prov==='gemini'){url=`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;headers['x-goog-api-key']=ai.key;
    body={contents:[{role:'user',parts:[{text:prompt},...imgs.map(i=>({inline_data:{mime_type:i.mime,data:i.data}}))]}]};
    pick=j=>(j.candidates?.[0]?.content?.parts||[]).map(p=>p.thought?'':(p.text||'')).join('')}
  else if(ai.prov==='anthropic'){url='https://api.anthropic.com/v1/messages';Object.assign(headers,{'x-api-key':ai.key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'});
    body={model,max_tokens:o.maxTokens||4096,stream:true,messages:[{role:'user',content:[...imgs.map(i=>({type:'image',source:{type:'base64',media_type:i.mime,data:i.data}})),{type:'text',text:prompt}]}]};
    pick=j=>j.type==='content_block_delta'?(j.delta?.text||''):''}
  else{url='https://api.openai.com/v1/chat/completions';headers.Authorization='Bearer '+ai.key;
    body={model,stream:true,messages:[{role:'user',content:[{type:'text',text:prompt},...(o.images||[]).map(u=>({type:'image_url',image_url:{url:u}}))]}]};
    pick=j=>j.choices?.[0]?.delta?.content||''}
  let r;try{r=await fetch(url,{method:'POST',headers,body:JSON.stringify(body)})}catch(e){throw new Error('인터넷 연결을 확인해 주세요. AI 서버에 닿지 못했습니다.')}
  if(!r.ok){let m='';try{const j=await r.json();m=(Array.isArray(j)?j[0]:j)?.error?.message||''}catch(e){}throw new Error(aiErr(r.status,m))}
  const rd=r.body.getReader(),dec=new TextDecoder();let buf='',text='';
  for(;;){const {done,value}=await rd.read();if(done)break;buf+=dec.decode(value,{stream:true});let i;
    while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i).trim();buf=buf.slice(i+1);if(!line.startsWith('data:'))continue;const d=line.slice(5).trim();if(!d||d==='[DONE]')continue;
      let j;try{j=JSON.parse(d)}catch(e){continue}if(j.error)throw new Error('AI 오류: '+(j.error.message||''));const t=pick(j);if(t){text+=t;o.onText?.(text)}}}
  if(!text.trim())throw new Error('AI가 빈 답을 보냈습니다. 설정에서 모델을 확인해 주세요.');return text}
async function listModels(){const ai=S.ai;let r,ids=[];
  if(ai.prov==='gemini'){r=await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',{headers:{'x-goog-api-key':ai.key}});if(!r.ok)throw new Error(aiErr(r.status));const j=await r.json();ids=(j.models||[]).filter(m=>(m.supportedGenerationMethods||[]).includes('generateContent')).map(m=>m.name.replace('models/',''))}
  else if(ai.prov==='anthropic'){r=await fetch('https://api.anthropic.com/v1/models?limit=100',{headers:{'x-api-key':ai.key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'}});if(!r.ok)throw new Error(aiErr(r.status));ids=((await r.json()).data||[]).map(m=>m.id)}
  else{r=await fetch('https://api.openai.com/v1/models',{headers:{Authorization:'Bearer '+ai.key}});if(!r.ok)throw new Error(aiErr(r.status));ids=((await r.json()).data||[]).map(m=>m.id).filter(x=>/^(gpt|chat|o\d)/.test(x)&&!/(image|audio|realtime|tts|transcribe|embed|search|moderation|codex)/.test(x))}
  return ids.sort()}
function aiFail(e){return `<p class="notice">${esc(e.message||e)}</p>`}
function needAI(box){if(aiReady())return false;(box?$(box):null)&&($(box).innerHTML=`<p class="notice">AI가 아직 연결되지 않았습니다. <a href="#settings" style="color:inherit;font-weight:700">설정 → AI 연결</a>에서 API 키를 넣어 주세요.</p>`);toast('설정에서 AI를 먼저 연결해 주세요');return true}
function parseJSON(t){const a=t.indexOf('{'),b=t.lastIndexOf('}');if(a<0||b<a)return null;try{return JSON.parse(t.slice(a,b+1))}catch(e){return null}}

/* ================= 내 정보 → AI 코칭 맥락 ================= */
const DEF_PATS=['서브 → 3구 공격','리시브 선제 → 결정','랠리 연결 → 찬스 공 결정'];
const patNames=()=>[0,1,2].map(i=>(S.profile.pats||[])[i]||DEF_PATS[i]);
const weakNames=()=>(S.profile.weaks||[]).filter(Boolean).slice(0,4);
const roadSteps=()=>(S.profile.road||'').split(/→|->|>/).map(s=>s.trim()).filter(Boolean);
function ctx(){const p=S.profile,L=[];const age=/^\d{4}$/.test(p.birth||'')?new Date().getFullYear()-(+p.birth):null;
  L.push(`선수 ${p.name||'사용자'}: ${[p.birth&&p.birth+'년생',p.sex,p.start&&p.start+' 탁구 시작',`${p.hand||'오른손'} ${p.grip||'쉐이크핸드'} ${p.styleT||'공격형'}`].filter(Boolean).join(', ')}.`);
  if(p.div||p.level)L.push(`현재 부수: ${[divLabel(p),p.level].filter(Boolean).join(' · ')}.`);const nx=nextLevel();if(nx)L.push(`다음 목표 부수: ${divLabel(nx)}.`);if(p.road)L.push('승급 단계: '+p.road);if(p.goal)L.push('최종 목표: '+p.goal);
  if(p.models)L.push('기술 모델: '+p.models);if(p.main)L.push('주전형: '+p.main);
  L.push('득점 패턴: '+patNames().map((t,i)=>`${i+1}순위 ${t}`).join(' / '));
  const w=weakNames();if(w.length)L.push('약점: '+w.map((t,i)=>CIRC[i]+' '+t).join(' '));
  if(p.coach)L.push(`코치: ${p.coach}${p.coachNote?` (핵심 가르침: ${p.coachNote})`:''}. 코치의 말과 다른 해석을 내세우지 말고, 해부학·물리학으로 재해석해 이해를 돕는다.`);
  if(p.lessonDay)L.push('레슨: '+p.lessonDay);if(p.body)L.push('조심할 몸: '+p.body);
  L.push(`원칙: 회차당 핵심 교정어 1~2개. 새 기술보다 배운 기술의 경기 재현성(미적용→시도→재현)을 우선한다. 사용자가 말하지 않은 횟수·성공률·코치 발언은 지어내지 않는다. 영상·사진이 없으면 각도·관절은 추정임을 밝힌다. 방향은 ${p.hand||'오른손'}잡이 기준으로 쓴다.${age&&age>=50?` ${age}세이므로 점프 스텝과 반복 파워 훈련은 부하를 조절하고, 어깨·허리·무릎 부담 신호를 가장 먼저 살핀다.`:''}`);
  return L.join('\n')}
const COACH=()=>`당신은 아래 선수를 전담하는 엘리트 탁구 분석관이자 수석 코치다. 한국어로 답하고, 마크다운 기호(#, *, **) 없이 번호와 줄바꿈만 쓴다.\n${ctx()}`;

function nextLevel(){const p=S.profile;if(p.nextDiv)return {cat:p.nextCat||catOf(p),div:+p.nextDiv};if(+p.div>1)return {cat:catOf(p),div:+p.div-1};return null}
/* ================= 화면 이동 ================= */
const VIEWS=['match','progress','analysis','lesson','gear','qa','video','settings'];
function route(){if(!S.license)return;let v=(location.hash||'#match').slice(1);if(!VIEWS.includes(v))v='match';
  if(!S.profile.saved&&v!=='settings'){v='settings'}
  VIEWS.forEach(x=>$('#v-'+x).hidden=x!==v);$$('#tabs a').forEach(a=>a.classList.toggle('on',a.dataset.v===v));$('#hSet').classList.toggle('on',v==='settings');window.scrollTo(0,0)}
addEventListener('hashchange',route);
$('#hSet').onclick=()=>{location.hash=location.hash==='#settings'?'#match':'#settings'};
function renderAll(){for(const f of [renderHeader,renderTw,renderMatch,renderProgress,renderWeekly,renderAnalysis,renderLessons,renderGear,renderQA,renderLib,renderVideos,renderSettings]){try{f()}catch(e){console.error('[전형노트]',f.name,e)}}}
function renderHeader(){try{renderGrowth()}catch(e){console.error(e)}const p=S.profile;$('#hSub').textContent=p.name?`${p.name} · ${p.hand||''} ${p.grip||''} ${p.styleT||''}`.trim():'탁구 경기·레슨 코칭 노트'}

/* ================= 시작 ================= */
async function boot(){
  try{await DB.open()}catch(e){$('#gate').hidden=false;$('#gMsg').innerHTML='<p class="notice">이 브라우저에서는 기록을 저장할 수 없습니다. 개인정보 보호(시크릿) 모드가 아닌 일반 창에서 열어 주세요.</p>';return}
  for(const k of [...COLS,...KEYS]){try{const v=await DB.get(k);if(v!==undefined&&v!==null)S[k]=v}catch(e){}}
  S.ai={prov:'openai',key:'',model:'',...(S.ai||{})};S.profile=S.profile||{};
  const q=new URLSearchParams(location.search).get('c')||(/[#&]c=([^&]+)/.exec(location.hash)||[])[1];
  if(q){const lic=await verifyCode(decodeURIComponent(q)).catch(()=>null);history.replaceState(null,'',location.pathname+(S.profile.name?'#match':'#settings'));
    if(lic){S.license={...lic,at:new Date().toISOString()};await save('license');toast(`${lic.name} 님, 사용이 허락되었습니다`)}else if(!S.license){$('#gCode').value=decodeURIComponent(q)}}
  if(S.license){const ok=await verifyCode(S.license.code).catch(()=>null);if(!ok)S.license=null}
  if(!S.license){$('#gate').hidden=false;return}
  start()}
function start(){$('#gate').hidden=true;$('#main').hidden=false;$('#tabs').hidden=false;
  try{navigator.storage?.persist?.()}catch(e){}
  fillSettings();route();renderAll();backupNag()}
$('#gOk').onclick=async()=>{const c=$('#gCode').value;$('#gMsg').innerHTML='';
  try{const lic=await verifyCode(c);if(!lic){$('#gMsg').innerHTML='<p class="notice">코드를 확인하지 못했습니다. 받은 코드를 빠짐없이 그대로 붙여 넣었는지 확인해 주세요.</p>';return}
    S.license={...lic,at:new Date().toISOString()};await save('license');toast(`${lic.name} 님, 환영합니다`);location.hash='#settings';start()}catch(e){$('#gMsg').innerHTML=aiFail(e)}};
function backupNag(){const n=COLS.reduce((s,k)=>s+S[k].length,0);if(!n){status('');return}
  const last=S.lastBackup?new Date(S.lastBackup):null;const days=last?Math.floor((Date.now()-last)/864e5):null;
  if(days===null||days>=30)status(`기록이 이 휴대폰에만 있습니다. ${days===null?'아직 백업한 적이 없습니다.':days+'일 전에 마지막으로 백업했습니다.'} <a href="#settings" style="color:inherit;font-weight:700">설정 → 백업 파일 내보내기</a>로 보관해 두세요.`);else status('')}

/* ================= 탁우회 경기기록 가져오기 ================= */
const TW_WIN={s:'ace',r:'rcv',h:'rcv',t:'third',y:'drv',f:'drv',k:'drv',d:'drv',m:'fin',b:'blk',c:'etc',l:'luck',S:'oerr',R:'oerr',A:'oerr',E:'oerr'};
const TW_LOSS={S:'serr',R:'rerr',A:'atkx',E:'etc',l:'luckx',s:'rerr'};
function twParse(t){const a=t.indexOf('{'),b=t.lastIndexOf('}');if(a<0||b<a)return null;try{const d=JSON.parse(t.slice(a,b+1));return d&&d.app==='tw-export'&&Array.isArray(d.matches)?d:null}catch(e){return null}}
async function twImport(d){let add=0,upd=0;
  for(const x of d.matches){if(!x||!x.id||!Array.isArray(x.sets)||!x.sets.length)continue;const id='TW'+String(x.id).replace(/[^\w-]/g,'');const old=S.matches.find(m=>m.id===id);
    const games=x.sets.map(s=>String(s).split(':').map(Number)).filter(g=>g.length===2&&!isNaN(g[0])&&!isNaN(g[1])).map(([a,b])=>({me:a,opp:b}));if(!games.length)continue;const w=games.filter(g=>g.me>g.opp).length;
    const pts=[];Object.keys(x.points||{}).sort((a,b)=>a-b).forEach(k=>{const q=String(x.points[k]||''),wy=String((x.why||{})[k]||'');[...q].forEach((c,i)=>{const win=c==='W',code=wy[i]&&wy[i]!=='.'?wy[i]:'';pts.push({w:win,c:code?(win?TW_WIN[code]||'etc':TW_LOSS[code]||'oatk'):null,p:0,g:+k})})});
    const keepPts=old&&(old.points||[]).some(p=>p.p);const o=x.opp||{};
    const rec={...(old||{}),id,src:'tw',status:'done',kind:x.kind==='번외'?'번외':'리그',date:String(x.date||''),fmt:+x.fmt||5,firstServe:x.firstServe||'',
      opp:{...(old?.opp||{}),name:String(o.name||'상대'),cat:'동호회',div:o.div?+o.div:'',sex:o.sex||'',birth:o.birth||'',hand:o.hand||'',grip:o.grip||'',style:o.style||old?.opp?.style||'',rubber:o.rubber||old?.opp?.rubber||''},
      hc:x.hc&&x.hc.n?{to:x.hc.to==='me'?'me':'opp',n:+x.hc.n,note:'탁우회'}:{to:'',n:0,note:'핸디 없음'},games,result:w>games.length-w?'W':'L',points:keepPts?old.points:pts,
      memo:old?.memo||x.note||'',body:old?.body||[],createdAt:old?.createdAt||Date.now()};
    const i=S.matches.findIndex(m=>m.id===id);if(i>=0){S.matches[i]=rec;upd++}else{S.matches.push(rec);add++}}
  await save('matches');
  if(d.me&&d.me.div&&!S.profile.div){S.profile={...S.profile,cat:'동호회',div:String(d.me.div)};await save('profile');fillSettings()}
  S.twAt=new Date().toISOString();return {add,upd}}
function renderTw(){const n=S.matches.filter(m=>m.src==='tw').length;$('#twInfo').textContent=n?`가져온 탁우회 경기 ${n}개`:''}
$('#twGo').onclick=async()=>{const d=twParse($('#twText').value);if(!d){$('#twMsg').innerHTML='<p class="notice">탁우회 경기기록에서 복사한 내용이 아닙니다. 탁우회 앱의 분석 탭에서 "전형노트로 보내기 → 복사"를 누른 뒤 붙여 넣어 주세요.</p>';return}
  $('#twGo').disabled=true;try{const r=await twImport(d);$('#twText').value='';$('#twMsg').innerHTML=`<p class="ok">${esc(d.who||'')} 님의 탁우회 기록을 가져왔습니다 · 새 경기 ${r.add}개, 갱신 ${r.upd}개</p>`;renderAll()}catch(e){$('#twMsg').innerHTML=`<p class="notice">가져오지 못했습니다: ${esc(e.message||e)}</p>`}$('#twGo').disabled=false};

/* ================= 장비 고르기 공통 ================= */
function racketOpts(sel){const cur=$(sel).value;const G=S.gear.filter(g=>g.state==='사용 중'||g.state==='보유');
  $(sel).innerHTML='<option value="">선택 안 함</option>'+G.map(g=>`<option value="${esc(g.id)}">${esc(g.name)}${g.state==='사용 중'?' · 사용 중':''}</option>`).join('');
  if(cur&&G.some(g=>g.id===cur))$(sel).value=cur;else{const u=G.find(g=>g.state==='사용 중'&&g.kind!=='러버'&&g.kind!=='신발·기타');if(u)$(sel).value=u.id}}
const racketName=id=>S.gear.find(g=>g.id===id)?.name||'';

/* ================= 경기 기록 ================= */
const WINC={ace:'서브 득점',rcv:'리시브 공격 득점',third:'3구 공격 득점',drv:'랠리 드라이브 득점',fin:'결정구(스매시) 득점',blk:'블록·카운터 득점',flick:'짧은 공 플릭',oerr:'상대 범실',luck:'엣지·네트 득점',etc:'기타 득점'};
const LOSSC={serr:'서브 범실',rerr:'리시브 범실',rlen:'리시브 길이 판단 미스',atkx:'공격 범실',conx:'연결·블록 범실',oatk:'상대 공격 허용',rec:'복귀 지연·풋워크',rally:'랠리 밀림',luckx:'엣지·네트 실점',etc:'기타 실점'};
const lossLabel=k=>/^w\d$/.test(k)?`약점${CIRC[+k[1]-1]} ${weakNames()[+k[1]-1]||''}`:LOSSC[k]||k;
const winLabel=k=>WINC[k]||k;
const BODY=['이상 없음','어깨','팔꿈치','손목','허리','무릎','발목·발'];
let mKind='리그',mFmt=5,mServe='me',mFilter='all',mOpen=null,mDel=null,mCur=null,mTag=null,mCancel=false;
$('#mDate').value=today();
const mDone=()=>S.matches.filter(m=>m.status==='done');
function priorOpps(){const seen=new Map();S.matches.slice().sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)).forEach(m=>{const o=m.opp||{};if(o.name&&!seen.has(o.name))seen.set(o.name,o)});return seen}
function mOppSel(){const v=$('#mOpp').value;if(v.startsWith('p:'))return {...priorOpps().get(v.slice(2))};
  return {name:val('mnName'),cat:val('mnCat')||'동호회',div:val('mnDiv'),sex:val('mnSex'),hand:val('mnHand'),grip:val('mnGrip'),birth:val('mnBirth')}}
function mBuildOpp(){const P=priorOpps();const cur=$('#mOpp').value;
  $('#mOpp').innerHTML='<option value="">+ 새 상대 직접 입력</option>'+(P.size?`<optgroup label="전에 만난 상대">${[...P.values()].sort((a,b)=>a.name.localeCompare(b.name,'ko')).map(o=>`<option value="p:${esc(o.name)}">${esc(o.name)}${o.div?' · '+divLabel(o):''}${o.sex?' · '+o.sex:''}</option>`).join('')}</optgroup>`:'');
  if([...$('#mOpp').options].some(o=>o.value===cur))$('#mOpp').value=cur}
function hcFor(o){const myDiv=+S.profile.div;if(!o||!o.div||!myDiv||catOf(o)!==catOf(S.profile))return null;const dv=Math.max(-5,Math.min(5,(+o.div)-myDiv));
  const ms=S.profile.sex;const gv=(ms&&o.sex&&ms!==o.sex)?(o.sex==='여'?1:-1):0;const h=dv+gv;
  const note=[dv?`부수 차 ${Math.abs(dv)} → ${dv>0?'상대':'나'}`:'',gv?`여성 1 → ${gv>0?'상대':'나'}`:''].filter(Boolean).join(' · ')||'같은 부수';
  return h?{to:h>0?'opp':'me',n:Math.abs(h),note}:{to:'',n:0,note}}
const hcLabel=h=>h&&h.n?`${h.to==='me'?'내가':'상대가'} +${h.n} 받음`:'핸디 없음';
function mHcOptions(){const auto=hcFor(mOppSel());const def=(mKind==='리그'||mKind==='번외')&&auto?'auto':'none';const cur=$('#mHc').dataset.user?$('#mHc').value:def;
  $('#mHc').innerHTML=(auto?`<option value="auto">부수 차 자동: ${hcLabel(auto)}</option>`:'')+'<option value="none">핸디 없음</option>'+[1,2,3,4,5,6,7].map(n=>`<option value="me${n}">내가 +${n} 받음</option>`).join('')+[1,2,3,4,5,6,7].map(n=>`<option value="opp${n}">상대가 +${n} 받음</option>`).join('');
  $('#mHc').value=[...$('#mHc').options].some(x=>x.value===cur)?cur:def;mHcNote()}
function mHcVal(){const v=$('#mHc').value;if(v==='auto'){const a=hcFor(mOppSel());if(a)return {...a,mode:'auto'}}if(v==='none'||!v)return {to:'',n:0,note:'핸디 없음',mode:'none'};const m=/^(me|opp)(\d)$/.exec(v);return {to:m[1],n:+m[2],note:'직접 지정',mode:'manual'}}
function mHcNote(){const h=mHcVal();$('#mHcNote').textContent=h.n?`게임마다 ${h.to==='me'?h.n+' : 0':'0 : '+h.n}에서 시작합니다. (${h.note})`:(S.profile.div?'게임마다 0 : 0에서 시작합니다. 클럽 규칙과 다르면 직접 고르세요.':'게임마다 0 : 0에서 시작합니다. 설정에 내 부수를 적으면 부수 차 핸디를 자동으로 계산합니다.')}
function mProfile(){const v=$('#mOpp').value;$('#mNew').hidden=!!v;
  if(!v){$('#mProfile').innerHTML='';$('#mHc').dataset.user='';mHcOptions();return}
  const o=mOppSel();$('#mProfile').innerHTML=`<div class="box"><b>${esc(o.name)}</b><div>${[o.sex,o.birth&&o.birth+'년생',divLabel(o),o.hand,o.grip,o.style,o.rubber].filter(Boolean).map(esc).join(' · ')||'<span class="muted">상세 정보 없음</span>'}</div><div class="muted">상대 전적: ${esc(h2h(o.name))}</div></div>`;
  $('#mStyle').value=o.style||'';$('#mRub').value=o.rubber||'';$('#mHc').dataset.user='';mHcOptions()}
function h2h(name){const M=mDone().filter(m=>m.opp?.name===name&&m.result);if(!M.length)return '아직 맞대결 기록이 없습니다';const w=M.filter(m=>m.result==='W').length;const g=M.reduce((s,m)=>[s[0]+m.games.filter(x=>x.me>x.opp).length,s[1]+m.games.filter(x=>x.opp>x.me).length],[0,0]);return `${w}승 ${M.length-w}패 (게임 ${g[0]}:${g[1]})`}
$('#mOpp').addEventListener('change',mProfile);
['mnCat','mnDiv','mnSex'].forEach(id=>$('#'+id).addEventListener('change',()=>{$('#mHc').dataset.user='';mHcOptions()}));
$('#mHc').addEventListener('change',()=>{$('#mHc').dataset.user='1';mHcNote()});
segPick('#mKind',v=>{mKind=v;$('#mHc').dataset.user='';mHcOptions()});
segPick('#mFmt',v=>mFmt=+v);segPick('#mServe',v=>mServe=v);
segPick('#mFilter',v=>{mFilter=v;renderMList()});
$('#mStart').onclick=()=>{const o=mOppSel();if(!o.name){$('#mMsg').innerHTML='<p class="notice">상대를 고르거나 이름을 적어 주세요.</p>';return}
  if(S.matches.some(m=>m.status==='live')){$('#mMsg').innerHTML='<p class="notice">진행 중인 경기가 있습니다. 먼저 끝내거나 취소해 주세요.</p>';return}
  const opp={name:o.name,sex:o.sex||'',birth:o.birth||'',cat:catOf(o),div:o.div?+o.div:'',hand:o.hand||'',grip:o.grip||'',style:val('mStyle'),rubber:val('mRub')};
  mCur={id:'M'+uid(),status:'live',kind:mKind,date:val('mDate')||today(),fmt:mFmt,firstServe:mServe,opp,hc:mHcVal(),racket:racketName($('#mRacket').value),points:[],memo:'',body:[],createdAt:Date.now()};
  $('#mMsg').innerHTML='';mTag=null;upsert('matches',mCur);['mnName','mnBirth'].forEach(i=>$('#'+i).value='');renderMatch();window.scrollTo(0,0)};
const hcStart=m=>{const h=m.hc||{};return h.n?(h.to==='me'?[h.n,0]:[0,h.n]):[0,0]};
const gDone=(a,b)=>Math.max(a,b)>=11&&Math.abs(a-b)>=2;
function mReplay(m){const [h0,h1]=hcStart(m);const games=[];let a=h0,b=h1;const need=Math.ceil((m.fmt||5)/2);let wm=0,wo=0;
  for(const p of m.points||[]){if(wm>=need||wo>=need)break;if(p.w)a++;else b++;if(gDone(a,b)){games.push({me:a,opp:b});if(a>b)wm++;else wo++;a=h0;b=h1}}
  return {games,cur:{me:a,opp:b},wm,wo,over:wm>=need||wo>=need,gi:games.length,need,h0,h1}}
/* 서브권: 첫 서브는 고른 사람. 점수판 점수(핸디 포함) 합이 짝수가 될 때마다 교대, 10:10부터 1점마다, 게임마다 첫 서버 교대 */
function mServer(m,st){const first=st.gi%2===0?m.firstServe:(m.firstServe==='me'?'opp':'me');const A=st.cur.me,B=st.cur.opp,n=A+B,base=Math.floor((st.h0+st.h1)/2);
  let k=(A>=10&&B>=10)?(10-base+(n-20)):(Math.floor(n/2)-base);k=((k%2)+2)%2;return k===0?first:(first==='me'?'opp':'me')}
function renderMatch(){mBuildOpp();racketOpts('#mRacket');if(!$('#mHc').options.length)mHcOptions();
  mCur=S.matches.find(m=>m.status==='live')||null;$('#mSetup').hidden=!!mCur;$('#mLive').hidden=!mCur;$('#mNew').hidden=!!$('#mOpp').value;
  if(mCur)renderLive();renderMList()}
function renderLive(){const m=mCur,st=mReplay(m),me=S.profile.name||'나',sv=st.over?null:mServer(m,st);
  const chips=Array.from({length:m.fmt},(_,i)=>{const g=st.games[i];return g?`<div class="gchip ${g.me>g.opp?'gw':'gl'}"><b>${i+1}G</b>${g.me}:${g.opp}</div>`:i===st.gi&&!st.over?`<div class="gchip gnow"><b>${i+1}G</b>${st.cur.me}:${st.cur.opp}</div>`:`<div class="gchip gnone"><b>${i+1}G</b>-</div>`}).join('');
  const last=m.points[m.points.length-1];const tagIdx=mTag!=null?mTag:null;const tp=tagIdx!=null?m.points[tagIdx]:null;
  const causeBox=tp?`<div class="card"><div class="row between"><b>${tagIdx+1}번째 포인트 · ${tp.w?'<span class="tw">득점</span>':'<span class="tl">실점</span>'} 원인 (선택)</b><button class="btn ghost small" type="button" data-mt="close">닫기</button></div>
    <div class="causes ${tp.w?'win':'loss'}">${Object.entries(tp.w?WINC:{...Object.fromEntries(weakNames().map((t,i)=>['w'+(i+1),`약점${CIRC[i]} ${t}`])),...LOSSC}).map(([k,l])=>`<button type="button" data-mc="${k}" class="${tp.c===k?'on':''}">${esc(l)}</button>`).join('')}</div>
    <span class="lbl">득점 패턴 (그 랠리가 어느 패턴이었나)</span><div class="causes">${patNames().map((t,i)=>`<button type="button" data-mp="${i+1}" class="${tp.p===i+1?'on':''}">${i+1}순위 ${esc(t)}</button>`).join('')}</div></div>`:'';
  const log=m.points.map((p,i)=>({p,i})).reverse().slice(0,40).map(({p,i})=>`<div><span class="n">${i+1}</span><span class="${p.w?'tw':'tl'}">${p.w?'득점':'실점'}</span>${p.c?`<span>${esc(p.w?winLabel(p.c):lossLabel(p.c))}</span>`:''}${p.p?`<span class="pill">${p.p}순위</span>`:''}<button class="btn ghost small" type="button" data-mtag="${i}">원인</button></div>`).join('');
  $('#mLive').innerHTML=`<div class="col">
   <div class="mboard"><div class="mmeta"><span>${esc(m.kind)} · ${dLabel(m.date)} · ${m.fmt===1?'단판':m.fmt+'전 '+st.need+'선승'}</span><span>${esc(hcLabel(m.hc))}</span></div>
    <div class="gchips" style="grid-template-columns:repeat(${m.fmt},1fr)">${chips}</div>
    <div class="halves"><div class="side"><div class="who"><span class="dot ${sv==='me'?'on':''}"></span>${esc(me)}</div><div class="pts">${st.cur.me}</div><div>${st.wm}</div></div><div class="mid"></div><div class="side"><div class="who"><span class="dot ${sv==='opp'?'on':''}"></span>${esc(m.opp.name)}</div><div class="pts">${st.cur.opp}</div><div>${st.wo}</div></div></div>
    ${sv?`<div class="mmeta" style="justify-content:center">서브: ${sv==='me'?esc(me):esc(m.opp.name)}</div>`:''}</div>
   ${st.over?`<div class="card"><h2>${st.wm>st.wo?'<span class="tw">승리</span>':'<span class="tl">패배</span>'} ${st.wm}:${st.wo}</h2>
      <div class="field"><label class="lbl" for="mMemo">경기 메모 (선택)</label><textarea id="mMemo" style="min-height:80px" placeholder="예: 상대 짧은 하회전 서브에 계속 띄워 줌. 3게임부터 백 쪽 길게 넣어서 이김.">${esc(m.memo||'')}</textarea></div>
      <div class="field"><span class="lbl">몸 상태</span><div class="checks" id="mBody">${BODY.map(b=>`<label><input type="checkbox" value="${b}" ${(m.body||[]).includes(b)?'checked':''}> ${b}</label>`).join('')}</div></div>
      <div class="row"><button class="btn" type="button" id="mFinish">경기 저장</button><button class="btn ghost" type="button" data-mundo>마지막 포인트 되돌리기</button></div></div>`
    :`<div class="bigbtns"><button class="w" type="button" data-mpt="1">득점</button><button class="l" type="button" data-mpt="0">실점</button></div>
      <div class="row"><button class="btn ghost small" type="button" data-mundo ${m.points.length?'':'disabled'}>되돌리기</button>${last&&mTag==null?`<button class="btn ghost small" type="button" data-mtag="${m.points.length-1}">방금 포인트 원인 고르기</button>`:''}</div>`}
   ${causeBox}
   <div class="card"><div class="row between"><h3>포인트 기록 ${m.points.length}</h3><span class="row">${mCancel?`<span class="confirm">이 경기 기록을 지웁니다.<button class="btn small" type="button" data-mcancelok>지우기</button><button class="btn ghost small" type="button" data-mcancelno>취소</button></span>`:`<button class="btn ghost small" type="button" data-mcancel>경기 취소</button>`}</span></div><div class="mlog">${log||'<span class="muted">아직 없음</span>'}</div></div></div>`}
$('#mLive').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||!mCur)return;const m=mCur;
  if(b.dataset.mpt){const st=mReplay(m);if(st.over)return;m.points.push({w:b.dataset.mpt==='1',c:null,p:0});mTag=null;await upsert('matches',m);if(navigator.vibrate)try{navigator.vibrate(15)}catch(x){}renderLive()}
  else if('mundo' in b.dataset){m.points.pop();mTag=null;await upsert('matches',m);renderLive()}
  else if(b.dataset.mtag){mTag=+b.dataset.mtag;renderLive()}
  else if(b.dataset.mt==='close'){mTag=null;renderLive()}
  else if(b.dataset.mc&&mTag!=null){const p=m.points[mTag];p.c=p.c===b.dataset.mc?null:b.dataset.mc;await upsert('matches',m);renderLive()}
  else if(b.dataset.mp&&mTag!=null){const p=m.points[mTag];p.p=p.p===+b.dataset.mp?0:+b.dataset.mp;await upsert('matches',m);renderLive()}
  else if('mcancel' in b.dataset){mCancel=true;renderLive()}else if('mcancelno' in b.dataset){mCancel=false;renderLive()}
  else if('mcancelok' in b.dataset){mCancel=false;await removeRec('matches',m.id);mCur=null;toast('경기를 지웠습니다');renderMatch()}
  else if(b.id==='mFinish'){const st=mReplay(m);m.status='done';m.result=st.wm>st.wo?'W':'L';m.games=st.games;m.memo=val('mMemo');m.body=$$('#mBody input:checked').map(x=>x.value);m.doneAt=Date.now();await upsert('matches',m);mCur=null;mTag=null;toast('경기를 저장했습니다');renderAll()}});
function mAgg(m){const P=m.points||[];const win={},loss={},pat={1:{t:0,w:0},2:{t:0,w:0},3:{t:0,w:0}};
  P.forEach(p=>{if(p.c){if(p.w)win[p.c]=(win[p.c]||0)+1;else loss[p.c]=(loss[p.c]||0)+1}if(p.p){pat[p.p].t++;if(p.w)pat[p.p].w++}});return {win,loss,pat,tagged:P.filter(p=>p.c||p.p).length}}
function renderMList(){let M=mDone().slice().sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:(b.createdAt||0)-(a.createdAt||0));
  if(mFilter==='리그')M=M.filter(m=>m.kind==='리그');else if(mFilter==='etc')M=M.filter(m=>m.kind!=='리그');
  const w=M.filter(m=>m.result==='W').length;$('#mCount').textContent=M.length?`${M.length}경기 ${w}승 ${M.length-w}패`:'';
  if(!M.length){$('#mList').innerHTML='<p class="empty">아직 저장한 경기가 없습니다.</p>';return}
  $('#mList').innerHTML=M.map(m=>{const o=mOpen===m.id,a=mAgg(m);const sc=`${m.games.filter(g=>g.me>g.opp).length}:${m.games.filter(g=>g.opp>g.me).length}`;
    return `<div class="item"><button class="ihead" type="button" data-mo="${m.id}"><span><b>${dLabel(m.date)} ${esc(m.opp.name)}</b> <span class="muted">${esc(m.kind)}${m.opp.div?' · '+divLabel(m.opp):''}</span></span><span class="pill ${m.result==='W'?'w':'l'}">${m.result==='W'?'승':'패'} ${sc}</span></button>
    ${o?`<div class="muted">${m.games.map((g,i)=>`${i+1}G ${g.me}:${g.opp}`).join(' · ')} · ${esc(hcLabel(m.hc))}${m.racket?' · 라켓 '+esc(m.racket):''}</div>
     <div class="muted">상대: ${[m.opp.sex,m.opp.birth&&m.opp.birth+'년생',m.opp.hand,m.opp.grip,m.opp.style,m.opp.rubber].filter(Boolean).map(esc).join(' · ')||'정보 없음'}</div>
     ${a.tagged?`<div class="grid2"><div class="box"><h4>득점 원인</h4>${Object.entries(a.win).map(([k,c])=>`<div class="row between"><span>${esc(winLabel(k))}</span><b>${c}</b></div>`).join('')||'—'}</div><div class="box"><h4>실점 원인</h4>${Object.entries(a.loss).map(([k,c])=>`<div class="row between"><span>${esc(lossLabel(k))}</span><b>${c}</b></div>`).join('')||'—'}</div></div><div class="muted">${[1,2,3].map(n=>`${n}순위 ${a.pat[n].t}회 중 ${a.pat[n].w}득점`).join(' · ')}</div>`:''}
     ${m.memo?`<div class="prose">${esc(m.memo)}</div>`:''}${(m.body||[]).length?`<div class="muted">몸: ${esc(m.body.join(', '))}</div>`:''}
     <div class="row">${shareBtns('match',m.id)}<button class="btn ghost small" type="button" data-xedit="matches|${m.id}">고치기</button><button class="btn ghost small" type="button" data-mdel="${m.id}">삭제</button>${mDel===m.id?`<span class="confirm">이 경기를 지웁니다.<button class="btn small" type="button" data-mdelok="${m.id}">삭제 확인</button><button class="btn ghost small" type="button" data-mdelno>취소</button></span>`:''}</div>`:''}</div>`}).join('')}
$('#mList').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.mo){mOpen=mOpen===b.dataset.mo?null:b.dataset.mo;mDel=null;renderMList()}else if(b.dataset.mdel){mDel=b.dataset.mdel;renderMList()}
  else if('mdelno' in b.dataset){mDel=null;renderMList()}else if(b.dataset.mdelok){await removeRec('matches',b.dataset.mdelok);mDel=null;toast('지웠습니다');renderAll()}});

/* ================= 승급 성장 상태 ================= */
const lvDiff=(o,t)=>!o?.div||!t||catOf(o)!==catOf(t)?null:(+o.div)-(+t.div);
function growth(){const p=S.profile;if(!p.div)return null;const cur={cat:catOf(p),div:+p.div},nx=nextLevel();if(!nx)return null;
  const parts=[],from=daysAgo(56);const M=mDone().filter(m=>m.result&&m.date>=from);let sc=0,n=0;
  M.forEach(m=>{const dT=lvDiff(m.opp,nx),dC=lvDiff(m.opp,cur);if(dT==null&&dC==null)return;n++;const win=m.result==='W',gw=m.games.filter(g=>g.me>g.opp).length;
    if(dT!=null&&dT<=0)sc+=win?1:(gw?0.3:0);else if(dC!=null&&dC<=0)sc+=win?0.7:(gw?0.15:0);else sc+=win?0.35:0});
  if(n){const perf=sc/n;parts.push({k:'경기력',w:40,v:Math.min(1,perf/0.6)*Math.min(1,n/6),d:`최근 8주 ${divLabel(cur)}·${divLabel(nx)} 기준으로 볼 수 있는 경기 ${n}개, 성과 지수 ${Math.round(perf*100)}${n<6?' · 경기 6개부터 온전히 반영':''}`})}
  else parts.push({k:'경기력',w:40,v:0,d:`최근 8주 ${catOf(cur)} 부수를 아는 상대와의 경기가 없습니다`});
  const a=stats(from,'').agg;
  if(a.games&&[1,2,3].some(k=>a.pat[k].t)){const lv=[1,2,3].map(k=>applyLv(a.pat[k],a.games));parts.push({k:'패턴 재현성',w:30,v:lv.reduce((s,x)=>s+(x==='재현'?1:x==='시도'?0.4:0),0)/3,d:'득점 패턴 '+lv.map((x,i)=>`${i+1}순위 ${x}`).join(' · ')})}
  else{const J=S.lessons.filter(l=>l.date>=from&&l.journal?.apply&&l.journal.apply!=='미실시');parts.push(J.length?{k:'패턴 재현성',w:30,v:J.reduce((s,l)=>s+(l.journal.apply==='재현'?1:l.journal.apply==='시도'?0.5:0),0)/J.length,d:`일지 적용 수준 ${J.length}회 평균 · 경기에서 패턴을 고르면 더 정확합니다`}:{k:'패턴 재현성',w:30,v:0,d:'경기 패턴 기록이나 일지 적용 수준이 아직 없습니다'})}
  const L=S.lessons.filter(l=>l.date>=daysAgo(28)).length;parts.push({k:'훈련 꾸준함',w:15,v:Math.min(1,L/8),d:`최근 4주 레슨·연습 ${L}회 · 8회면 만점`});
  const pr=S.progress,ps=pr?.text&&ldate(pr.at)>=daysAgo(21)?parseScores(pr.text):null;
  if(ps&&!isNaN(+ps.promo))parts.push({k:'AI 평가',w:15,v:Math.max(0,Math.min(100,+ps.promo))/100,d:`${fmtAt(pr.at)} AI 진척 평가의 승급 준비도 ${ps.promo}%`});
  const W=parts.reduce((s,x)=>s+x.w,0);return {cur,nx,pct:Math.round(parts.reduce((s,x)=>s+x.w*x.v,0)/W*100),parts,W,n,L}}
function renderGrowth(){const g=growth(),el=$('#grow'),card=$('#growCard');
  if(!g){el.hidden=true;card.innerHTML=`<h2>승급 성장 상태</h2><p class="muted">설정에서 <b>현재 부수</b>를 고르면 다음 부수까지의 성장 상태가 맨 위에 막대로 표시됩니다.</p>`;return}
  el.hidden=false;el.innerHTML=`<span class="gl"><span><b>${esc(divLabel(g.cur))}</b> → <b>${esc(divLabel(g.nx))}</b></span><span class="gp">${g.pct}%</span></span><span class="trk" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${g.pct}" aria-label="다음 부수 성장 상태"><i style="width:${g.pct}%"></i></span><span class="gs">경기 ${g.n} · 레슨·연습 ${g.L} · 눌러서 근거 보기</span>`;
  card.innerHTML=`<div class="row between"><h2>승급 성장 상태</h2><span class="pill r">${g.pct}%</span></div><p class="muted">${esc(divLabel(g.cur))}에서 ${esc(divLabel(g.nx))}로 가는 준비 정도입니다. 레슨·연습·경기 기록이 쌓일수록 바뀝니다. 승급 판단의 기준은 새 기술이 아니라 배운 기술의 경기 재현성입니다.</p>
   ${g.parts.map(x=>`<div class="col" style="gap:4px"><div class="row between"><b>${esc(x.k)}</b><span class="muted">${Math.round(x.v*100)}점 × 비중 ${Math.round(x.w/g.W*100)}%</span></div><div class="bar" style="width:100%"><i style="width:${Math.round(x.v*100)}%"></i></div><span class="muted">${esc(x.d)}</span></div>`).join('')}
   <p class="muted">경기력은 다음 부수(또는 더 강한) 상대에게 이기면 가장 크게 오르고, 지더라도 게임을 따내면 조금 오릅니다. 다른 구분(동호회·지역·오픈)의 상대는 계산에 넣지 않습니다.</p>`}

/* ================= 진척 ================= */
let pKind='all';segPick('#pKind',v=>{pKind=v;renderProgress()});
const ageBand=b=>{if(!/^\d{4}$/.test(String(b||'')))return '모름';const y=+b;return y<=1959?'1959년생 이전':y<=1969?'1960년대생':y<=1979?'1970년대생':y<=1989?'1980년대생':'1990년대생 이후'};
function stats(from,to,kind){const M=mDone().filter(m=>m.result&&(!from||m.date>=from)&&(!to||m.date<=to)&&(!kind||kind==='all'||m.kind===kind)).sort((a,b)=>a.date<b.date?-1:1);
  let w=0,sw=0,sl=0,close=0,closeW=0,last=0,lastW=0;const by={div:{},sex:{},hand:{},grip:{},style:{},rubber:{},age:{},date:{}};
  for(const m of M){const win=m.result==='W';if(win)w++;for(const g of m.games){if(g.me>g.opp)sw++;else sl++;if(Math.abs(g.me-g.opp)<=2){close++;if(g.me>g.opp)closeW++}}
    if(m.fmt>1&&m.games.length===m.fmt){last++;if(win)lastW++}
    const add=(o,k)=>{o[k]=o[k]||{n:0,w:0,sw:0,sl:0};o[k].n++;if(win)o[k].w++;m.games.forEach(g=>g.me>g.opp?o[k].sw++:o[k].sl++)};
    add(by.div,m.opp.div?divLabel(m.opp):'부수 모름');add(by.sex,m.opp.sex||'모름');add(by.hand,m.opp.hand||'모름');add(by.grip,m.opp.grip||'모름');add(by.style,m.opp.style||'모름');add(by.rubber,m.opp.rubber||'모름');add(by.age,ageBand(m.opp.birth));add(by.date,m.date)}
  const agg={win:{},loss:{},pat:{1:{t:0,w:0},2:{t:0,w:0},3:{t:0,w:0}},games:0,tagged:0};
  M.forEach(m=>{const a=mAgg(m);if(!a.tagged)return;agg.games++;agg.tagged+=a.tagged;for(const k in a.win)agg.win[k]=(agg.win[k]||0)+a.win[k];for(const k in a.loss)agg.loss[k]=(agg.loss[k]||0)+a.loss[k];for(const n of [1,2,3]){agg.pat[n].t+=a.pat[n].t;agg.pat[n].w+=a.pat[n].w}});
  return {M,n:M.length,w,sw,sl,close,closeW,last,lastW,by,agg}}
const applyLv=(p,games)=>!p.t?'미적용':games&&p.w/games>=2?'재현':'시도';
function renderProgress(){const steps=roadSteps();$('#road').innerHTML=steps.length?steps.map((s,i)=>`<span class="${i===0?'now':''}">${esc(s)}</span>`).join(''):'<span>설정에서 승급 단계를 적으면 여기에 표시됩니다</span>';
  const t=stats('','',pKind);
  if(!t.n){$('#kpis').innerHTML='';$('#kpiNote').textContent='아직 저장한 경기가 없습니다. 경기 탭에서 기록하면 여기에 모입니다.';['#byDiv','#byType','#trend','#patBox','#weakBox'].forEach(s=>$(s).innerHTML='');renderProgOut();return}
  $('#kpis').innerHTML=[[`${t.w}승 ${t.n-t.w}패`,`${t.n}경기 · 승률 ${pct(t.w,t.n)}%`],[`${pct(t.sw,t.sw+t.sl)}%`,`게임 득실 ${t.sw}:${t.sl}`],[`${t.closeW}/${t.close}`,'2점 차 이내 게임 승'],[`${t.lastW}/${t.last}`,'마지막 게임까지 간 경기 승']].map(([b,s])=>`<div class="kpi"><b>${b}</b><span>${s}</span></div>`).join('');
  $('#kpiNote').textContent=`${dLabel(t.M[0].date)} ~ ${dLabel(t.M[t.n-1].date)}. 핸디가 적용된 점수 그대로입니다.`;
  const divRows=Object.entries(t.by.div).sort((a,b)=>divKey(a[0])-divKey(b[0]));
  $('#byDiv').innerHTML=`<table><tr><th>상대</th><th>경기</th><th>승</th><th>승률</th><th>게임</th></tr>${divRows.map(([d,o])=>`<tr><td class="t"><b>${esc(d)}</b></td><td>${o.n}</td><td>${o.w}</td><td><div class="row" style="justify-content:flex-end;flex-wrap:nowrap"><span>${pct(o.w,o.n)}%</span><div class="bar"><i style="width:${pct(o.w,o.n)}%"></i></div></div></td><td>${o.sw}:${o.sl}</td></tr>`).join('')}</table>`;
  const tr=(lab,o)=>`<tr><td class="t" colspan="5" style="padding-top:12px;font-weight:700;color:var(--muted);font-size:12px">${lab}</td></tr>`+Object.entries(o).sort((a,b)=>b[1].n-a[1].n).map(([k,v])=>`<tr><td class="t">${esc(k)}</td><td>${v.n}</td><td>${v.w}</td><td>${pct(v.w,v.n)}%</td><td>${v.sw}:${v.sl}</td></tr>`).join('');
  $('#byType').innerHTML=`<table><tr><th>상대</th><th>경기</th><th>승</th><th>승률</th><th>게임</th></tr>${tr('성별',t.by.sex)}${tr('주사용손',t.by.hand)}${tr('그립',t.by.grip)}${tr('전형',t.by.style)}${tr('러버',t.by.rubber)}${tr('연령대',t.by.age)}</table>`;
  drawTrend(t);
  const a=t.agg;if(!a.games){$('#patBox').innerHTML='<p class="empty">원인까지 기록한 경기가 아직 없습니다.</p>';$('#weakBox').innerHTML=''}
  else{$('#patBox').innerHTML=`<p class="muted">원인 기록 ${a.games}경기 · ${a.tagged}포인트</p><div class="tbl"><table><tr><th>패턴</th><th>실행</th><th>득점</th><th>득점률</th><th>적용 수준</th></tr>${[1,2,3].map(n=>{const p=a.pat[n],lv=applyLv(p,a.games);return `<tr><td class="t">${n}순위 ${esc(patNames()[n-1])}</td><td>${p.t}</td><td>${p.w}</td><td>${p.t?pct(p.w,p.t)+'%':'—'}</td><td class="t"><span class="pill ${lv==='재현'?'w':lv==='시도'?'':'l'}">${lv}</span></td></tr>`}).join('')}</table></div><p class="muted">경기당 득점 2회 이상이면 재현, 실행만 있으면 시도로 표시합니다.</p>`;
    const top=Object.entries(a.loss).sort((x,y)=>y[1]-x[1]).slice(0,3);
    $('#weakBox').innerHTML=`<div class="grid2"><div class="box"><h4>약점 기록 횟수</h4>${weakNames().map((w,i)=>`<div class="row between"><span>${CIRC[i]} ${esc(w)}</span><b>${a.loss['w'+(i+1)]||0}</b></div>`).join('')||'<span class="muted">설정에서 약점을 적으면 집계됩니다</span>'}</div><div class="box"><h4>실점 원인 Top 3</h4>${top.map(([k,c])=>`<div class="row between"><span>${esc(lossLabel(k))}</span><b>${c}</b></div>`).join('')||'—'}</div></div>`}
  renderProgOut()}
function drawTrend(t){const ds=Object.keys(t.by.date).sort().slice(-12);if(!ds.length){$('#trend').innerHTML='';return}
  const W=640,H=200,L=40,R=12,T=16,B=36,cw=(W-L-R)/ds.length,bw=Math.min(46,cw*.5),y=v=>T+(H-T-B)*(1-v/100);let g='';
  [0,50,100].forEach(v=>{g+=`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--rule)"/><text x="${L-6}" y="${y(v)+4}" text-anchor="end" font-size="11" fill="var(--muted)">${v}%</text>`});
  ds.forEach((d,i)=>{const o=t.by.date[d],wr=pct(o.w,o.n),gr=pct(o.sw,o.sw+o.sl),cx=L+cw*i+cw/2;
    g+=`<rect x="${cx-bw/2}" y="${y(wr)}" width="${bw}" height="${y(0)-y(wr)}" fill="var(--red)" rx="3"/><circle cx="${cx}" cy="${y(gr)}" r="4" fill="var(--fg)"/><text x="${cx}" y="${y(wr)-6}" text-anchor="middle" font-size="11" fill="var(--fg)">${o.w}-${o.n-o.w}</text><text x="${cx}" y="${H-14}" text-anchor="middle" font-size="11" fill="var(--muted)">${dLabel(d)}</text>`});
  $('#trend').innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="경기일별 승률">${g}</svg>`}
function lessonSummary(days=21){const f=daysAgo(days);const L=S.lessons.filter(l=>l.date>=f).sort((a,b)=>a.date<b.date?-1:1);
  if(!L.length)return `[레슨·연습 일지] 최근 ${days}일 기록 없음. 일지에 기대는 판단은 하지 말고 그렇다고 밝힐 것.`;
  return `[레슨·연습 일지 · 최근 ${days}일 ${L.length}회]\n`+L.map(lessonText).join('\n')}
const cut=(s,n)=>String(s||'').replace(/\s+/g,' ').slice(0,n);
function lessonText(l){const j=l.journal;const head=`${l.date} ${l.type==='practice'?'연습':'레슨'}${l.round?' '+l.round+'회차':''} ${l.kind||''}${l.cond?' · 컨디션 '+l.cond:''}${l.condNote?' ('+l.condNote+')':''}${l.racket?' · 라켓 '+l.racket:''}`;
  if(!j)return `${head}\n  메모: ${cut(l.memo,500)}`;
  return [head,`  교정어: ${(j.cues||[]).join(' / ')} · 적용 수준: ${j.apply||''}`,j.goal&&`  목표: ${cut(j.goal,150)}`,(j.trainings||[]).length&&`  훈련: ${j.trainings.map(t=>t.name+(t.result?'('+t.result+')':'')).join('; ')}`,j.good&&`  잘된 동작: ${cut(j.good,200)}`,j.fail&&`  실패·원인: ${cut(j.fail+' '+(j.failCause||''),220)}`,j.coach&&`  코치 피드백: ${cut(j.coach,200)}`,j.game&&`  연습게임: ${cut(j.game,150)}`,j.next&&`  다음 요청: ${cut(j.next,150)}`].filter(Boolean).join('\n')}
function statsText(t){const L=[`경기 ${t.n}개 ${t.w}승 ${t.n-t.w}패, 게임 ${t.sw}:${t.sl}, 2점차 이내 게임 ${t.closeW}/${t.close} 승, 풀게임 ${t.lastW}/${t.last} 승.`];
  const grp=(lab,o)=>Object.entries(o).forEach(([k,v])=>L.push(`상대 ${lab} ${k}: ${v.w}승 ${v.n-v.w}패, 게임 ${v.sw}:${v.sl}`));
  grp('부수',t.by.div);grp('성별',t.by.sex);grp('손',t.by.hand);grp('그립',t.by.grip);grp('전형',t.by.style);grp('러버',t.by.rubber);grp('연령대',t.by.age);
  const a=t.agg;L.push(`원인 기록 ${a.games}경기 ${a.tagged}포인트: `+[1,2,3].map(n=>`${n}순위(${patNames()[n-1]}) 실행 ${a.pat[n].t}·득점 ${a.pat[n].w}`).join(', '));
  L.push('득점 원인: '+(Object.entries(a.win).map(([k,c])=>winLabel(k)+' '+c).join(', ')||'없음'));L.push('실점 원인: '+(Object.entries(a.loss).map(([k,c])=>lossLabel(k)+' '+c).join(', ')||'없음'));
  t.M.forEach(m=>{if(m.memo||(m.body||[]).filter(b=>b!=='이상 없음').length)L.push(`${m.date} vs ${m.opp.name} 메모: ${m.memo||''}${(m.body||[]).length?' / 몸: '+m.body.join(', '):''}`)});return L.join('\n')}
const SCORE_FMT='맨 끝 줄에 반드시 이 형식으로 점수를 적는다: 점수| 서브·리시브 x/5 | 랠리 연결 x/5 | 결정력 x/5 | 승급 준비도 y%  (판단할 수 없으면 x 대신 - )';
function parseScores(t){const m=/점수\|\s*서브·리시브\s*([\d.\-]+)\/5\s*\|\s*랠리 연결\s*([\d.\-]+)\/5\s*\|\s*결정력\s*([\d.\-]+)\/5\s*\|\s*승급 준비도\s*([\d.\-]+)%/.exec(t||'');return m?{near:m[1],hold:m[2],fin:m[3],promo:m[4]}:null}
const stripScores=t=>String(t||'').replace(/\n?점수\|.*$/m,'').trim();
const scoreHTML=s=>s?`<div class="scores"><div class="score"><b>${esc(s.near)}/5</b><span>서브·리시브</span></div><div class="score"><b>${esc(s.hold)}/5</b><span>랠리 연결</span></div><div class="score"><b>${esc(s.fin)}/5</b><span>결정력</span></div><div class="score"><b>${esc(s.promo)}%</b><span>승급 준비도</span></div></div>`:'';
let progRun=false;
function renderProgOut(){const n=S.lessons.filter(l=>l.date>=daysAgo(21)).length;$('#progSrc').innerHTML=`평가 자료: 경기 ${mDone().length}개 · `+(n?`최근 3주 일지 ${n}회`:'<b style="color:var(--warn)">최근 일지 없음</b> (일지 탭에 기록하면 함께 봅니다)');
  if(progRun)return;const p=S.progress;if(!p?.text){$('#opBox').hidden=true;$('#progHist').innerHTML='';return}
  $('#progOut').innerHTML=`<p class="muted">${esc(fmtAt(p.at))} ${p.opinion?'의견 반영 재평가':'평가'}</p>${scoreHTML(parseScores(p.text))}${p.opinion?`<div class="box"><h4>반영한 내 의견</h4><div class="prose">${esc(p.opinion)}</div></div>`:''}<div class="prose">${esc(stripScores(p.text))}</div><div class="row">${shareBtns('progress','p',true)}<button class="btn ghost small" type="button" data-xedit="progress|">평가 고치기</button></div>`;
  $('#opBox').hidden=false;const H=(p.history||[]).slice().reverse();
  $('#progHist').innerHTML=H.length?`<details><summary class="muted" style="cursor:pointer">이전 평가 ${H.length}개 보기</summary><div class="col" style="margin-top:10px">${H.map(h=>`<div class="item"><p class="muted">${esc(fmtAt(h.at))}</p>${h.opinion?`<div class="box"><h4>그때 낸 의견</h4><div class="prose">${esc(h.opinion)}</div></div>`:''}<div class="prose">${esc(stripScores(h.text))}</div></div>`).join('')}</div></details>`:''}
async function saveProg(text,opinion){const p=S.progress;const history=p?.text?[...(p.history||[]),{text:p.text,at:p.at,opinion:p.opinion||''}].slice(-10):[];S.progress={text,at:new Date().toISOString(),opinion:opinion||'',history};await save('progress')}
const evalForm=`형식:\n0. 참고한 자료(경기 수, 일지 회수와 날짜) 한 줄\n1. 한 줄 총평\n2. 구역별 수행도: 서브·리시브(근접 선제) / 랠리 연결(버티기) / 결정력 각 5점 만점과 근거 한 줄. 데이터로 판단할 수 없으면 '판단 보류'.\n3. 득점 패턴 1·2·3순위 적용 수준(미적용·시도·재현)과 다음 목표\n4. 상대 부수·유형별로 드러난 과제\n5. 다음 단계 승급 준비도(0~100%)와 이유\n6. 다음 주 핵심 교정어 1~2개(짧은 감각어)와 집에서 할 섀도우 숙제 2개(나이에 맞는 횟수)\n7. 코치에게 드릴 요청 1문장(코치가 없으면 혼자 연습할 때 점검할 것)\n데이터에 없는 수치는 만들지 않는다. ${SCORE_FMT}`;
$('#progBtn').onclick=async()=>{if(needAI('#progOut'))return;if(!mDone().length&&!S.lessons.length){toast('평가할 경기나 일지가 아직 없습니다');return}
  progRun=true;$('#progBtn').disabled=true;$('#opBox').hidden=true;const out=$('#progOut');out.innerHTML='<div class="prose muted">평가 중…</div>';
  const prompt=`${COACH()}\n\n[경기 집계]\n${statsText(stats())}\n\n${lessonSummary()}\n\n이 자료만 근거로 주전형 진척 평가를 써라. 일지가 있으면 '레슨에서 교정한 것이 경기에서 재현되었는가'를 핵심 근거로 삼는다.\n${evalForm}`;
  try{const r=await ask(prompt,{onText:t=>out.innerHTML=`<div class="prose">${esc(t)}</div>`});progRun=false;await saveProg(r,'');toast('평가를 저장했습니다')}catch(e){progRun=false;out.innerHTML=aiFail(e)}
  $('#progBtn').disabled=false;renderProgOut()};
$('#opBtn').onclick=async()=>{const op=$('#opText').value.trim(),p=S.progress;if(!op){toast('의견을 적어 주세요');return}if(!p?.text||needAI('#progOut'))return;
  progRun=true;$('#opBtn').disabled=$('#progBtn').disabled=true;const out=$('#progOut');out.innerHTML='<div class="prose muted">의견을 반영해 다시 평가하는 중…</div>';
  const prompt=`${COACH()}\n\n[경기 집계]\n${statsText(stats())}\n\n${lessonSummary()}\n\n[직전 평가]\n${p.text}\n\n[직전 평가에 대한 선수 본인의 의견]\n${op}\n\n선수 의견을 반영해 평가를 다시 써라. 선수가 새로 알려 준 사실은 근거로 받아들이되 숫자는 선수가 말한 그대로만 쓴다. 의견이 데이터와 맞지 않으면 어느 데이터와 어긋나는지와 그래도 그렇게 보는 이유를 짧게 밝힌다. 맨 앞에 '의견 반영' 항목을 두고 바뀐 점과 유지한 점을 한두 줄씩 적은 뒤 아래 형식을 따른다.\n${evalForm}`;
  try{const r=await ask(prompt,{onText:t=>out.innerHTML=`<div class="prose">${esc(t)}</div>`});progRun=false;$('#opText').value='';await saveProg(r,op);toast('의견을 반영해 다시 평가했습니다')}catch(e){progRun=false;out.innerHTML=aiFail(e)}
  $('#opBtn').disabled=$('#progBtn').disabled=false;renderProgOut()};

/* ---- 주별 기록 ---- */
function weekOf(d){const t=new Date(d+'T00:00:00');const s=new Date(t);s.setDate(t.getDate()-t.getDay());const e=new Date(s);e.setDate(s.getDate()+6);return {start:ymd(s),end:ymd(e)}}
let wOpen=null,wDel=null;
function snapshot(wk){const t=stats('',wk.end),inW=t.M.filter(m=>m.date>=wk.start);const p=S.progress;const ev=p?.text&&ldate(p.at)>=wk.start&&ldate(p.at)<=wk.end?{text:p.text,at:p.at,opinion:p.opinion||''}:null;
  return {id:wk.end,start:wk.start,end:wk.end,savedAt:new Date().toISOString(),tk:{n:t.n,w:t.w,sw:t.sw,sl:t.sl,close:t.close,closeW:t.closeW},
    week:{n:inW.length,w:inW.filter(m=>m.result==='W').length,games:inW.map(m=>({date:m.date,opp:m.opp.name,div:divLabel(m.opp),win:m.result==='W',score:m.games.filter(g=>g.me>g.opp).length+':'+m.games.filter(g=>g.opp>g.me).length}))},
    pat:[1,2,3].map(n=>({n,t:t.agg.pat[n].t,w:t.agg.pat[n].w})),lessons:S.lessons.filter(l=>l.date>=wk.start&&l.date<=wk.end).map(l=>({date:l.date,round:l.round||'',cues:l.journal?.cues||[],apply:l.journal?.apply||''})),eval:ev}}
const dl=(a,b,u='')=>{if(b==null||isNaN(b))return '';const x=Math.round((a-b)*10)/10;return x?` <span class="${x>0?'up':'dn'}">${x>0?'▲':'▼'}${Math.abs(x)}${u}</span>`:''};
function renderWeekly(){const wk=weekOf(today()),has=S.weekly.find(w=>w.id===wk.end);
  $('#wInfo').textContent=`이번 주 ${dLabel(wk.start)} ~ ${dLabel(wk.end)}. ${has?fmtAt(has.savedAt)+'에 저장함.':'아직 저장하지 않음.'} 그 주의 AI 평가가 있으면 함께 저장됩니다. 주말마다 저장하면 주별 변화를 비교할 수 있습니다.`;
  $('#wSave').textContent=has?'이번 주 다시 저장':'이번 주 저장';
  const W=S.weekly.slice().sort((a,b)=>a.end<b.end?1:-1);if(!W.length){$('#wList').innerHTML='<p class="empty">저장한 주가 없습니다.</p>';return}
  $('#wList').innerHTML=W.map((w,i)=>{const prev=W[i+1],o=wOpen===w.id;return `<div class="item"><button class="ihead" type="button" data-wo="${w.id}"><span><b>${dLabel(w.start)} ~ ${dLabel(w.end)}</b></span><span class="row"><span class="pill">누적 ${pct(w.tk.w,w.tk.n)}%${prev?dl(pct(w.tk.w,w.tk.n),pct(prev.tk.w,prev.tk.n),'%p'):''}</span>${w.week.n?`<span class="pill ${w.week.w*2>=w.week.n?'w':'l'}">이번 주 ${w.week.w}승 ${w.week.n-w.week.w}패</span>`:''}${w.eval?'<span class="pill r">평가</span>':''}</span></button>
    ${o?`<div class="kpis"><div class="kpi"><b>${w.tk.w}승 ${w.tk.n-w.tk.w}패</b><span>누적</span></div><div class="kpi"><b>${pct(w.tk.sw,w.tk.sw+w.tk.sl)}%</b><span>게임 득실 ${w.tk.sw}:${w.tk.sl}${prev?dl(pct(w.tk.sw,w.tk.sw+w.tk.sl),pct(prev.tk.sw,prev.tk.sw+prev.tk.sl),'%p'):''}</span></div><div class="kpi"><b>${w.tk.closeW}/${w.tk.close}</b><span>접전 게임 승</span></div><div class="kpi"><b>${w.week.n}</b><span>이번 주 경기</span></div></div>
     ${w.week.n?`<div class="row">${w.week.games.map(g=>`<span class="pill ${g.win?'w':'l'}">${dLabel(g.date)} ${esc(g.opp)}${g.div?'('+esc(/부$/.test(g.div)?g.div:g.div+'부')+')':''} ${g.score}</span>`).join('')}</div>`:''}
     <div class="muted">득점 패턴 누적: ${w.pat.map(p=>`${p.n}순위 ${p.t}회·${p.w}득점`).join(' · ')}</div>
     ${w.lessons.length?`<div class="box"><h4>이번 주 일지</h4>${w.lessons.map(l=>`<div>${dLabel(l.date)}${l.round?' '+esc(l.round)+'회차':''} ${l.cues.map(c=>`<span class="pill r">${esc(c)}</span>`).join(' ')} ${l.apply?`<span class="pill">${esc(l.apply)}</span>`:''}</div>`).join('')}</div>`:''}
     ${w.eval?`${scoreHTML(parseScores(w.eval.text))}<div class="prose">${esc(stripScores(w.eval.text))}</div>`:'<p class="muted">이 주에는 AI 평가 없이 집계만 저장했습니다.</p>'}
     <div class="row"><button class="btn ghost small" type="button" data-xedit="weekly|${w.id}">평가 ${w.eval?'고치기':'직접 적기'}</button><button class="btn ghost small" type="button" data-wdel="${w.id}">삭제</button>${wDel===w.id?`<span class="confirm">이 주 기록을 지웁니다.<button class="btn small" type="button" data-wdelok="${w.id}">삭제 확인</button><button class="btn ghost small" type="button" data-wdelno>취소</button></span>`:''}</div>`:''}</div>`}).join('')}
$('#wSave').onclick=async()=>{if(!mDone().length&&!S.lessons.length){toast('저장할 기록이 없습니다');return}const s=snapshot(weekOf(today()));await upsert('weekly',s);wOpen=s.id;toast('이번 주 기록을 저장했습니다');renderWeekly()};
$('#wList').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.wo){wOpen=wOpen===b.dataset.wo?null:b.dataset.wo;wDel=null;renderWeekly()}else if(b.dataset.wdel){wDel=b.dataset.wdel;renderWeekly()}
  else if('wdelno' in b.dataset){wDel=null;renderWeekly()}else if(b.dataset.wdelok){await removeRec('weekly',b.dataset.wdelok);wDel=null;toast('지웠습니다');renderWeekly()}});

/* ================= 세부 분석 ================= */
const FOCUS=['종합 진척','서브·리시브','랠리·연결','결정·마무리','약점 개선','상대 유형 대응','몸 관리'];
let aFocus='종합 진척',aOpen=null,aDel=null,aRunning=false;
$('#aFocus').innerHTML=FOCUS.map(f=>`<button type="button" data-v="${f}" class="${f===aFocus?'on':''}">${f}</button>`).join('');segPick('#aFocus',v=>aFocus=v);
$('#aFrom').value=daysAgo(28);$('#aTo').value=today();
segPick('#aQuick',v=>{$('#aFrom').value=v==='all'?'':daysAgo(+v);$('#aTo').value=today();renderAPick()});
['aFrom','aTo'].forEach(i=>$('#'+i).addEventListener('change',renderAPick));
const inRange=(d,f,t)=>(!f||d>=f)&&(!t||d<=t);
function aItems(){const f=val('aFrom'),t=val('aTo');return {m:mDone().filter(x=>inRange(x.date,f,t)),l:S.lessons.filter(x=>inRange(x.date,f,t)),v:S.videos.filter(x=>inRange(x.date,f,t))}}
function renderAPick(){const it=aItems(),grp=(lab,arr,k,fn)=>arr.length?`<div class="pgrp"><div class="row between"><b>${lab} ${arr.length}</b><button class="btn ghost small" type="button" data-aall="${k}">모두 선택/해제</button></div><div class="pick">${arr.slice().sort((a,b)=>a.date<b.date?1:-1).map(x=>`<label><input type="checkbox" data-ak="${k}" value="${x.id}" checked> ${fn(x)}</label>`).join('')}</div></div>`:'';
  $('#aPick').innerHTML=(grp('경기',it.m,'m',m=>`${dLabel(m.date)} ${esc(m.opp.name)} <span class="muted">${m.result==='W'?'승':'패'} ${m.games.map(g=>g.me+':'+g.opp).join(' ')}</span>`)+grp('일지',it.l,'l',l=>`${dLabel(l.date)} ${l.type==='practice'?'연습':'레슨'} ${esc(l.journal?.cues?.join(' / ')||cut(l.memo,30))}`)+grp('영상 분석',it.v,'v',v=>`${dLabel(v.date)} ${esc(v.title)}`))||'<p class="empty">이 기간에 기록이 없습니다.</p>';aCount()}
function aCount(){$('#aCount').textContent=`${$$('#aPick input:checked').length}개 선택`}
$('#aPick').addEventListener('change',aCount);
$('#aPick').addEventListener('click',e=>{const b=e.target.closest('[data-aall]');if(!b)return;const xs=$$(`#aPick input[data-ak="${b.dataset.aall}"]`);const on=xs.some(x=>!x.checked);xs.forEach(x=>x.checked=on);aCount()});
function matchText(m){const a=mAgg(m);return `${m.date} ${m.kind} vs ${m.opp.name}(${[m.opp.sex,divLabel(m.opp),m.opp.hand,m.opp.grip,m.opp.style,m.opp.rubber].filter(Boolean).join('·')}) ${m.result==='W'?'승':'패'} ${m.games.map(g=>g.me+':'+g.opp).join(' ')} (${hcLabel(m.hc)}${m.racket?', 라켓 '+m.racket:''})`+(a.tagged?`\n  득점 원인: ${Object.entries(a.win).map(([k,c])=>winLabel(k)+' '+c).join(', ')||'없음'} / 실점 원인: ${Object.entries(a.loss).map(([k,c])=>lossLabel(k)+' '+c).join(', ')||'없음'} / 패턴: ${[1,2,3].map(n=>`${n}순위 ${a.pat[n].t}회·${a.pat[n].w}득점`).join(', ')}`:'')+(m.memo?`\n  메모: ${m.memo}`:'')+((m.body||[]).length?`\n  몸: ${m.body.join(', ')}`:'')}
$('#aRun').onclick=async()=>{if(aRunning||needAI('#aLive'))return;const sel=$$('#aPick input:checked');if(!sel.length){toast('분석할 자료를 고르세요');return}
  const ids=k=>sel.filter(x=>x.dataset.ak===k).map(x=>x.value);const M=S.matches.filter(x=>ids('m').includes(x.id)),L=S.lessons.filter(x=>ids('l').includes(x.id)),V=S.videos.filter(x=>ids('v').includes(x.id));
  const q=val('aQ'),f=val('aFrom'),t=val('aTo');
  const mat=[M.length&&`[경기 ${M.length}개]\n`+M.map(matchText).join('\n'),L.length&&`[일지 ${L.length}개]\n`+L.map(lessonText).join('\n'),V.length&&`[영상 분석 ${V.length}개]\n`+V.map(v=>`${v.date} ${v.title} (${v.focus}) ${v.note||''}\n  분석: ${cut(v.analysis,600)}`).join('\n')].filter(Boolean).join('\n\n');
  const prompt=`${COACH()}\n\n[분석 자료: ${f||'처음'} ~ ${t||'지금'}]\n${mat}\n\n분석 관점: ${aFocus}${q?`\n선수의 질문: ${q}`:''}\n\n위 자료만 근거로 세부 분석을 써라. 형식:\n1. 한 줄 결론\n2. 자료에서 드러난 수치(자료에 있는 숫자만)\n3. 핵심 발견 2~4개: 각각 제목 한 줄과 근거·해석(해부학·물리학 관점 포함) 두세 줄\n4. 다음에 할 것 2~3개: 무엇을 / 어떻게(횟수·조건)\n5. 핵심 교정어 1개와 몸 부담 신호${q?'\n6. 선수 질문에 대한 직접 답':''}\n${SCORE_FMT}`;
  aRunning=true;$('#aRun').disabled=true;const out=$('#aLive');out.innerHTML='<div class="prose muted">분석 중…</div>';
  try{const r=await ask(prompt,{onText:x=>out.innerHTML=`<div class="prose">${esc(x)}</div>`});const rec={id:'A'+uid(),title:q?cut(q,30):`${aFocus} · ${f?dLabel(f):'처음'}~${dLabel(t||today())}`,focus:aFocus,q,from:f,to:t,n:{m:M.length,l:L.length,v:V.length},text:r,at:new Date().toISOString()};
    await upsert('analyses',rec);aOpen=rec.id;out.innerHTML='';$('#aQ').value='';toast('분석을 저장했습니다');renderAnalysis()}catch(e){out.innerHTML=aiFail(e)}aRunning=false;$('#aRun').disabled=false};
function renderAnalysis(){if(!$('#aPick').dataset.init){$('#aPick').dataset.init=1;renderAPick()}const A=S.analyses.slice().sort((a,b)=>a.at<b.at?1:-1);$('#aSavedN').textContent=A.length?A.length+'개':'';
  $('#aList').innerHTML=A.length?A.map(a=>{const o=aOpen===a.id;return `<div class="item"><button class="ihead" type="button" data-ao="${a.id}"><span><b>${esc(a.title)}</b> <span class="muted">${esc(fmtAt(a.at))} · 경기 ${a.n?.m||0} 일지 ${a.n?.l||0} 영상 ${a.n?.v||0}</span></span><span class="pill">${esc(a.focus)}</span></button>
   ${o?`${scoreHTML(parseScores(a.text))}${a.q?`<div class="box"><h4>질문</h4><div>${esc(a.q)}</div></div>`:''}<div class="prose">${esc(stripScores(a.text))}</div><div class="row">${shareBtns('analysis',a.id,true)}<button class="btn ghost small" type="button" data-xedit="analyses|${a.id}">고치기</button><button class="btn ghost small" type="button" data-adel="${a.id}">삭제</button>${aDel===a.id?`<span class="confirm">이 분석을 지웁니다.<button class="btn small" type="button" data-adelok="${a.id}">삭제 확인</button><button class="btn ghost small" type="button" data-adelno>취소</button></span>`:''}</div>`:''}</div>`}).join(''):'<p class="empty">저장된 분석이 없습니다.</p>'}
$('#aList').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.ao){aOpen=aOpen===b.dataset.ao?null:b.dataset.ao;aDel=null;renderAnalysis()}else if(b.dataset.adel){aDel=b.dataset.adel;renderAnalysis()}else if('adelno' in b.dataset){aDel=null;renderAnalysis()}else if(b.dataset.adelok){await removeRec('analyses',b.dataset.adelok);aDel=null;toast('지웠습니다');renderAnalysis()}});

/* ================= 레슨·연습 일지 ================= */
let lType='lesson',lFilter='all',lOpen=null,lDel=null,lBusy=false;
const LKIND={lesson:['개인 레슨','그룹 레슨','특강'],practice:['개인 훈련','연습게임','리그·대회','기타']};
$('#lDate').value=today();
function lSetType(){$('#lKind').innerHTML=LKIND[lType].map(k=>`<option>${k}</option>`).join('');$('#lRoundWrap').hidden=lType!=='lesson';
  $('#lMemoLbl').textContent=lType==='lesson'?'레슨 메모 · 코치 말, 한 것, 잘된 것, 안 된 것':'연습 메모 · 한 것, 잘된 것, 안 된 것, 연습게임 결과';lRoundSuggest()}
function lRoundSuggest(){if(lType!=='lesson')return;const d=val('lDate')||today(),mo=d.slice(0,7);const n=S.lessons.filter(l=>l.type==='lesson'&&l.date.slice(0,7)===mo&&l.date<d).length;$('#lRound').placeholder=`예: ${n+1}`;if(!$('#lRound').dataset.user)$('#lRound').value=n+1}
$('#lRound').addEventListener('input',()=>$('#lRound').dataset.user=1);$('#lDate').addEventListener('change',()=>{$('#lRound').dataset.user='';lRoundSuggest()});
segPick('#lType',v=>{lType=v;lSetType()});segPick('#lFilter',v=>{lFilter=v;renderLessons()});
function lBase(){return {id:'L'+uid(),type:lType,date:val('lDate')||today(),round:lType==='lesson'?val('lRound'):'',kind:val('lKind'),cond:val('lCond'),condNote:val('lCondNote'),racket:racketName($('#lRacket').value),memo:val('lMemo'),createdAt:Date.now()}}
function lClear(){$('#lMemo').value='';$('#lCondNote').value='';$('#lRound').dataset.user='';lRoundSuggest()}
$('#lSaveRaw').onclick=async()=>{const l=lBase();if(!l.memo){toast('메모를 적어 주세요');return}await upsert('lessons',l);lClear();lOpen=l.id;toast('메모를 저장했습니다');renderAll()};
const JSON_SPEC=`{"goal":"오늘 목표 한두 문장","cues":["핵심 교정어(짧은 감각어) 1~2개"],"trainings":[{"name":"기술·훈련 이름(표준 용어)","course":"공 순서(→로)","step":"첫발·축발·체중 이동·복귀","stroke":"타점·라켓각·스윙 크기·임팩트","result":"말한 숫자만, 없으면 빈칸"}],"good":"잘된 동작","goodWhy":"잘된 이유(해부학·물리학)","fail":"실패 장면과 결과","failCause":"직접 원인과 근본 원인","coach":"코치 말(메모에 있는 그대로, 없으면 빈칸)","game":"연습게임 내용(없으면 미실시)","apply":"미적용|시도|재현|미실시 중 하나","next":"다음 레슨에 요청할 것","homework":[{"task":"집에서 할 섀도우 과제","how":"방법","reps":"횟수"}],"body":"몸 부담 신호와 주의(없으면 빈칸)"}`;
$('#lSave').onclick=async()=>{if(lBusy)return;const l=lBase();if(!l.memo){toast('메모를 적어 주세요');return}if(needAI('#lMsg'))return;
  lBusy=true;$('#lSave').disabled=true;const out=$('#lMsg');out.innerHTML='<p class="muted">AI가 일지를 정리하는 중…</p>';
  const prev=S.lessons.filter(x=>x.date<l.date).sort((a,b)=>a.date<b.date?1:-1).slice(0,2);
  const prompt=`${COACH()}\n\n${prev.length?'[직전 일지]\n'+prev.map(lessonText).join('\n')+'\n\n':''}[오늘 ${l.type==='practice'?'연습':'레슨'} · ${l.date}${l.round?' '+l.round+'회차':''} · ${l.kind}${l.cond?' · 컨디션 '+l.cond:''}${l.condNote?' · '+l.condNote:''}${l.racket?' · 라켓 '+l.racket:''}]\n${l.memo}\n\n선수 메모를 수석 코치의 문장("~한다/~했다" 평서문, 항목당 2~3문장)으로 다듬어 아래 JSON 하나만 출력하라. 구어·감각 표현은 기술 용어로 바꾸고, 동작은 준비→이동→임팩트→복귀→연결 순서와 하체→코어→상체→라켓 힘 전달로 설명한다. 메모에 없는 횟수·성공률·코치 발언은 지어내지 않는다. 숙제는 맨몸·제자리 위주로 나이와 몸 상태에 맞는 횟수로 2~3개.\n${JSON_SPEC}`;
  try{const r=await ask(prompt,{onText:t=>out.innerHTML=`<p class="muted">정리 중… ${t.length}자</p>`});const j=parseJSON(r);
    l.journal=j||null;if(!j)l.aiRaw=r;await upsert('lessons',l);lClear();lOpen=l.id;out.innerHTML=j?'':'<p class="notice">AI 답을 양식으로 읽지 못해 답 전체를 일지에 붙여 두었습니다.</p>';toast('일지를 저장했습니다');renderAll()}
  catch(e){out.innerHTML=aiFail(e)+'<p class="muted">메모는 아직 저장하지 않았습니다. "메모만 저장"을 눌러 남겨 둘 수 있습니다.</p>'}
  lBusy=false;$('#lSave').disabled=false};
function journalHTML(l){const j=l.journal;if(!j)return `${l.aiRaw?`<div class="prose">${esc(l.aiRaw)}</div>`:''}<div class="box"><h4>메모</h4><div class="prose">${esc(l.memo)}</div></div>`;
  const B=(h,t)=>t?`<div class="box"><h4>${h}</h4><div class="prose">${esc(t)}</div></div>`:'';
  return `${(j.cues||[]).length?`<div class="row">${j.cues.map(c=>`<span class="cue">“${esc(c)}”</span>`).join(' ')}</div>`:''}${B('레슨 목표',j.goal)}
   ${(j.trainings||[]).length?`<div class="box"><h4>핵심 훈련</h4>${j.trainings.map((t,i)=>`<div><b>${i+1}. ${esc(t.name)}</b>${t.course?`<div class="muted">${esc(t.course)}</div>`:''}${t.step?`<div>스텝: ${esc(t.step)}</div>`:''}${t.stroke?`<div>타구: ${esc(t.stroke)}</div>`:''}${t.result?`<div>결과: ${esc(t.result)}</div>`:''}</div>`).join('')}</div>`:''}
   ${B('잘된 동작',[j.good,j.goodWhy].filter(Boolean).join('\n'))}${B('실패 장면과 원인',[j.fail,j.failCause].filter(Boolean).join('\n'))}${B('코치 피드백',j.coach)}${B(`연습게임 · 적용 수준 ${j.apply||''}`,j.game)}${B('다음 레슨 요청',j.next)}
   ${(j.homework||[]).length?`<div class="box"><h4>집에서 할 숙제</h4>${j.homework.map(h=>`<div>□ <b>${esc(h.task)}</b> ${esc(h.how||'')} <span class="pill">${esc(h.reps||'')}</span></div>`).join('')}</div>`:''}${B('몸 관리',j.body)}
   <details><summary class="muted" style="cursor:pointer">원래 메모 보기</summary><div class="prose" style="margin-top:6px">${esc(l.memo)}</div></details>`}
function renderLessons(){racketOpts('#lRacket');if(!$('#lKind').options.length)lSetType();
  let L=S.lessons.slice().sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:(b.createdAt||0)-(a.createdAt||0));if(lFilter!=='all')L=L.filter(l=>(l.type||'lesson')===lFilter);
  $('#lCount').textContent=L.length?L.length+'개':'';
  $('#lList').innerHTML=L.length?L.map(l=>{const o=lOpen===l.id;return `<div class="item"><button class="ihead" type="button" data-lo="${l.id}"><span><b>${dLabel(l.date)} ${l.type==='practice'?'연습':'레슨'}${l.round?' '+esc(l.round)+'회차':''}</b> <span class="muted">${esc(l.kind||'')}${l.cond?' · '+esc(l.cond):''}</span></span><span class="row">${(l.journal?.cues||[]).slice(0,2).map(c=>`<span class="pill r">${esc(c)}</span>`).join('')}${l.journal?.apply?`<span class="pill">${esc(l.journal.apply)}</span>`:l.journal?'':'<span class="pill">메모</span>'}</span></button>
   ${o?`${l.condNote||l.racket?`<div class="muted">${[l.condNote&&'※ '+l.condNote,l.racket&&'라켓 '+l.racket].filter(Boolean).map(esc).join(' · ')}</div>`:''}${journalHTML(l)}<div class="row">${!l.journal&&aiReady()?`<button class="btn small" type="button" data-lai="${l.id}">AI로 정리</button>`:''}${shareBtns('lesson',l.id,true)}<button class="btn ghost small" type="button" data-xedit="lessons|${l.id}">고치기</button><button class="btn ghost small" type="button" data-ldel="${l.id}">삭제</button>${lDel===l.id?`<span class="confirm">이 일지를 지웁니다.<button class="btn small" type="button" data-ldelok="${l.id}">삭제 확인</button><button class="btn ghost small" type="button" data-ldelno>취소</button></span>`:''}</div>`:''}</div>`}).join(''):'<p class="empty">아직 일지가 없습니다.</p>';jCountUpd()}
$('#lList').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.lo){lOpen=lOpen===b.dataset.lo?null:b.dataset.lo;lDel=null;renderLessons()}else if(b.dataset.ldel){lDel=b.dataset.ldel;renderLessons()}else if('ldelno' in b.dataset){lDel=null;renderLessons()}
  else if(b.dataset.ldelok){await removeRec('lessons',b.dataset.ldelok);lDel=null;toast('지웠습니다');renderAll()}
  else if(b.dataset.lai){const l=S.lessons.find(x=>x.id===b.dataset.lai);if(!l)return;b.disabled=true;b.textContent='정리 중…';
    try{const r=await ask(`${COACH()}\n\n[${l.type==='practice'?'연습':'레슨'} · ${l.date}${l.round?' '+l.round+'회차':''} · ${l.kind||''}${l.cond?' · 컨디션 '+l.cond:''}${l.condNote?' · '+l.condNote:''}]\n${l.memo}\n\n선수 메모를 수석 코치의 평서문으로 다듬어 아래 JSON 하나만 출력하라. 메모에 없는 횟수·성공률·코치 발언은 지어내지 않는다.\n${JSON_SPEC}`);const j=parseJSON(r);if(j){l.journal=j;delete l.aiRaw}else l.aiRaw=r;await upsert('lessons',l);renderAll()}catch(e){toast(e.message)}}});

/* ================= 장비 ================= */
let gEdit=null,gDel=null;
function renderGear(){const G=S.gear.slice().sort((a,b)=>['사용 중','보유','검토 중','과거 사용'].indexOf(a.state)-['사용 중','보유','검토 중','과거 사용'].indexOf(b.state));
  $('#gearList').innerHTML=G.length?G.map(g=>`<div class="item"><div class="row between"><b>${esc(g.name)}</b><span class="pill ${g.state==='사용 중'?'r':''}">${esc(g.state)}</span></div><div class="muted">${esc(g.kind)}${g.spec?' · '+esc(g.spec):''}</div>${g.note?`<div class="prose">${esc(g.note)}</div>`:''}<div class="row"><button class="btn ghost small" type="button" data-ged="${g.id}">고치기</button><button class="btn ghost small" type="button" data-gdel="${g.id}">삭제</button>${gDel===g.id?`<span class="confirm">이 장비를 지웁니다.<button class="btn small" type="button" data-gdelok="${g.id}">삭제 확인</button><button class="btn ghost small" type="button" data-gdelno>취소</button></span>`:''}</div></div>`).join(''):'<p class="empty">아직 등록한 장비가 없습니다. 아래에서 추가하세요.</p>';
  const rv=S.gearReview;if(rv?.text&&!$('#gLive').dataset.busy)$('#gLive').innerHTML=`<div class="box"><h4>AI 적합성 검토 · ${esc(fmtAt(rv.at))}</h4><div class="prose">${esc(rv.text)}</div></div>`}
$('#gearList').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.ged){const g=S.gear.find(x=>x.id===b.dataset.ged);gEdit=g.id;$('#gKind').value=g.kind;$('#gState').value=g.state;$('#gName').value=g.name;$('#gSpec').value=g.spec||'';$('#gNote').value=g.note||'';$('#gFormT').textContent='장비 고치기';$('#gAdd').textContent='고친 내용 저장';$('#gCancel').hidden=false;$('#gName').scrollIntoView({behavior:'smooth',block:'center'})}
  else if(b.dataset.gdel){gDel=b.dataset.gdel;renderGear()}else if('gdelno' in b.dataset){gDel=null;renderGear()}else if(b.dataset.gdelok){await removeRec('gear',b.dataset.gdelok);gDel=null;toast('지웠습니다');renderAll()}});
function gReset(){gEdit=null;['gName','gSpec','gNote'].forEach(i=>$('#'+i).value='');$('#gFormT').textContent='장비 추가';$('#gAdd').textContent='추가';$('#gCancel').hidden=true}
$('#gCancel').onclick=gReset;
$('#gAdd').onclick=async()=>{const name=val('gName');if(!name){toast('이름을 적어 주세요');return}const g={id:gEdit||'G'+uid(),kind:val('gKind'),state:val('gState'),name,spec:val('gSpec'),note:val('gNote'),at:new Date().toISOString()};await upsert('gear',g);toast(gEdit?'고쳤습니다':'추가했습니다');gReset();renderAll()};
$('#gReview').onclick=async()=>{if(needAI('#gLive'))return;if(!S.gear.length){toast('먼저 장비를 추가해 주세요');return}const out=$('#gLive');out.dataset.busy=1;$('#gReview').disabled=true;out.innerHTML='<p class="muted">검토 중…</p>';
  const prompt=`${COACH()}\n\n[장비]\n${S.gear.map(g=>`- ${g.state} · ${g.kind} · ${g.name}${g.spec?' ('+g.spec+')':''}${g.note?' · 느낌: '+g.note:''}`).join('\n')}\n\n최근 일지의 장비 관련 메모:\n${S.lessons.filter(l=>l.racket||/라켓|러버|블레이드/.test(l.memo||'')).slice(-5).map(l=>`${l.date} ${l.racket||''} ${cut(l.memo,150)}`).join('\n')||'없음'}\n\n선수의 전형·나이·몸 상태와 장비가 맞는지 검토하라. 형식: 1 한 줄 결론 2 지금 쓰는 조합의 장점과 위험(무게·반발·회전, 관절 부담) 3 보유 장비 활용 제안 4 바꾼다면 적응 기간과 즉시 중단 신호. 제품의 구체 수치는 확실할 때만 쓰고 모르면 일반적 경향으로 말한다.`;
  try{const r=await ask(prompt,{onText:t=>out.innerHTML=`<div class="prose">${esc(t)}</div>`});S.gearReview={text:r,at:new Date().toISOString()};await save('gearReview')}catch(e){out.innerHTML=aiFail(e)}delete out.dataset.busy;$('#gReview').disabled=false;renderGear()};

/* ================= Q&A · 자료실 ================= */
let qCat='규칙',qImgs=[],qOpen=null,qDel=null;segPick('#qCat',v=>qCat=v);
function resizeImg(file,max=1600,q=.82){return new Promise((res,rej)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{const s=Math.min(1,max/Math.max(im.width,im.height));const c=document.createElement('canvas');c.width=Math.round(im.width*s);c.height=Math.round(im.height*s);c.getContext('2d').drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);res(c.toDataURL('image/jpeg',q))};im.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('이미지를 읽지 못했습니다'))};im.src=u})}
const framesHTML=(arr,k)=>arr.map((u,i)=>`<figure><img src="${u}" alt="${i+1}번째 사진"><button type="button" data-${k}="${i}" aria-label="빼기">×</button></figure>`).join('');
$('#qImg').addEventListener('change',async e=>{for(const f of [...e.target.files].slice(0,3-qImgs.length)){try{qImgs.push(await resizeImg(f,1280))}catch(x){toast(x.message)}}e.target.value='';$('#qPrev').innerHTML=framesHTML(qImgs,'qx')});
$('#qPrev').addEventListener('click',e=>{const b=e.target.closest('[data-qx]');if(b){qImgs.splice(+b.dataset.qx,1);$('#qPrev').innerHTML=framesHTML(qImgs,'qx')}});
$('#qAsk').onclick=async()=>{const q=val('qText');if(!q){toast('질문을 적어 주세요');return}if(needAI('#qLive'))return;$('#qAsk').disabled=true;const out=$('#qLive');out.innerHTML='<p class="muted">답을 찾는 중…</p>';
  const prompt=`${COACH()}\n\n분류: ${qCat}\n질문: ${q}\n\n탁구 코치로서 정확하게 답하라. 규칙은 ITTF/대한탁구협회 규정 기준으로 답하고, 바뀌었을 수 있는 최신 규정은 확인이 필요하다고 밝힌다. 기술·전술은 이 선수의 전형과 손에 맞춰 구체적으로, 몸 관리는 나이와 조심할 부위를 고려하되 통증이 있으면 의료진 상담을 권한다. 확실하지 않은 것은 확실하지 않다고 말한다.${qImgs.length?' 첨부한 사진도 참고한다.':''}`;
  try{const r=await ask(prompt,{images:qImgs,onText:t=>out.innerHTML=`<div class="prose">${esc(t)}</div>`});const rec={id:'Q'+uid(),cat:qCat,q,a:r,imgs:qImgs.slice(),at:new Date().toISOString()};await upsert('qa',rec);qOpen=rec.id;$('#qText').value='';qImgs=[];$('#qPrev').innerHTML='';out.innerHTML='';toast('답을 저장했습니다');renderQA()}catch(e){out.innerHTML=aiFail(e)}$('#qAsk').disabled=false};
$('#qFind').addEventListener('input',()=>renderQA());
function renderQA(){const f=val('qFind');const Q=S.qa.filter(x=>!f||(x.q+x.a+x.cat).includes(f)).sort((a,b)=>a.at<b.at?1:-1);
  $('#qList').innerHTML=Q.length?Q.map(x=>{const o=qOpen===x.id;return `<div class="item"><button class="ihead" type="button" data-qo="${x.id}"><span><b>${esc(cut(x.q,60))}</b></span><span class="pill">${esc(x.cat)}</span></button>${o?`${(x.imgs||[]).length?`<div class="frames">${x.imgs.map(u=>`<figure><img src="${u}" alt="첨부 사진"></figure>`).join('')}</div>`:''}<div class="prose">${esc(x.a)}</div><div class="row"><span class="muted">${esc(fmtAt(x.at))}</span>${shareBtns('qa',x.id)}<button class="btn ghost small" type="button" data-xedit="qa|${x.id}">고치기</button><button class="btn ghost small" type="button" data-qdel="${x.id}">삭제</button>${qDel===x.id?`<span class="confirm">이 질문을 지웁니다.<button class="btn small" type="button" data-qdelok="${x.id}">삭제 확인</button><button class="btn ghost small" type="button" data-qdelno>취소</button></span>`:''}</div>`:''}</div>`}).join(''):`<p class="empty">${f?'찾는 질문이 없습니다.':'아직 질문이 없습니다.'}</p>`}
$('#qList').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.qo){qOpen=qOpen===b.dataset.qo?null:b.dataset.qo;qDel=null;renderQA()}else if(b.dataset.qdel){qDel=b.dataset.qdel;renderQA()}else if('qdelno' in b.dataset){qDel=null;renderQA()}else if(b.dataset.qdelok){await removeRec('qa',b.dataset.qdelok);qDel=null;toast('지웠습니다');renderQA()}});
/* 자료실 */
let libType='text',libImgs=[],libFilter='all',libOpen=null,libDel=null;
segPick('#libType',v=>{libType=v;$('#libUrlF').hidden=v!=='youtube';$('#libImgF').hidden=v!=='image'});segPick('#libFilter',v=>{libFilter=v;renderLib()});
$('#libImg').addEventListener('change',async e=>{for(const f of e.target.files){try{libImgs.push(await resizeImg(f))}catch(x){toast(x.message)}}e.target.value='';$('#libPrev').innerHTML=framesHTML(libImgs,'lx')});
$('#libPrev').addEventListener('click',e=>{const b=e.target.closest('[data-lx]');if(b){libImgs.splice(+b.dataset.lx,1);$('#libPrev').innerHTML=framesHTML(libImgs,'lx')}});
function ytId(u){try{const x=new URL(u);if(/youtu\.be$/.test(x.hostname))return x.pathname.slice(1).split('/')[0];if(/youtube\.com$/.test(x.hostname.replace(/^www\.|^m\./,''))||/youtube\.com$/.test(x.hostname)){if(x.searchParams.get('v'))return x.searchParams.get('v');const m=/\/(shorts|embed|live)\/([\w-]{6,})/.exec(x.pathname);if(m)return m[2]}}catch(e){}return ''}
const ytStart=u=>{try{const t=new URL(u).searchParams.get('t')||'';const m=/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t);return m?(+(m[1]||0))*3600+(+(m[2]||0))*60+(+(m[3]||0)):0}catch(e){return 0}};
$('#libAdd').onclick=async()=>{const title=val('libTitle'),body=val('libBody'),url=val('libUrl');
  if(libType==='youtube'&&!/^https?:\/\//.test(url)){toast('주소를 https://로 시작하게 적어 주세요');return}if(libType==='image'&&!libImgs.length){toast('이미지를 골라 주세요');return}if(!title&&!body&&libType==='text'){toast('제목이나 내용을 적어 주세요');return}
  const rec={id:'R'+uid(),type:libType,title:title||(libType==='youtube'?'영상':libType==='image'?'사진':'메모'),cat:val('libCat'),body,url:libType==='youtube'?url:'',imgs:libType==='image'?libImgs.slice():[],at:new Date().toISOString()};
  await upsert('library',rec);libImgs=[];['libTitle','libBody','libUrl'].forEach(i=>$('#'+i).value='');$('#libPrev').innerHTML='';libOpen=rec.id;toast('자료를 저장했습니다');renderLib()};
$('#libFind').addEventListener('input',()=>renderLib());
function renderLib(){const f=val('libFind');const R=S.library.filter(x=>(libFilter==='all'||x.type===libFilter)&&(!f||(x.title+x.body+x.cat+(x.url||'')).includes(f))).sort((a,b)=>a.at<b.at?1:-1);
  $('#libList').innerHTML=R.length?R.map(x=>{const o=libOpen===x.id,id=x.type==='youtube'?ytId(x.url):'';return `<div class="item"><button class="ihead" type="button" data-ro="${x.id}"><span><b>${esc(x.title)}</b> <span class="muted">${esc(x.cat)}</span></span><span class="pill">${x.type==='youtube'?'영상':x.type==='image'?'이미지 '+x.imgs.length:'글'}</span></button>
   ${o?`${id?`<div class="yt"><iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}${ytStart(x.url)?'?start='+ytStart(x.url):''}" title="${esc(x.title)}" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen loading="lazy"></iframe></div>`:''}${x.url?`<a class="btn ghost small" href="${esc(x.url)}" target="_blank" rel="noopener">${id?'유튜브 앱에서 열기 ↗':'링크 열기 ↗'}</a>`:''}
    ${x.imgs?.length?`<div class="frames">${x.imgs.map((u,i)=>`<figure><a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="${esc(x.title)} ${i+1}"></a></figure>`).join('')}</div>`:''}${x.body?`<div class="prose">${esc(x.body)}</div>`:''}
    <div class="row"><button class="btn ghost small" type="button" data-xedit="library|${x.id}">고치기</button><button class="btn ghost small" type="button" data-rdel="${x.id}">삭제</button>${libDel===x.id?`<span class="confirm">이 자료를 지웁니다.<button class="btn small" type="button" data-rdelok="${x.id}">삭제 확인</button><button class="btn ghost small" type="button" data-rdelno>취소</button></span>`:''}</div>`:''}</div>`}).join(''):`<p class="empty">${f?'찾는 자료가 없습니다.':'아직 자료가 없습니다.'}</p>`}
$('#libList').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.ro){libOpen=libOpen===b.dataset.ro?null:b.dataset.ro;libDel=null;renderLib()}else if(b.dataset.rdel){libDel=b.dataset.rdel;renderLib()}else if('rdelno' in b.dataset){libDel=null;renderLib()}else if(b.dataset.rdelok){await removeRec('library',b.dataset.rdelok);libDel=null;toast('지웠습니다');renderLib()}});

/* ================= 영상 분석 ================= */
let vFrames=[],vUrl=null,vOpen=null,vDel=null;const vEl=$('#vEl');
$('#vFile').addEventListener('change',e=>{const f=e.target.files[0];if(!f)return;if(vUrl)URL.revokeObjectURL(vUrl);vUrl=URL.createObjectURL(f);vEl.src=vUrl;$('#vPlayer').hidden=false;if(!val('vTitle'))$('#vTitle').value=f.name.replace(/\.[^.]+$/,'')});
$('#vPlayer').addEventListener('click',e=>{const b=e.target.closest('[data-step]');if(b){vEl.pause();vEl.currentTime=Math.max(0,vEl.currentTime+(+b.dataset.step))}});
segPick('#vRate',v=>vEl.playbackRate=+v);
$('#vGrab').onclick=()=>{if(vFrames.length>=6){toast('장면은 6장까지 담을 수 있습니다');return}if(!vEl.videoWidth){toast('영상을 먼저 재생해 주세요');return}vEl.pause();
  const s=Math.min(1,1280/vEl.videoWidth);const c=document.createElement('canvas');c.width=Math.round(vEl.videoWidth*s);c.height=Math.round(vEl.videoHeight*s);c.getContext('2d').drawImage(vEl,0,0,c.width,c.height);
  vFrames.push({t:vEl.currentTime,img:c.toDataURL('image/jpeg',.8)});vFrames.sort((a,b)=>a.t-b.t);vDraw()};
function vDraw(){$('#vFrames').innerHTML=vFrames.map((f,i)=>`<figure><img src="${f.img}" alt="${i+1}번째 장면"><figcaption>${i+1} · ${f.t.toFixed(2)}초</figcaption><button type="button" data-vx="${i}" aria-label="빼기">×</button></figure>`).join('');$('#vAsk').disabled=$('#vKeep').disabled=!vFrames.length;$('#vHint').textContent=vFrames.length?`${vFrames.length}장 담음`:'장면을 1장 이상 담으세요.'}
$('#vFrames').addEventListener('click',e=>{const b=e.target.closest('[data-vx]');if(b){vFrames.splice(+b.dataset.vx,1);vDraw()}});
function vRec(){return {id:'V'+uid(),date:today(),title:val('vTitle')||'영상 '+dLabel(today()),focus:val('vFocus'),note:val('vNote'),frames:vFrames.map(f=>({t:f.t,img:f.img})),analysis:'',at:new Date().toISOString()}}
function vReset(){vFrames=[];vDraw();['vTitle','vNote'].forEach(i=>$('#'+i).value='')}
$('#vKeep').onclick=async()=>{const r=vRec();await upsert('videos',r);vOpen=r.id;vReset();toast('장면을 저장했습니다');renderVideos()};
$('#vAsk').onclick=async()=>{if(needAI('#vLive'))return;const r=vRec();$('#vAsk').disabled=true;const out=$('#vLive');out.innerHTML='<p class="muted">장면을 분석하는 중… 1분쯤 걸릴 수 있습니다.</p>';
  const prompt=`${COACH()}\n\n첨부한 사진 ${r.frames.length}장은 선수 본인의 탁구 영상에서 시간순으로 뽑은 장면이다(${r.frames.map((f,i)=>`${i+1}번 ${f.t.toFixed(2)}초`).join(', ')}).\n보고 싶은 것: ${r.focus}${r.note?`\n선수 설명: ${r.note}`:''}\n\n장면만 보고 분석하라. 사진 몇 장으로 보는 것이라 각도·관절·속도는 추정임을 밝힌다. 형식: 1 한 줄 결론 2 장면별 관찰(번호별로 준비 자세·스텝·타점·라켓 각도·체중 이동) 3 기술 모델과 비교했을 때 차이 4 근력보다 체중 이동과 타점으로 파워를 내는 교정 2개 5 섀도우 숙제 1~2개(횟수) 6 몸 부담 신호`;
  try{r.analysis=await ask(prompt,{images:r.frames.map(f=>f.img),onText:t=>out.innerHTML=`<div class="prose">${esc(t)}</div>`});await upsert('videos',r);vOpen=r.id;vReset();out.innerHTML='';toast('분석을 저장했습니다');renderVideos()}catch(e){out.innerHTML=aiFail(e)}$('#vAsk').disabled=!vFrames.length};
function renderVideos(){const V=S.videos.slice().sort((a,b)=>a.at<b.at?1:-1);$('#vCount').textContent=V.length?V.length+'개':'';
  $('#vList').innerHTML=V.length?V.map(v=>{const o=vOpen===v.id;return `<div class="item"><button class="ihead" type="button" data-vo="${v.id}"><span><b>${esc(v.title)}</b> <span class="muted">${dLabel(v.date)} · ${esc(v.focus)}</span></span><span class="pill">${v.frames.length}장${v.analysis?' · 분석':''}</span></button>
   ${o?`<div class="frames">${v.frames.map((f,i)=>`<figure><img src="${f.img}" alt="${i+1}번째 장면"><figcaption>${i+1} · ${(+f.t).toFixed(2)}초</figcaption></figure>`).join('')}</div>${v.note?`<div class="box"><h4>내 메모</h4><div class="prose">${esc(v.note)}</div></div>`:''}${v.analysis?`<div class="prose">${esc(v.analysis)}</div>`:''}
    <div class="row">${shareBtns('video',v.id)}<button class="btn ghost small" type="button" data-xedit="videos|${v.id}">고치기</button><button class="btn ghost small" type="button" data-vdel="${v.id}">삭제</button>${vDel===v.id?`<span class="confirm">이 기록을 지웁니다.<button class="btn small" type="button" data-vdelok="${v.id}">삭제 확인</button><button class="btn ghost small" type="button" data-vdelno>취소</button></span>`:''}</div>`:''}</div>`}).join(''):'<p class="empty">아직 영상 분석 기록이 없습니다.</p>'}
$('#vList').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.vo){vOpen=vOpen===b.dataset.vo?null:b.dataset.vo;vDel=null;renderVideos()}else if(b.dataset.vdel){vDel=b.dataset.vdel;renderVideos()}else if('vdelno' in b.dataset){vDel=null;renderVideos()}else if(b.dataset.vdelok){await removeRec('videos',b.dataset.vdelok);vDel=null;toast('지웠습니다');renderVideos()}});

/* ================= 기록 고치기 ================= */
const EDIT={
  matches:[['date','경기일','date'],['kind','경기 구분','text'],['opp.name','상대 이름','text'],['opp.cat','상대 부수 구분 (동호회/지역/오픈)','text'],['opp.div','상대 부수 (숫자)','text'],['opp.sex','상대 성별','text'],['opp.hand','상대 주사용손','text'],['opp.grip','상대 그립','text'],['opp.style','상대 전형','text'],['opp.rubber','상대 러버','text'],['opp.birth','상대 출생연도','text'],['racket','사용 라켓','text'],['memo','경기 메모','area'],['gamesText','게임 점수 (예: 11:8 9:11 11:7)','text']],
  lessons:[['date','날짜','date'],['round','월간 회차','text'],['kind','구분','text'],['cond','컨디션','text'],['condNote','몸 상태·장비','text'],['memo','원래 메모','area'],['journal.goal','레슨 목표','area'],['cuesText','핵심 교정어 (/로 구분)','text'],['journal.good','잘된 동작','area'],['journal.goodWhy','잘된 이유','area'],['journal.fail','실패 장면','area'],['journal.failCause','실패 원인','area'],['journal.coach','코치 피드백','area'],['journal.game','연습게임','area'],['journal.apply','적용 수준','text'],['journal.next','다음 레슨 요청','area'],['journal.body','몸 관리','area']],
  qa:[['cat','분류','text'],['q','질문','area'],['a','답','area']],
  library:[['title','제목','text'],['cat','분류','text'],['url','주소','text'],['body','내용','area']],
  videos:[['date','날짜','date'],['title','제목','text'],['focus','보고 싶은 것','text'],['note','내 메모','area'],['analysis','분석','area']],
  analyses:[['title','제목','text'],['text','분석 내용','area']],
  weekly:[['evalText','이 주 평가','area']],
  progress:[['text','평가 내용','area']]};
const getP=(o,p)=>p.split('.').reduce((a,k)=>a?.[k],o);
function setP(o,p,v){const ks=p.split('.');let a=o;ks.slice(0,-1).forEach(k=>{if(!a[k]||typeof a[k]!=='object')a[k]={};a=a[k]});a[ks[ks.length-1]]=v}
let xe=null;
function editGet(col,r,k){if(k==='gamesText')return (r.games||[]).map(g=>g.me+':'+g.opp).join(' ');if(k==='cuesText')return (r.journal?.cues||[]).join(' / ');if(k==='evalText')return r.eval?.text||'';return getP(r,k)??''}
document.addEventListener('click',e=>{const b=e.target.closest('[data-xedit]');if(!b)return;const [col,id]=b.dataset.xedit.split('|');
  const r=col==='progress'?S.progress:S[col].find(x=>x.id===id);if(!r)return;xe={col,id};
  $('#xeBody').innerHTML=(EDIT[col]||[]).filter(([k])=>!(col==='lessons'&&k.startsWith('journal.')&&!r.journal)&&!(col==='lessons'&&k==='cuesText'&&!r.journal)).map(([k,l,t],i)=>`<div class="field"><label class="lbl" for="xe${i}">${l}</label>${t==='area'?`<textarea id="xe${i}" data-k="${k}" style="min-height:${k==='a'||k==='text'||k==='analysis'||k==='evalText'?260:90}px">${esc(editGet(col,r,k))}</textarea>`:`<input id="xe${i}" data-k="${k}" type="${t==='date'?'date':'text'}" value="${esc(editGet(col,r,k))}">`}</div>`).join('')+(col==='matches'?'<p class="muted">게임 점수를 고치면 승패도 그 점수대로 다시 계산합니다. 포인트별 원인 기록은 그대로 둡니다.</p>':'');
  $('#xe').hidden=false});
const xeClose=()=>{$('#xe').hidden=true;xe=null};$('#xeX').onclick=$('#xeNo').onclick=xeClose;
$('#xeOk').onclick=async()=>{if(!xe)return;const {col,id}=xe;const r=col==='progress'?S.progress:S[col].find(x=>x.id===id);if(!r)return xeClose();
  for(const el of $$('#xeBody [data-k]')){const k=el.dataset.k,v=el.value;
    if(k==='gamesText'){const G=v.split(/[\s,]+/).map(s=>/^(\d+):(\d+)$/.exec(s)).filter(Boolean).map(m=>({me:+m[1],opp:+m[2]}));if(G.length){r.games=G;const w=G.filter(g=>g.me>g.opp).length;r.result=w>G.length-w?'W':'L'}}
    else if(k==='cuesText'){r.journal=r.journal||{};r.journal.cues=v.split('/').map(s=>s.trim()).filter(Boolean)}
    else if(k==='evalText'){r.eval=v.trim()?{...(r.eval||{}),text:v,at:r.eval?.at||new Date().toISOString()}:null}
    else if(k==='opp.div')setP(r,k,v?+v||v:'');else setP(r,k,v)}
  if(col==='progress')await save('progress');else await upsert(col,r);xeClose();toast('고쳤습니다');renderAll()};

/* ================= A4 이미지 ================= */
const SEASON=[null,{a:'#dfe9f3',b:'#ffffff',c:['#ffffff','#cfdde9'],k:'snow'},{a:'#e8eef5',b:'#fbe9ef',c:['#f6b9c9','#ffffff'],k:'blossom'},{a:'#f3f7e6',b:'#fde7ee',c:['#f7b2c4','#cfe8a9'],k:'blossom'},{a:'#fde8ef',b:'#fff7d6',c:['#f9c0d0','#ffe066'],k:'blossom'},{a:'#e3f2dc',b:'#fbe1ec',c:['#7cc36f','#f2849e'],k:'leaf'},{a:'#dcefe3',b:'#e3e8fb',c:['#5aa86a','#8fa3e8'],k:'leaf'},{a:'#cfe9d4',b:'#d9ecf7',c:['#2f8a4c','#6bb3d6'],k:'leaf'},{a:'#fff3c4',b:'#d8ecfb',c:['#f6c431','#7a5a2b'],k:'sun'},{a:'#dcecfb',b:'#fbe3f0',c:['#f08cbc','#c46fd1','#ffffff'],k:'blossom'},{a:'#fde6cf',b:'#fff1c9',c:['#d9532a','#f2a33a','#f5d04a'],k:'leaf'},{a:'#efe4d6',b:'#e9dfcf',c:['#a0623a','#c98d4b','#d9c19a'],k:'leaf'},{a:'#e4ebf2',b:'#f6f8fb',c:['#ffffff','#c9d6e3'],k:'snow'}];
const A4W=2480,A4H=3508,FONT='"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
function seedRand(s){return ()=>{s=(s*9301+49297)%233280;return s/233280}}
function drawBg(g,mon){const se=SEASON[mon];const gr=g.createLinearGradient(0,0,0,A4H);gr.addColorStop(0,se.a);gr.addColorStop(.5,'#ffffff');gr.addColorStop(1,se.b);g.fillStyle=gr;g.fillRect(0,0,A4W,A4H);
  const R=seedRand(mon*97+13);for(let i=0;i<70;i++){const top=i%2===0;const x=R()*A4W,y=top?R()*330:A4H-R()*330,s=18+R()*42;g.save();g.translate(x,y);g.rotate(R()*Math.PI*2);g.globalAlpha=.55+R()*.35;g.fillStyle=se.c[i%se.c.length];
    if(se.k==='snow'){g.beginPath();g.arc(0,0,s*.45,0,7);g.fill()}else if(se.k==='blossom'){for(let p=0;p<5;p++){g.rotate(Math.PI*2/5);g.beginPath();g.ellipse(0,s*.45,s*.28,s*.5,0,0,7);g.fill()}}
    else if(se.k==='sun'){g.beginPath();g.arc(0,0,s*.6,0,7);g.fill()}else{g.beginPath();g.ellipse(0,0,s*.35,s*.8,0,0,7);g.fill();g.strokeStyle='rgba(0,0,0,.15)';g.lineWidth=3;g.beginPath();g.moveTo(0,-s*.8);g.lineTo(0,s*.8);g.stroke()}g.restore()}}
function rr(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath()}
function wrap(g,text,w){const out=[];for(const para of String(text).split('\n')){if(!para.trim()){out.push('');continue}let line='';for(const ch of para){const t=line+ch;if(g.measureText(t).width>w&&line){out.push(line);line=ch.trim()?ch:''}else line=t}out.push(line)}return out}
function a4Render(title,sub,blocks){const pages=[];const X=170,W=A4W-340,TOP=430,BOT=A4H-360;const mon=new Date().getMonth()+1;
  const mk=()=>{const c=document.createElement('canvas');c.width=A4W;c.height=A4H;const g=c.getContext('2d');drawBg(g,mon);g.fillStyle='rgba(255,255,255,.94)';rr(g,110,250,A4W-220,A4H-500,48);g.fill();g.strokeStyle='#e2dcdb';g.lineWidth=4;g.stroke();
    g.fillStyle='#1b1718';g.font=`900 104px ${FONT}`;g.fillText(title,X,215);g.fillStyle='#6c6264';g.font=`500 46px ${FONT}`;pages.push({c,g});return {c,g}};
  let {g}=mk(),y=TOP;const need=h=>{if(y+h>BOT){({g}=mk());y=TOP}};
  g.fillStyle='#b8202f';g.font=`700 50px ${FONT}`;g.fillText(sub,X,y+20);y+=110;
  blocks.forEach((b,bi)=>{g.font=`800 60px ${FONT}`;need(170);g.fillStyle='#b8202f';rr(g,X,y,92,92,20);g.fill();g.fillStyle='#fff';g.textAlign='center';g.fillText(String(bi+1),X+46,y+68);g.textAlign='left';g.fillStyle='#1b1718';g.fillText(b.h,X+122,y+68);y+=140;
    if(b.rows){const cols=b.head.length,cw0=W*.36,cw=(W-cw0)/(cols-1);const row=(cells,bold,bg)=>{need(84);if(bg){g.fillStyle='#efe9e8';g.fillRect(X,y,W,80)}g.fillStyle=bold?'#6c6264':'#1b1718';g.font=`${bold?700:500} 44px ${FONT}`;cells.forEach((t,i)=>{let s=String(t);const mw=(i?cw:cw0)-30;while(g.measureText(s).width>mw&&s.length>1)s=s.slice(0,-1);g.textAlign=i?'right':'left';g.fillText(s,i?X+cw0+cw*i-20:X+16,y+56)});g.textAlign='left';g.strokeStyle='#e2dcdb';g.lineWidth=3;g.beginPath();g.moveTo(X,y+80);g.lineTo(X+W,y+80);g.stroke();y+=84};
      row(b.head,true,true);b.rows.forEach(r=>row(r,false,false));y+=50}
    if(b.text){g.font=`400 46px ${FONT}`;for(const ln of wrap(g,b.text,W-20)){need(72);g.fillStyle='#1b1718';g.fillText(ln,X+10,y+52);y+=ln?72:36}y+=50}});
  const n=pages.length;pages.forEach((p,i)=>{p.g.fillStyle='#6c6264';p.g.font=`500 40px ${FONT}`;p.g.fillText(`${today().replace(/-/g,'.')} · 전형노트${S.profile.name?' · '+S.profile.name:''}`,X,A4H-185);p.g.textAlign='right';p.g.fillText(`${n>1?(i+1)+'/'+n+' · ':''}제작 홍진선`,A4W-X,A4H-185);p.g.textAlign='left';
    const st=roadSteps();if(st.length&&i===n-1){p.g.font=`700 40px ${FONT}`;let x=X;st.forEach((s,k)=>{const w=p.g.measureText(s).width+48;p.g.fillStyle=k===0?'#b8202f':'rgba(255,255,255,.85)';rr(p.g,x,A4H-150,w,68,14);p.g.fill();p.g.fillStyle=k===0?'#fff':'#6c6264';p.g.fillText(s,x+24,A4H-102);x+=w+14})}});
  return pages.map(p=>p.c)}
function a4Show(box,canvases,base){const urls=canvases.map(c=>c.toDataURL('image/png'));
  $(box).innerHTML=`<div class="a4prev">${urls.map((u,i)=>`<figure><img src="${u}" alt="${i+1}쪽" data-a4open="${i}"><figcaption><span>${canvases.length>1?(i+1)+'/'+canvases.length:'1쪽'}</span><a class="btn ghost small" href="${u}" download="${base}${canvases.length>1?'_'+(i+1):''}.png">저장</a></figcaption></figure>`).join('')}</div><div class="row"><button class="btn small" type="button" data-a4pdf>PDF 보내기</button>${navigator.canShare?'<button class="btn ghost small" type="button" data-a4share>이미지 보내기</button>':''}</div><p class="muted">휴대폰에서 '저장'이 안 되면 이미지를 눌러 크게 연 뒤 길게 눌러 저장하세요.</p>`;
  $(box).onclick=async e=>{const im=e.target.closest('[data-a4open]');if(im){const w=window.open();if(w){w.document.write(`<title>${base}</title><body style="margin:0;background:#333"><img src="${urls[+im.dataset.a4open]}" style="width:100%">`)}else location.href=urls[+im.dataset.a4open];return}
    const pb=e.target.closest('[data-a4pdf]');if(pb){pb.disabled=true;try{await sendFile(await pdfFromCanvases(canvases),base+'.pdf',base)}catch(x){toast('PDF를 만들지 못했습니다')}pb.disabled=false;return}
    if(e.target.closest('[data-a4share]')){try{const files=await Promise.all(canvases.map((c,i)=>new Promise(r=>c.toBlob(b=>r(new File([b],`${base}${canvases.length>1?'_'+(i+1):''}.png`,{type:'image/png'})),'image/png'))));if(navigator.canShare({files}))await navigator.share({files,title:base});else toast('이 휴대폰은 이미지 공유를 지원하지 않습니다')}catch(x){}}}}
$('#iMake').onclick=async()=>{const f=val('iFrom'),t=val('iTo'),pick=new Set($$('#iItems input:checked').map(x=>x.value));const s=stats(f,t);if(!s.n&&!pick.has('eval')){toast('이 기간에 경기가 없습니다');return}
  await document.fonts?.ready;const B=[];const tb=(o)=>Object.entries(o).sort((a,b)=>b[1].n-a[1].n).map(([k,v])=>[k,v.n,v.w,pct(v.w,v.n)+'%',v.sw+':'+v.sl]);
  if(pick.has('kpi')&&s.n)B.push({h:'요약 지표',rows:[['경기',`${s.w}승 ${s.n-s.w}패`,`${pct(s.w,s.n)}%`],['게임 득실',`${s.sw}:${s.sl}`,`${pct(s.sw,s.sw+s.sl)}%`],['2점 차 이내 게임',`${s.closeW}/${s.close}`,`${pct(s.closeW,s.close)}%`],['풀게임 경기',`${s.lastW}/${s.last}`,`${pct(s.lastW,s.last)}%`]],head:['항목','기록','비율']});
  if(pick.has('div')&&s.n)B.push({h:'상대 부수별',head:['상대','경기','승','승률','게임'],rows:tb(s.by.div).sort((a,b)=>divKey(a[0])-divKey(b[0]))});
  if(pick.has('type')&&s.n)B.push({h:'상대 유형별',head:['상대','경기','승','승률','게임'],rows:[...tb(s.by.hand),...tb(s.by.grip),...tb(s.by.style)]});
  if(pick.has('games')&&s.n)B.push({h:'경기 목록',head:['날짜·상대','결과','게임 점수'],rows:s.M.map(m=>[`${dLabel(m.date)} ${m.opp.name}`,m.result==='W'?'승':'패',m.games.map(g=>g.me+':'+g.opp).join(' ')])});
  if(pick.has('pat')&&s.agg.games)B.push({h:'득점 패턴',head:['패턴','실행','득점','적용'],rows:[1,2,3].map(n=>[`${n}순위 ${patNames()[n-1]}`,s.agg.pat[n].t,s.agg.pat[n].w,applyLv(s.agg.pat[n],s.agg.games)])});
  if(pick.has('weak')&&s.agg.games)B.push({h:'약점·실점 원인',head:['원인','횟수'],rows:[...weakNames().map((w,i)=>[`${CIRC[i]} ${w}`,s.agg.loss['w'+(i+1)]||0]),...Object.entries(s.agg.loss).filter(([k])=>!/^w\d$/.test(k)).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([k,c])=>[lossLabel(k),c])]});
  if(pick.has('eval')&&S.progress?.text)B.push({h:`AI 진척 평가 (${fmtAt(S.progress.at)})`,text:stripScores(S.progress.text)});
  if(!B.length){toast('넣을 내용이 없습니다');return}
  const cs=a4Render(`${S.profile.name||'나의'} 전형 진척`,`${f?dLabel(f):'처음'} ~ ${dLabel(t||today())} · ${S.profile.styleT||''}`,B);a4Show('#iOut',cs,`전형노트_진척_${today().replace(/-/g,'')}`)};
let jMode='brief';segPick('#jMode',v=>jMode=v);['jFrom','jTo'].forEach(i=>$('#'+i).addEventListener('change',jCountUpd));
function jSel(){const f=val('jFrom'),t=val('jTo');return S.lessons.filter(l=>inRange(l.date,f,t)).sort((a,b)=>a.date<b.date?-1:1)}
function jCountUpd(){$('#jCount').textContent=`일지 ${jSel().length}개`}
$('#jMake').onclick=async()=>{const L=jSel();if(!L.length){toast('이 기간에 일지가 없습니다');return}await document.fonts?.ready;
  const B=L.map(l=>{const j=l.journal;const h=`${dLabel(l.date)} ${l.type==='practice'?'연습':'레슨'}${l.round?' '+l.round+'회차':''}${(j?.cues||[]).length?' · “'+j.cues.join('” “')+'”':''}`;
    if(!j)return {h,text:l.memo};
    const parts=jMode==='brief'?[j.goal&&'목표: '+j.goal,(j.trainings||[]).length&&'훈련: '+j.trainings.map(t=>t.name+(t.result?'('+t.result+')':'')).join(', '),j.good&&'잘된 것: '+j.good,j.fail&&'실패: '+j.fail,j.apply&&'적용 수준: '+j.apply,(j.homework||[]).length&&'숙제: '+j.homework.map(x=>`${x.task} ${x.reps||''}`).join(', ')]
      :[j.goal&&'목표: '+j.goal,...(j.trainings||[]).map((t,i)=>`훈련 ${i+1}. ${t.name}${t.course?' / '+t.course:''}${t.step?'\n  스텝: '+t.step:''}${t.stroke?'\n  타구: '+t.stroke:''}${t.result?'\n  결과: '+t.result:''}`),j.good&&'잘된 동작: '+j.good+(j.goodWhy?' '+j.goodWhy:''),j.fail&&'실패와 원인: '+j.fail+' '+(j.failCause||''),j.coach&&'코치 피드백: '+j.coach,j.game&&`연습게임(${j.apply||''}): `+j.game,j.next&&'다음 요청: '+j.next,(j.homework||[]).length&&'숙제: '+j.homework.map(x=>`□ ${x.task} ${x.how||''} ${x.reps||''}`).join('\n'),j.body&&'몸 관리: '+j.body];
    return {h,text:parts.filter(Boolean).join('\n')}});
  const cs=a4Render(`${S.profile.name||'나의'} 레슨·연습 일지`,`${dLabel(L[0].date)} ~ ${dLabel(L[L.length-1].date)} · ${jMode==='brief'?'요약':'상세'}`,B);a4Show('#jOut',cs,`전형노트_일지_${today().replace(/-/g,'')}`)};

/* ================= 보낼 내용 ================= */
function shareText(k,id){const who=S.profile.name?' · '+S.profile.name:'';const H=t=>`[전형노트${who}] ${t}`;
  if(k==='lesson'){const l=S.lessons.find(x=>x.id===id);if(!l)return null;const j=l.journal;const title=`${dLabel(l.date)} ${l.type==='practice'?'연습':'레슨'}${l.round?' '+l.round+'회차':''} 일지`;
    const L=j?[(j.cues||[]).length&&'핵심 교정어: '+j.cues.join(' / '),j.goal&&'목표: '+j.goal,(j.trainings||[]).length&&'훈련: '+j.trainings.map(t=>t.name+(t.result?'('+t.result+')':'')).join(', '),j.good&&'잘된 점: '+[j.good,j.goodWhy].filter(Boolean).join(' '),j.fail&&'실패와 원인: '+[j.fail,j.failCause].filter(Boolean).join(' '),j.coach&&'코치 피드백: '+j.coach,j.game&&'연습게임: '+j.game,j.apply&&'적용 수준: '+j.apply,j.next&&'다음 레슨 요청: '+j.next,(j.homework||[]).length&&'숙제:\n'+j.homework.map(h=>`- ${h.task} ${h.how||''} ${h.reps||''}`.trim()).join('\n'),j.body&&'몸 관리: '+j.body].filter(Boolean):['메모: '+l.memo];
    return {title,text:H(title)+'\n\n'+L.join('\n'),blocks:[{h:'일지 내용',text:L.join('\n')}],file:`전형노트_일지_${l.date.replace(/-/g,'')}`}}
  if(k==='progress'){const p=S.progress;if(!p?.text)return null;const sc=parseScores(p.text);const title=`진척 평가 ${fmtAt(p.at)}`;const body=(sc?`서브·리시브 ${sc.near}/5 · 랠리 연결 ${sc.hold}/5 · 결정력 ${sc.fin}/5 · 승급 준비도 ${sc.promo}%\n\n`:'')+stripScores(p.text);
    return {title,text:H(title)+'\n\n'+body,blocks:[{h:'AI 진척 평가',text:body}],file:`전형노트_진척평가_${today().replace(/-/g,'')}`}}
  if(k==='analysis'){const a=S.analyses.find(x=>x.id===id);if(!a)return null;const body=(a.q?'질문: '+a.q+'\n\n':'')+stripScores(a.text);
    return {title:'세부 분석 · '+a.title,text:H('세부 분석 · '+a.title)+'\n\n'+body,blocks:[{h:a.title,text:body}],file:`전형노트_분석_${ldate(a.at).replace(/-/g,'')}`}}
  if(k==='qa'){const q=S.qa.find(x=>x.id===id);if(!q)return null;return {title:'탁구 Q&A',text:H('탁구 Q&A · '+q.cat)+'\n\nQ. '+q.q+'\n\nA. '+q.a}}
  if(k==='match'){const m=S.matches.find(x=>x.id===id);if(!m)return null;const sc=`${m.games.filter(g=>g.me>g.opp).length}:${m.games.filter(g=>g.opp>g.me).length}`;
    const t=`${dLabel(m.date)} ${m.kind} vs ${m.opp.name}${m.opp.div?' ('+divLabel(m.opp)+')':''}`;return {title:t,text:H(t)+`\n${m.result==='W'?'승':'패'} ${sc} · ${m.games.map(g=>g.me+':'+g.opp).join(' ')}`+(m.hc?.n?` · ${hcLabel(m.hc)}`:'')+(m.memo?'\n메모: '+m.memo:'')}}
  if(k==='video'){const v=S.videos.find(x=>x.id===id);if(!v)return null;return {title:v.title,text:H('영상 분석 · '+v.title)+`\n${dLabel(v.date)} · ${v.focus}`+(v.note?'\n내 메모: '+v.note:'')+(v.analysis?'\n\n'+v.analysis:'')}}
  return null}
function showCopy(t){$('#xeT').textContent='복사해서 보내기';$('#xeBody').innerHTML='<p class="muted">아래 글을 길게 눌러 전체 선택 → 복사한 뒤 카카오톡이나 문자에 붙여 넣으세요.</p><textarea readonly style="min-height:260px" id="cpBox"></textarea>';$('#cpBox').value=t;$('#xeOk').hidden=true;$('#xe').hidden=false;xe=null;setTimeout(()=>{try{$('#cpBox').select()}catch(e){}},50)}
$('#xeNo').addEventListener('click',()=>{$('#xeOk').hidden=false});$('#xeX').addEventListener('click',()=>{$('#xeOk').hidden=false});
async function copyText(t){try{await navigator.clipboard.writeText(t);toast('복사했습니다. 카카오톡이나 문자에 붙여 넣으세요')}catch(e){showCopy(t)}}
function dataBytes(u){const b=atob(u.split(',')[1]);const a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a}
async function pdfFromCanvases(cs){const enc=new TextEncoder(),parts=[],offs=[];let len=0;const push=x=>{const b=typeof x==='string'?enc.encode(x):x;parts.push(b);len+=b.length};
  push('%PDF-1.4\n');let id=3;const pages=cs.map(c=>({pid:id++,iid:id++,cid:id++,jpg:dataBytes(c.toDataURL('image/jpeg',.86)),w:c.width,h:c.height}));
  const obj=(n,f)=>{offs[n]=len;push(n+' 0 obj\n');f();push('\nendobj\n')};
  obj(1,()=>push('<< /Type /Catalog /Pages 2 0 R >>'));obj(2,()=>push(`<< /Type /Pages /Kids [${pages.map(p=>p.pid+' 0 R').join(' ')}] /Count ${pages.length} >>`));
  for(const p of pages){obj(p.pid,()=>push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${p.iid} 0 R >> >> /Contents ${p.cid} 0 R >>`));
    obj(p.iid,()=>{push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>\nstream\n`);push(p.jpg);push('\nendstream')});
    const st='q 595.28 0 0 841.89 0 0 cm /Im0 Do Q';obj(p.cid,()=>push(`<< /Length ${st.length} >>\nstream\n${st}\nendstream`))}
  const xref=len;push(`xref\n0 ${id}\n0000000000 65535 f \n`);for(let i=1;i<id;i++)push(String(offs[i]).padStart(10,'0')+' 00000 n \n');
  push(`trailer\n<< /Size ${id} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);return new Blob(parts,{type:'application/pdf'})}
async function shareToPdf(k,id){const t=shareText(k,id);if(!t?.blocks)return null;await document.fonts?.ready;const cs=a4Render(t.title,`${S.profile.name||''} · 전형노트`,t.blocks);return {blob:await pdfFromCanvases(cs),name:t.file+'.pdf',title:t.title}}

/* ================= 보내기·음성 입력 (설치판) ================= */
const shareBtns=(k,id,pdf)=>`<button class="btn ghost small" type="button" data-send="${k}|${id}">보내기</button>${pdf?`<button class="btn ghost small" type="button" data-sendpdf="${k}|${id}">PDF 보내기</button>`:''}`;
async function sendText(title,text){if(navigator.share){try{await navigator.share({title,text});return}catch(e){if(e.name==='AbortError')return}}await copyText(text)}
async function sendFile(blob,name,title){let f=null;try{f=new File([blob],name,{type:blob.type})}catch(e){}
  if(f&&navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f],title});return}catch(e){if(e.name==='AbortError')return}}
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},4000);toast('파일을 저장했습니다. 카카오톡 채팅방에서 + → 파일로 보내세요')}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-send],[data-sendpdf]');if(!b)return;const [k,id]=(b.dataset.send||b.dataset.sendpdf).split('|');
  if(b.dataset.send){const t=shareText(k,id);if(t)await sendText(t.title,t.text);return}
  b.disabled=true;const old=b.textContent;b.textContent='PDF 만드는 중…';try{const r=await shareToPdf(k,id);if(r)await sendFile(r.blob,r.name,r.title)}catch(x){toast('PDF를 만들지 못했습니다')}b.disabled=false;b.textContent=old});
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;let micRec=null;
function micSetup(){if(!SR)return;for(const id of ['lMemo','qText','vNote','libBody']){const ta=$('#'+id);if(!ta||ta.dataset.micok)continue;ta.dataset.micok=1;
  ta.insertAdjacentHTML('afterend',`<div class="row"><button class="btn ghost small" type="button" data-mic="${id}">음성 입력</button><span class="muted" data-micst="${id}"></span></div>`)}}
function micToggle(id,b){if(micRec){try{micRec.stop()}catch(e){}return}const ta=$('#'+id),st=$(`[data-micst="${id}"]`);const r=new SR();r.lang='ko-KR';r.interimResults=true;r.continuous=true;let base=ta.value;
  r.onresult=ev=>{let fin='',tmp='';for(let i=ev.resultIndex;i<ev.results.length;i++){const t=ev.results[i][0].transcript;if(ev.results[i].isFinal)fin+=t;else tmp+=t}
    if(fin.trim()){base=(base&&!/\s$/.test(base)?base+' ':base)+fin.trim();ta.value=base}st.textContent=tmp?'… '+tmp:'듣는 중 · 다 말하면 멈추기를 누르세요'};
  r.onerror=ev=>{st.textContent=ev.error==='not-allowed'||ev.error==='service-not-allowed'?'마이크 사용을 허용해 주세요. 안 되면 키보드의 마이크 버튼을 쓰세요.':ev.error==='no-speech'?'말소리가 들리지 않았습니다.':'음성 입력이 멈췄습니다. 키보드의 마이크 버튼을 써도 됩니다.'};
  r.onend=()=>{micRec=null;b.textContent='음성 입력';if(/^(…|듣는 중)/.test(st.textContent))st.textContent='';ta.dispatchEvent(new Event('input'))};
  try{r.start();micRec=r;b.textContent='멈추기';st.textContent='듣는 중 · 다 말하면 멈추기를 누르세요'}catch(x){st.textContent='음성 입력을 시작하지 못했습니다. 키보드의 마이크 버튼을 쓰세요.'}}
document.addEventListener('click',e=>{const b=e.target.closest('[data-mic]');if(b)micToggle(b.dataset.mic,b)});
micSetup();

/* ================= 설정 ================= */
const PF=[['pName','name'],['pBirth','birth'],['pSex','sex'],['pStart','start'],['pHand','hand'],['pGrip','grip'],['pStyleT','styleT'],['pCat','cat'],['pDiv','div'],['pNextCat','nextCat'],['pNextDiv','nextDiv'],['pLevel','level'],['pRoad','road'],['pGoal','goal'],['pMain','main'],['pModels','models'],['pCoach','coach'],['pLessonDay','lessonDay'],['pCoachNote','coachNote'],['pBody','body']];
function fillSettings(){const p=S.profile;if(!p.name&&S.license?.name)$('#pName').value=S.license.name;PF.forEach(([id,k])=>{if(p[k]!=null&&p[k]!=='')$('#'+id).value=p[k]});[1,2,3].forEach(i=>$('#pPat'+i).value=(p.pats||[])[i-1]||'');[1,2,3,4].forEach(i=>$('#pWk'+i).value=(p.weaks||[])[i-1]||'');
  segSet('#aiProv',S.ai.prov);$('#aiKey').value=S.ai.key||'';$('#aiModel').value=S.ai.model||'';aiProvUI()}
function aiProvUI(){const pv=PROV[curProv()];$('#aiHelp').textContent=pv.help;$('#aiKey').placeholder=pv.ph;$('#aiModel').placeholder='기본: '+pv.def}
const curProv=()=>$('#aiProv .on')?.dataset.v||'openai';
segPick('#aiProv',()=>{$('#aiModel').value='';$('#aiModels').innerHTML='';aiProvUI()});
$('#pSave').onclick=async()=>{const p={};PF.forEach(([id,k])=>p[k]=val(id));p.pats=[1,2,3].map(i=>val('pPat'+i));p.weaks=[1,2,3,4].map(i=>val('pWk'+i));if(!p.name){toast('이름이나 별명을 적어 주세요');$('#pName').focus();return}
  if(p.birth&&!/^\d{4}$/.test(p.birth)){toast('출생연도는 네 자리 숫자로 적어 주세요');return}
  const first=!S.profile.saved;S.profile={...p,saved:true};await save('profile');toast('내 정보를 저장했습니다');renderAll();
  if(first&&!aiReady()){$('#aiKey').scrollIntoView({behavior:'smooth',block:'center'})}};
$('#aiSave').onclick=async()=>{const key=val('aiKey');if(!key){toast('API 키를 붙여 넣어 주세요');return}S.ai={prov:curProv(),key,model:val('aiModel')};await save('ai');const out=$('#aiMsg');out.innerHTML='<p class="muted">연결을 확인하는 중…</p>';
  try{const r=await ask('탁구 코치로서 "연결되었습니다"라고 한 문장으로만 답하라.',{maxTokens:60});out.innerHTML=`<p class="ok">연결되었습니다 · ${esc(PROV[S.ai.prov].name)} · ${esc(S.ai.model||PROV[S.ai.prov].def)}</p><p class="muted">AI 답: ${esc(cut(r,80))}</p>`;
    if(S.profile.saved&&location.hash==='#settings'&&!$('#welcome').hidden){setTimeout(()=>{location.hash='#match'},1200)}}
  catch(e){out.innerHTML=aiFail(e)+'<p class="muted">키는 저장해 두었습니다. 내용을 고친 뒤 다시 눌러 주세요.</p>'}renderSettings()};
$('#aiDel').onclick=async()=>{S.ai={...S.ai,key:''};await save('ai');$('#aiKey').value='';$('#aiMsg').innerHTML='<p class="muted">키를 지웠습니다.</p>'};
$('#aiList').onclick=async()=>{const key=val('aiKey');if(!key){toast('먼저 API 키를 넣어 주세요');return}const keep=S.ai;S.ai={prov:curProv(),key,model:''};
  try{const ids=await listModels();$('#aiModels').innerHTML=ids.map(i=>`<option value="${esc(i)}">`).join('');$('#aiMsg').innerHTML=`<p class="muted">쓸 수 있는 모델 ${ids.length}개를 불러왔습니다. 모델 칸을 눌러 고르세요.</p>`;$('#aiModel').focus()}catch(e){$('#aiMsg').innerHTML=aiFail(e)}S.ai=keep};
function renderSettings(){$('#welcome').hidden=!!(S.profile.saved&&aiReady());const L=S.license;
  $('#licInfo').innerHTML=L?`<div class="box"><div><b>${esc(L.name)}</b> 님 사용 허락</div><div class="muted">발급 ${esc(L.issued||'')} · 코드 번호 ${esc(L.id||'')} · 앱 ${APP_VER}</div></div>`:'';
  const n=COLS.reduce((s,k)=>s+S[k].length,0);$('#bkInfo').textContent=`저장된 기록 ${n}개 · ${S.lastBackup?'마지막 백업 '+fmtAt(S.lastBackup):'아직 백업한 적 없음'}`}
$('#bkOut').onclick=async()=>{const data={app:'jeonhyeong-note',v:1,exported:new Date().toISOString(),profile:S.profile,ai:{prov:S.ai.prov,model:S.ai.model},progress:S.progress,gearReview:S.gearReview};COLS.forEach(k=>data[k]=S[k]);
  const blob=new Blob([JSON.stringify(data)],{type:'application/json'}),name=`전형노트_백업_${today().replace(/-/g,'')}.json`;let done=false;
  try{const file=new File([blob],name,{type:'application/json'});if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:name});done=true}}catch(e){if(e.name==='AbortError')return}
  if(!done){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},2000)}
  S.lastBackup=new Date().toISOString();await save('lastBackup');$('#bkMsg').innerHTML=`<p class="ok">${esc(name)} 파일을 만들었습니다. 안전한 곳에 보관하세요.</p>`;renderSettings();backupNag()};
let bkData=null;
$('#bkIn').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const d=JSON.parse(await f.text());if(d.app!=='jeonhyeong-note')throw 0;bkData=d;
  const n=COLS.reduce((s,k)=>s+(d[k]||[]).length,0);$('#bkMsg').innerHTML=`<div class="confirm">${esc(fmtAt(d.exported))} 백업 · 기록 ${n}개. 어떻게 가져올까요?<button class="btn small" type="button" data-bk="merge">지금 기록에 합치기</button><button class="btn small" type="button" data-bk="replace">백업으로 바꾸기</button><button class="btn ghost small" type="button" data-bk="no">취소</button></div>`}
  catch(x){$('#bkMsg').innerHTML='<p class="notice">전형노트 백업 파일이 아닙니다.</p>'}});
$('#bkMsg').addEventListener('click',async e=>{const b=e.target.closest('[data-bk]');if(!b||!bkData)return;const m=b.dataset.bk;if(m==='no'){bkData=null;$('#bkMsg').innerHTML='';return}
  for(const k of COLS){const inc=bkData[k]||[];if(m==='replace')S[k]=inc;else{const map=new Map(S[k].map(x=>[x.id,x]));inc.forEach(x=>map.set(x.id,x));S[k]=[...map.values()]}await save(k)}
  if(m==='replace'||!S.profile.saved){if(bkData.profile){S.profile=bkData.profile;await save('profile')}if(bkData.progress){S.progress=bkData.progress;await save('progress')}if(bkData.gearReview){S.gearReview=bkData.gearReview;await save('gearReview')}}
  bkData=null;$('#bkMsg').innerHTML='<p class="ok">백업을 가져왔습니다.</p>';fillSettings();renderAll();backupNag()});
$('#rsBox').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;
  if(b.id==='rsBtn')$('#rsBox').innerHTML='<div class="confirm">이 휴대폰의 모든 기록과 설정을 지웁니다. 되돌릴 수 없습니다.<button class="btn small" type="button" id="rsOk">모두 지우기</button><button class="btn ghost small" type="button" id="rsNo">취소</button></div>';
  else if(b.id==='rsNo')$('#rsBox').innerHTML='<button class="btn ghost" type="button" id="rsBtn">모든 기록 지우기</button>';
  else if(b.id==='rsOk'){const lic=S.license;await DB.clear();await DB.set('license',lic);location.reload()}});

/* ================= 시작 ================= */
if('serviceWorker' in navigator&&location.protocol==='https:'){addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}))}
lSetType();boot();

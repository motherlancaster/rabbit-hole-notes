import * as auth from '@netlify/identity';
import * as vault from './vault.js';
const $=i=>document.getElementById(i),main=document.querySelector('main'),root=document.documentElement;
const ic=(d)=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const P={right:'<path d="m9 5 7 7-7 7"/>',fold:'<path d="M4 12h16M8 4l4 4 4-4M8 20l4-4 4 4"/>',unfold:'<path d="M4 12h16M8 7l4-4 4 4M8 17l4 4 4-4"/>',look:'<path d="M12 3a9 9 0 1 0 0 18c2 0 2-1.500 1.500-2.500-.8-1.500.2-2.500 1.500-2.500h2a4 4 0 0 0 4-4c0-5-4-9-9-9z"/><path d="M7.500 12h.01M9.500 7.800h.01M14.500 7.800h.01"/>',more:'<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',today:'<path d="M4 6h16v14H4zM4 10.500h16M8 3v4M16 3v4"/>',out:'<path d="M20 5H4M20 19H4M20 12h-9M7 9l-3 3 3 3"/>',in:'<path d="M20 5H4M20 19H4M20 12h-9M4 9l3 3-3 3"/>',up:'<path d="M12 19V5M6 11l6-6 6 6"/>',down:'<path d="M12 5v14M6 13l6 6 6-6"/>',pic:'<path d="M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4"/><path d="M15.500 9h.01" stroke-width="2.500"/>',link:'<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',done:'<path d="m5 13 4 4L19 7"/>',del:'<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',undo:'<path d="M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3"/>',redo:'<path d="m16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h3"/>',col:'<path d="m6 17 6-13 6 13M8.200 12.500h7.600"/><path d="M4 21h16" stroke="var(--ac)" stroke-width="3"/>',x:'<path d="M6 6l12 12M18 6 6 18"/>',plus:'<path d="M12 5v14M5 12h14"/>'};
for(const [i,l] of [['today','Today'],['fold','Fold all'],['unfold','Open all'],['look','Look'],['more','More']]){$(i).innerHTML=ic(P[i])+`<span>${l}</span>`;$(i).ariaLabel=l}

const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const ls={get(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}},set(k,v){try{v==null?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}}};
const isMac=/Mac|iP(hone|ad)/.test(navigator.platform);

/* ---------- toast ---------- */
let tt;
const toast=(m,label,fn)=>{const t=$('toast');t.textContent=m;if(label){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{t.hidden=true;fn()};t.append(b)}else t.style.paddingRight='';t.hidden=false;clearTimeout(tt);tt=setTimeout(()=>t.hidden=true,label?8000:4500)};

/* ---------- text: only this small set of tags is ever stored or shown ---------- */
const COL=['ink','red','orange','gold','green','teal','blue','purple','pink'];
const TAG={B:'b',STRONG:'b',I:'i',EM:'i',U:'u',INS:'u',S:'s',STRIKE:'s',DEL:'s',CODE:'code'};
const okUrl=u=>/^(https?:\/\/|mailto:)/i.test(u||'');
const clean=(el,ext)=>{let o='';
  for(const c of el.childNodes){
    if(c.nodeType===3){let t=c.data.replace(/\u200b/g,'');if(ext)t=t.replace(/\s+/g,' ');o+=esc(t);continue}
    if(c.nodeType!==1||/^(SCRIPT|STYLE|TITLE|HEAD|META|LINK|TEMPLATE|SVG)$/i.test(c.tagName))continue;
    const n=c.tagName;
    if(n==='BR'){o+='<br>';continue}
    const inner=clean(c,ext);if(!inner)continue;
    const col=COL.find(k=>c.classList.contains('c-'+k));
    if(n==='A'&&okUrl(c.getAttribute('href')))o+=`<a href="${esc(c.getAttribute('href'))}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
    else if((n==='SPAN'||n==='MARK')&&col&&!ext)o+=`<${n.toLowerCase()} class="c-${col}">${inner}</${n.toLowerCase()}>`;
    else if(TAG[n]&&!(n==='B'&&c.style.fontWeight==='normal'))o+=`<${TAG[n]}>${inner}</${TAG[n]}>`;
    else o+=(/^(DIV|P|LI|H\d)$/.test(n)&&o&&!ext?'<br>':'')+inner;
  }return o};
const dom=h=>new DOMParser().parseFromString('<!DOCTYPE html><body>'+h,'text/html').body;
const safe=t=>t.includes('<')?clean(dom(t)):t;
const plain=t=>!/[<&]/.test(t)?t:dom(t.replace(/<br>/g,'\n')).textContent;
const read=el=>{const h=clean(el);return h.replace(/<br>/g,'')===''?'':h};
const paint=(el,t)=>{el.innerHTML=safe(t);tidy(el)};
const tidy=el=>{for(const a of el.querySelectorAll('a'))a.contentEditable='false';if(el.lastChild?.nodeName==='A')el.append('\u200b')};
const URLRE=/(?:https?:\/\/|www\.)[^\s<>"]*[^\s<>".,;:!?)\]']/i;
const linkText=t=>{let o='',m;while(m=URLRE.exec(t)){o+=esc(t.slice(0,m.index))+`<a href="${esc((/^w/i.test(m[0])?'https://':'')+m[0])}">${esc(m[0])}</a>`;t=t.slice(m.index+m[0].length)}return o+esc(t)};
const linkify=el=>{let hit=false;const w=document.createTreeWalker(el,4),ts=[];while(w.nextNode())if(!w.currentNode.parentElement.closest('a'))ts.push(w.currentNode);
  for(let t of ts){let m;while(t&&(m=URLRE.exec(t.data))){const rest=t.splitText(m.index+m[0].length),mid=t.splitText(m.index),a=document.createElement('a');a.href=(/^w/i.test(m[0])?'https://':'')+m[0];a.target='_blank';a.rel='noopener noreferrer';a.contentEditable='false';a.textContent=mid.data;mid.replaceWith(a);t=rest;hit=true}}
  if(hit)tidy(el);return hit};

/* ---------- notes: id -> {p parent, o order, t text, c folded, d done, k color, h big, im pictures, x stamp} ---------- */
const N=new Map(),blank={p:'root',o:'V',t:'',c:0,d:0,k:'',h:0,im:[],x:0};
const TITLE='My brain dump';
let zoom='root',query='',idx=null,ghost=null;
const node=id=>N.get(id)||(id==='root'?{...blank,p:'',t:TITLE}:null);
const uid=()=>'n'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const D='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const step=(s,by)=>{let v=0;for(const c of s.slice(0,4).padEnd(4,'0'))v=v*62+D.indexOf(c);v+=by;if(v<=0||v>=62**4)return null;let r='';for(let i=0;i<4;i++){r=D[v%62]+r;v=Math.floor(v/62)}return r.replace(/0+$/,'')};
const between=(a,b)=>{ // a key that sorts between two neighbours
  if(!a&&!b)return 'V';
  if(!b){const s=step(a,1);if(s)return s}
  if(!a){const s=step(b,-1);if(s)return s}
  a=a||'';if(b&&a>=b)b=null;let r='';
  for(let i=0;;i++){const x=i<a.length?D.indexOf(a[i]):0,y=b?(i<b.length?D.indexOf(b[i]):0):62;
    if(x===y){r+=D[x];continue}
    const m=b?(x+y)>>1:x+1;if(m>x&&m<62)return r+D[m];
    r+=D[x];b=null}};
const build=()=>{idx=new Map();const put=(p,id)=>{idx.has(p)?idx.get(p).push(id):idx.set(p,[id])};
  for(const [id,n] of N)if(id!=='root')put(n.p,id);
  const cmp=(a,b)=>{const x=N.get(a).o,y=N.get(b).o;return x<y?-1:x>y?1:a<b?-1:1};
  for(const l of idx.values())l.sort(cmp);
  // anything two devices managed to orphan shows up at the top level instead of vanishing
  const seen=new Set(['root']);const walk=s=>{const q=[s];while(q.length)for(const k of idx.get(q.pop())||[])if(!seen.has(k)){seen.add(k);q.push(k)}};walk('root');
  for(const [id,n] of N)if(!seen.has(id)&&(!N.has(n.p))){seen.add(id);put('root',id);walk(id)}
  for(const [id,n] of N)if(!seen.has(id)){idx.set(n.p,(idx.get(n.p)||[]).filter(k=>k!==id));seen.add(id);put('root',id);walk(id)}
  };
const kids=id=>{if(!idx)build();return idx.get(id)||[]};
const par=id=>{const p=N.get(id)?.p;return p==='root'||N.has(p)?p:'root'};
const under=(id,a=[])=>{const q=[id];while(q.length){const k=q.pop();a.push(k);q.push(...kids(k))}return a};
const inside=(id,anc)=>{for(let g=0;id&&id!=='root'&&g<5000;g++){if(id===anc)return true;id=par(id)}return id===anc};

/* ---------- changes and undo ---------- */
let group=null,undos=[],redos=[],lastType=null;
const put=(id,patch)=>{const b=N.get(id)||null;
  if(group&&!group.was.has(id))group.was.set(id,b);
  if(ghost){const g=ghost;ghost=null;if(g!==id&&N.has(g))mark(g)}
  if(patch===null){N.delete(id);gone.set(id,Date.now());idx=null}
  else{const n={...(b||(id==='root'?node('root'):blank)),...patch};n.x=Math.max(Date.now(),(b?.x||0)+1,(gone.get(id)||0)+1);N.set(id,n);gone.delete(id);if(!b||'p' in patch||'o' in patch)idx=null}
  mark(id)};
const act=(fn,quiet)=>{const outer=group;if(!outer)group={was:new Map(),f:here()};let r;try{r=fn()}finally{if(!outer){if(group.was.size){undos.push(group);if(undos.length>300)undos.shift();redos=[]}group=null;lastType=null}}
  if(!outer&&!quiet)render();return r};
const typed=(id,el)=>{const t=read(el);if(t===node(id).t)return;const now=Date.now(),L=lastType;
  if(L&&L.id===id&&now-L.at<1200&&undos.at(-1)===L.g){group=L.g;put(id,{t});group=null;L.at=now}
  else{act(()=>put(id,{t}),true);lastType={id,at:now,g:undos.at(-1)}}
  el._t=t;const li=els.get(id);if(li)li._t=t};
const swing=(from,to)=>{const g=from.pop();if(!g)return toast('Nothing left to '+(from===undos?'undo':'redo'));
  const back={was:new Map(),f:here()};group=back;for(const [id,b] of g.was){if(b)put(id,{...b});else if(N.has(id))put(id,null)}group=null;lastType=null;to.push(back);
  if(!N.has(zoom)&&zoom!=='root')zoom='root';clearSel();render();if(g.f&&textEl(g.f))focus(g.f,'end')};

/* ---------- saving: the browser keeps every unsaved change until the server has it ---------- */
const dirty=new Set(),flying=new Set(),gone=new Map();
let me=null,live=false,timer=0,busy=false,lookDirty=false,fails=0,seq=0,lookX=0,opened=false,active=Date.now();
const local=false;
const status=(m,bad)=>{$('save').textContent=m;$('save').classList.toggle('bad',!!bad)};
const warn=m=>{$('warn').textContent=m||'';$('warn').hidden=!m};
const pendKey=()=>'rabbit.pending.'+me;
const stash=()=>{if(!me)return;const o={};for(const s of [flying,dirty])for(const id of s)o[id]=N.get(id)||{gone:gone.get(id)||Date.now()};ls.set(pendKey(),Object.keys(o).length?o:null)};
let stashT=0;
const mark=id=>{dirty.add(id);active=Date.now();status('Saving…');if(!stashT)stashT=setTimeout(()=>{stashT=0;stash()},120);later(900)};
const later=ms=>{clearTimeout(timer);timer=setTimeout(flush,ms)};
const api=async(path,opt={},again)=>{const r=await fetch(path,{credentials:'same-origin',...opt});
  if(r.status===401&&!again){if(await auth.refreshSession().catch(()=>null))keepLogin();else await auth.getUser();return api(path,opt,true)}
  if(!r.ok){const e=new Error('request failed');e.status=r.status;e.code=(await r.json().catch(()=>({}))).code;throw e}
  return r};
const flush=async()=>{
  if(!live||busy||!(dirty.size||lookDirty))return;busy=true;let err=null;const sentLook=lookDirty;lookDirty=false;
  const n={},ids=[];let size=0;for(const id of dirty){const v=N.get(id)||{gone:gone.get(id)||Date.now()};size+=JSON.stringify(v).length;if(ids.length&&(size>7e5||ids.length>=500))break;n[id]=v;ids.push(id)}
  for(const id of ids){dirty.delete(id);flying.add(id)}
  try{const box={};await Promise.all(ids.map(async id=>box[id]=n[id].gone?n[id]:await vault.lockNote(id,n[id])));await api('/api/notes?v=2',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({n:box,...(sentLook?{look}:{})})});for(const id of ids)flying.delete(id)}
  catch(e){err=e;for(const id of ids){flying.delete(id);dirty.add(id)}if(sentLook)lookDirty=true}
  busy=false;stash();
  if(err){fails++;status('Not saved yet',true);
    warn(err.code==='reload'?'This site was updated. Reload the page to keep saving. Your latest changes are held in this browser.':err.status===401?'You have been logged out. Reload the page and log in again. Your latest changes are held in this browser.':err.code==='full'?'Your notebook is full, so new notes are not saving. Download a backup from More, then delete some old notes.':err.status===413||err.status===400?'One of your notes is too long to save. Try splitting it into smaller notes.':fails>1?'The connection dropped. Your changes are held in this browser and will save when it is back.':'');
    later(Math.min(60000,3000*2**Math.min(fails,5)))}
  else{fails=0;warn('');if(dirty.size||lookDirty)later(100);else status('Saved')}
};
const take=n=>{let ch=false;for(const id in n){if(dirty.has(id)||flying.has(id))continue;const v=n[id],mine=N.get(id);
    if(v.gone){if(mine&&mine.x<=v.gone){N.delete(id);gone.set(id,v.gone);ch=true}}
    else if(!(mine&&mine.x>=v.x)&&!(gone.get(id)>=v.x)){N.set(id,{...blank,...v});ch=true}}
  if(ch)idx=null;return ch};
let pulling=null,unread=0;const bare=new Set(); // bare: notes from before locking, waiting to be locked
const unlockAll=async n=>{const o={};await Promise.all(Object.entries(n).map(async([id,v])=>{if(v.gone)o[id]=v;else if(!v.e){o[id]=v;bare.add(id)}else try{o[id]=await vault.openNote(id,v);bare.delete(id)}catch{unread++}}));return o};
const pull=()=>pulling??=(async()=>{let ch=false,more=true;while(more){const j=await(await api('/api/notes?v=2&since='+seq)).json();ch=take(await unlockAll(j.n))||ch;more=j.more&&j.seq>seq;seq=j.seq;
    if(j.look&&!lookDirty&&j.lookX!==lookX){lookX=j.lookX;if(JSON.stringify(j.look)!==JSON.stringify(look))setLook(j.look,true)}}return ch})().finally(()=>pulling=null);
const poll=()=>{if(live&&!document.hidden&&!busy)pull().then(ch=>{if(ch)render()}).catch(()=>{})};
addEventListener('visibilitychange',()=>{if(document.hidden){stash();flush()}else{active=Date.now();poll()}});
addEventListener('focus',poll);addEventListener('online',()=>{flush();poll()});addEventListener('pagehide',()=>{stash();flush()});
addEventListener('pointerdown',()=>active=Date.now());setInterval(()=>{if(Date.now()-active<180000)poll()},25000);
const MAIN='nmain'; // the first big tab; a fixed id so two devices starting at once agree
const upgrade=()=>{if(unread||node('root').v)return;if(!kids('root').length)put(MAIN,{p:'root',t:TITLE});put('root',{v:1});if(N.has(MAIN)&&!kids(MAIN).length){ghost=uid();N.set(ghost,{...blank,p:MAIN});idx=null;return true}};
const open=()=>{const fresh=upgrade();if(!opened){opened=true;$('wait').hidden=true;const h=location.hash.slice(1);if(N.has(h))zoom=h}
  if(!fresh&&!kids('root').length&&!ghost){ghost=uid();N.set(ghost,{...blank});idx=null}
  render();if(ghost&&matchMedia('(hover:hover)').matches)focus(ghost,'end')};
const assets={upload:async b=>{if(b.size>4e6)throw{code:'too_large'};try{return await(await api('/api/pics',{method:'POST',headers:{'content-type':'application/octet-stream'},body:await vault.lockPic(new Uint8Array(await b.arrayBuffer()))})).json()}catch(e){throw{code:e.code==='full'?'quota_or_state':e.status===413?'too_large':'failed'}}}};
const start=async()=>{const slow=setTimeout(()=>$('wait').textContent='Still reaching your notes. The connection is just slow.',8000);
  for(let i=0;;i++){try{await pull();break}catch(e){if(e.status===401)return showGate('Please log in again.');$('wait').textContent='Your notes could not be reached. Trying again…';await new Promise(r=>setTimeout(r,Math.min(20000,2000*2**i)))}}
  clearTimeout(slow);live=true;const p=ls.get(pendKey())||{};for(const id in p){const v=p[id],m=N.get(id);if(v.gone){if(m&&m.x<=v.gone){N.delete(id);gone.set(id,v.gone);dirty.add(id)}}else if((!m||m.x<v.x)&&!(gone.get(id)>=v.x)){N.set(id,{...blank,...v});dirty.add(id)}}
  idx=null;status('Saved');if(dirty.size)later(50);open();if(unread)warn(`${unread} notes could not be unlocked on this device. Nothing was changed. Log out and back in to try again.`);else relock().catch(()=>{})};
/* pictures: fetched locked, opened here, shown from memory */
const seen=new Map();
const picBlob=async i=>{const u=new Uint8Array(await(await api('/api/pics/'+encodeURIComponent(i))).arrayBuffer()),p=vault.isLocked(u)?await vault.openPic(u):u,type=vault.picType(p);if(!type)throw 0;return new Blob([p],{type})};
const picShow=(g,i)=>{if(!seen.has(i)){const p=picBlob(i).then(b=>URL.createObjectURL(b));p.catch(()=>seen.delete(i));seen.set(i,p)}seen.get(i).then(u=>g.src=u,()=>g.onerror?.())};
/* one time: lock whatever was saved before locking existed, then remove the readable originals */
const settled=async()=>{for(let i=0;i<120&&(dirty.size||flying.size||busy);i++)await new Promise(r=>setTimeout(r,500));return !(dirty.size||flying.size||busy)};
const relock=async()=>{const old=new Set((await(await api('/api/pics')).json()).pics.filter(p=>!p.locked).map(p=>p.id));if(!bare.size&&!old.size)return;
  status('Locking your notes…');for(const id of [...bare]){const n=N.get(id);if(n){N.set(id,{...n,x:Math.max(Date.now(),n.x+1)});dirty.add(id)}}bare.clear();later(0);
  const moved=new Map();for(const id of [...N.keys()])for(const m of N.get(id)?.im||[]){if(!old.has(m.i))continue;
    if(!moved.has(m.i))moved.set(m.i,(await assets.upload(await picBlob(m.i))).id);const n=N.get(id);if(n)put(id,{im:n.im.map(z=>z.i===m.i?{...z,i:moved.get(m.i)}:z)})}
  render();if(!await settled())return;await pull();const used=new Set([...N.values()].flatMap(n=>n.im.map(m=>m.i)));
  for(const i of old)if(!used.has(i))await api('/api/pics/'+i,{method:'DELETE'});toast('Your notes and pictures are now locked. Only you can read them.')};

/* ---------- accounts ---------- */
const keepLogin=()=>{for(const c of ['nf_jwt','nf_refresh']){const m=new RegExp('(?:^|; )'+c+'=([^;]*)').exec(document.cookie);if(m)document.cookie=`${c}=${m[1]}; path=/; secure; samesite=lax; max-age=2592000`}};
auth.onAuthChange((e)=>{if(e!=='logout')keepLogin();else if(me&&!leaving)location.reload()});
let leaving=false,mode='login',token=null;
const gate=$('gate'),gm=(m,bad)=>{$('g-msg').textContent=m||'';$('g-msg').className=bad?'bad':''};
const MODES={login:['Log in','Log in','current-password'],signup:['Create your account','Create account','new-password'],forgot:['Reset your password','Email me a link'],reset:['Choose a new password','Save password','new-password'],unlock:['Unlock your notes','Unlock','current-password'],newcode:['Get a new recovery code','Make a new code','current-password'],recover:['Enter your recovery code','Unlock my notes','off'],invite:['Choose a password','Open my notebook','new-password']};
const setMode=m=>{mode=m;const [h,b,ac]=MODES[m];$('g-h').textContent=h;$('g-go').textContent=b;gm();const em=m==='login'||m==='signup'||m==='forgot';$('g-em').hidden=!em;$('g-email').required=em;$('g-pw').hidden=m==='forgot';$('g-pass').required=m!=='forgot';$('g-pass').value='';if(ac)$('g-pass').autocomplete=ac;const fresh=['signup','reset','invite'].includes(m);$('g-pass').minLength=fresh?8:1;$('g-hint').hidden=!fresh;$('g-pw').firstChild.data=m==='recover'?'Recovery code, or your old password':'Password';$('g-pass').type=m==='recover'?'text':'password';$('g-over').hidden=m!=='recover';$('g-back').hidden=m!=='newcode';$('g-main').hidden=false;$('g-code').hidden=true;
  $('g-swap').textContent=m==='login'?'New here? Create an account':'Already have an account? Log in';$('g-forgot').hidden=m!=='login'&&m!=='unlock';$('g-swap').hidden=m!=='login'&&m!=='signup'&&m!=='forgot'};
const showGate=m=>{gate.hidden=false;document.body.classList.add('out');setMode('login');gm(m)};
let who=null,box=null,newPw='';
const getBox=async()=>box=await(await api('/api/vault')).json();
const putBox=async data=>{await api('/api/vault',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({data,rev:box.rev})});await getBox()};
/* show the code, and only go on once the person says they kept it */
const giveCode=code=>new Promise(done=>{const c=vault.showCode(code);$('g-main').hidden=true;$('g-code').hidden=false;$('gc-code').textContent=c;$('gc-ok').checked=false;$('gc-go').disabled=true;
  $('gc-ok').onchange=e=>$('gc-go').disabled=!e.target.checked;$('gc-copy').onclick=()=>navigator.clipboard.writeText(c).then(()=>$('gc-copy').textContent='Copied',()=>{});$('gc-save').onclick=()=>saveFile('rabbit-hole-recovery-code.txt','text/plain',`Rabbit hole notes recovery code\nAccount: ${who.email}\n\n${c}\n\nIf you forget your password, this is the only way back into your notes.\n`);
  $('gc-go').onclick=()=>{$('g-code').hidden=true;$('g-main').hidden=false;$('gc-code').textContent='';done()}});
/* logged in with a password in hand: open this person's lock, or make one the first time */
const unlock=async(u,pw)=>{who=u;me=u.id;keepLogin();gm('Unlocking your notes…');await getBox();
  if(!box.data){const k=await vault.create(me,pw);gate.hidden=false;document.body.classList.add('out');await giveCode(k.code);gm('One moment…');try{await putBox(k.data)}catch(e){if(e.status!==409)throw e;await getBox()}}
  const raw=await vault.openWithPassword(me,box.data,pw);if(!raw){newPw=pw;setMode('recover');gm('Your password was reset, so your notes need the recovery code you saved.');return}
  await vault.use(me,raw);enterApp(u)};
const recover=async text=>{const raw=await vault.openWithCode(me,box.data,text)||await vault.openWithPassword(me,box.data,text);if(!raw)return gm('That code did not open your notes. Check it and try again.',true);await putBox(await vault.changePassword(me,box.data,raw,newPw));newPw='';await vault.use(me,raw);enterApp(who)};
const enterApp=u=>{me=u.id;keepLogin();gate.hidden=true;document.body.classList.remove('out');$('m-who').textContent=u.email||'';$('g-pass').value='';if(!opened&&!live)start()};
const why=e=>{const m=String(e?.message||''),s=e?.status;if(s===429||/rate limit/i.test(m))return 'Too many tries. Wait about 15 minutes, and check your inbox and spam folder in the meantime.';if(/not confirmed/i.test(m))return 'Check your email and click the confirmation link first, then log in.';if(/already|exists|registered/i.test(m))return 'That email already has an account. Try logging in or resetting the password.';if(/signup.*(disabled|not allowed)|disabled/i.test(m))return 'New accounts are closed right now.';if(/invalid|no user|not found|grant/i.test(m)||s===400||s===401)return mode==='unlock'?'That password does not match.':mode==='login'?'That email and password do not match.':'That link or address did not work. Please try again.';if(/password/i.test(m))return 'Please choose a stronger password.';return 'That did not work. Check your connection and try again.'};
$('g-swap').onclick=()=>{setMode(mode==='login'?'signup':'login');$('g-email').focus()};$('g-forgot').onclick=()=>{setMode('forgot');gm('Have your recovery code ready. After you choose a new password, you will need it to unlock your notes.')};
$('g-form').onsubmit=async e=>{e.preventDefault();const em=$('g-email').value.trim(),pw=$('g-pass').value,b=$('g-go');b.disabled=true;gm('One moment…');
  try{if(mode==='login')await unlock(await auth.login(em,pw),pw);
    else if(mode==='unlock')await unlock(await auth.login(who.email,pw),pw);
    else if(mode==='recover')await recover(pw);
    else if(mode==='newcode'){await getBox();const raw=await vault.openWithPassword(me,box.data,pw);if(!raw)gm('That password does not match.',true);else{const k=await vault.changeCode(me,box.data,raw);await giveCode(k.code);await putBox(k.data);enterApp(who);toast('Your new recovery code works now. The old one does not.')}}
    else if(mode==='signup'){const u=await auth.signup(em,pw);const now=await auth.getUser();if(now)await unlock(now,pw);else{setMode('login');gm(`Almost there. We sent a link to ${em}. Click it to finish, and look in spam if it is not there.`)}}
    else if(mode==='forgot'){try{await auth.requestPasswordRecovery(em)}catch(x){if(x?.status===429||!x?.status)throw x}gm('If that email has an account, a reset link is on its way.')}
    else if(mode==='reset')await unlock(await auth.updateUser({password:pw}),pw);
    else await unlock(await auth.acceptInvite(token,pw),pw)}
  catch(x){gm(why(x),true)}b.disabled=false};
const boot=async()=>{
  $('m-code').onclick=()=>{$('morep').hidden=true;gate.hidden=false;document.body.classList.add('out');setMode('newcode');gm('Enter your password first. Your old code stops working once you save the new one.')};
  $('g-back').onclick=()=>{gate.hidden=true;document.body.classList.remove('out')};
  $('g-over').onclick=async()=>{const b=$('g-over');if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Tap again to erase all my notes for good';setTimeout(()=>{delete b.dataset.sure;b.textContent='I have neither. Erase my notes and start over'},6000);return}
    b.disabled=true;try{await api('/api/account?keep=login',{method:'DELETE'});ls.set(pendKey(),null);await unlock(who,newPw)}catch{gm('That did not work. Try again in a minute.',true)}b.disabled=false};
  $('m-out').onclick=async()=>{await flush();if(dirty.size&&!$('m-out').dataset.sure){$('m-out').dataset.sure=1;$('m-out').textContent='Some changes have not saved. Log out anyway';return}leaving=true;ls.set(pendKey(),null);await vault.forget();await auth.logout().catch(()=>{});location.href='/'};
  $('m-bye').onclick=async()=>{const b=$('m-bye');if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Tap again to erase everything';setTimeout(()=>{delete b.dataset.sure;b.textContent='Delete my account'},6000);return}
    b.disabled=true;try{await api('/api/account',{method:'DELETE'});leaving=true;ls.set(pendKey(),null);await vault.forget();await auth.logout().catch(()=>{});location.href='/'}catch{b.disabled=false;toast('That did not work, so nothing more was erased. Try again in a minute.')}};
  let cb=null;try{cb=await auth.handleAuthCallback()}catch{showGate();gm('That link has expired or was already used. Log in, or ask for a new one.',true);return}
  if(cb)history.replaceState(null,'','/');
  if(cb?.type==='recovery'){showGate();setMode('reset');return}
  if(cb?.type==='invite'){token=cb.token;showGate();setMode('invite');return}
  await auth.refreshSession().catch(()=>null);const u=await auth.getUser().catch(()=>null);
  if(u){who=u;me=u.id;if(await vault.resume(me))return enterApp(u);showGate();setMode('unlock');gm(`Hi, ${u.email}. Enter your password to unlock your notes on this device.`);return}showGate();
  auth.getSettings().catch(()=>{gm('Accounts are not switched on for this site yet.',true)})};

/* ---------- drawing the outline ---------- */
const els=new Map(),head=$('head'),htx=head.querySelector('.tx');
const textEl=id=>id===zoom?htx:els.get(id)?._tx;
const idOf=el=>el?.closest?.('#head')?zoom:el?.closest?.('li')?.dataset.id;
const mkRow=id=>{const li=document.createElement('li');li.dataset.id=id;
  li.innerHTML=`<div class="r"><button class="tog" tabindex="-1" aria-label="Fold or open">${ic(P.right)}</button><button class="dot" tabindex="-1" aria-label="Zoom into this note" title="Click to go inside. Drag up, down, left or right to move"></button><div class="body"><div class="tx" contenteditable="true" role="textbox" aria-label="Note" spellcheck="true"></div><div class="ims"></div></div></div><ul class="k"></ul>`;
  li._tx=li.querySelector('.tx');li._im=li.querySelector('.ims');li._k=li.lastElementChild;els.set(id,li);return li};
const ups=new Map();
const pics=(id,n,box)=>{const u=ups.get(id)||[],key=JSON.stringify([n.im,u]);if(box._key===key)return;box._key=key;box.replaceChildren(
  ...n.im.map((m,i)=>{const b=document.createElement('button');b.className=m.w||'m';b.dataset.i=i;b.ariaLabel='Open picture';const g=new Image();g.alt='Picture in note';g.draggable=false;g.onerror=()=>{b.textContent='Picture unavailable'};picShow(g,m.i);b.append(g);return b}),
  ...u.map(s=>{const b=document.createElement('button');b.className='up';const g=new Image();g.src=s;g.alt='Picture being added';b.append(g);return b}))};
let hits=null;
const sync=(ul,ids,depth)=>{let ref=ul.firstChild;const next=[]; // place this level first, then go deeper: rows can move between levels
  for(const id of ids){const li=els.get(id)||mkRow(id),n=N.get(id),ks=kids(id),shown=hits?ks.filter(k=>hits.has(k)):ks,shut=hits?false:!!n.c;
    if(li===ref)ref=ref.nextSibling;else ul.insertBefore(li,ref);
    const cl=[ks.length&&'has',ks.length&&shut&&'shut',n.d&&'done',n.h&&'h1',!depth&&zoom==='root'&&'tab',hits&&!hits.get(id)&&'faint',S&&S.ids.includes(id)&&'sel'].filter(Boolean).join(' ');if(li.className!==cl)li.className=cl;
    if(li._t!==n.t){paint(li._tx,n.t);li._t=n.t}
    const tc='tx'+(n.k?' c-'+(COL.includes(n.k)?n.k:'ink'):'');if(li._tx.className!==tc)li._tx.className=tc;
    const ph=id===ghost?'Start typing. Enter for a new line, Tab to go deeper.':!depth&&zoom==='root'?'Name this tab':'';if(li._tx.dataset.ph!==ph)li._tx.dataset.ph=ph;
    pics(id,n,li._im);li._k.style.setProperty('--in',(depth<7?22:depth<14?12:4)+'px');
    next.push([li._k,shut?[]:shown])}
  while(ref){const x=ref.nextSibling;ref.remove();ref=x}
  for(const [k,l] of next)sync(k,l,depth+1)};
const render=()=>{
  const a=document.activeElement,s=getSelection(),keep=a?.classList?.contains('tx')&&s.rangeCount?[a,s.anchorNode,s.anchorOffset,s.focusNode,s.focusOffset]:null;
  if(zoom!=='root'&&!N.has(zoom))zoom='root';
  hits=null;if(query){hits=new Map();const q=query.toLowerCase().split(/\s+/).filter(Boolean);
    for(const id of under(zoom)){if(id===zoom)continue;const t=plain(N.get(id).t).toLowerCase();if(q.every(w=>t.includes(w))){hits.set(id,true);for(let p=par(id);p&&p!==zoom&&!hits.has(p);p=par(p))hits.set(p,false)}}}
  const z=node(zoom),home=zoom==='root',ks=kids(zoom);
  if(htx._t!==z.t||htx._id!==zoom){paint(htx,z.t);htx._t=z.t;htx._id=zoom}
  htx.className='tx'+(z.k?' c-'+z.k:'');head.hidden=home;
  if(!home){let b=$('hims');if(!b){b=document.createElement('div');b.id='hims';b.className='ims';head.after(b)}pics(zoom,z,b)}else $('hims')?.remove();
  const path=[];for(let p=home?null:par(zoom);p;p=p==='root'?null:par(p))path.unshift(p);
  $('crumb').replaceChildren(...path.flatMap(p=>{const b=document.createElement('button');b.textContent=p==='root'?'All tabs':plain(node(p).t).split('\n')[0]||'Untitled';b.onclick=()=>go(p);return [b,'›']}));
  sync($('list'),hits?ks.filter(k=>hits.has(k)):ks,0);
  for(const [id,li] of els)if(!li.isConnected)els.delete(id);
  $('add').hidden=!!query||!opened;if($('add').dataset.h!==String(home)){$('add').dataset.h=home;$('add').innerHTML=ic(P.plus)+(home?'Add a big tab':'Add a note')}
  $('wait').hidden=opened&&!(query&&!hits.size);if(query&&!hits.size&&opened)$('wait').textContent=`Nothing in here matches “${query}”.`;
  if(keep&&keep[0].isConnected&&(document.activeElement!==keep[0])){keep[0].focus({preventScroll:true});try{s.setBaseAndExtent(keep[1],keep[2],keep[3],keep[4])}catch{}}
};
const here=()=>{const a=document.activeElement;return a?.classList?.contains('tx')?idOf(a):null};
const setCaret=(n,o)=>{const r=document.createRange();r.setStart(n,o);r.collapse(true);const s=getSelection();s.removeAllRanges();s.addRange(r)};
const focus=(id,at)=>{const el=textEl(id);if(!el)return;clearSel();el.focus({preventScroll:true});
  if(typeof at==='object'){const b=el.getBoundingClientRect(),lh=Math.min(b.height,parseFloat(getComputedStyle(el).lineHeight)||24),y=at.d>0?b.top+lh/2:b.bottom-lh/2,x=Math.max(b.left+1,Math.min(at.x,b.right-2));
    el.scrollIntoView({block:'nearest'});const b2=el.getBoundingClientRect(),yy=y+b2.top-b.top;
    const p=document.caretPositionFromPoint?.(x,yy),r=!p&&document.caretRangeFromPoint?.(x,yy),n=p?p.offsetNode:r&&r.startContainer,o=p?p.offset:r&&r.startOffset;
    if(n&&el.contains(n))return setCaret(n,o);at=at.d>0?'start':'end'}
  el.scrollIntoView({block:'nearest'});
  if(at==='start')setCaret(el,0);else{const r=document.createRange();r.selectNodeContents(el);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r)}};
const visible=()=>[...$('list').querySelectorAll('li')].map(l=>l.dataset.id);
const go=(id,f)=>{if(id===zoom)return;zoom=id;query='';$('q').value='';clearSel();const h=id==='root'?'':id;if(location.hash.slice(1)!==h)location.hash=h;render();main.scrollTop=0;if(f)focus(f,'end')};
addEventListener('hashchange',()=>{const h=location.hash.slice(1)||'root';if(h!==zoom&&(h==='root'||N.has(h))){zoom=h;clearSel();render();main.scrollTop=0}});

/* ---------- outline moves ---------- */
const orderAt=(p,i,skip=[])=>{const l=kids(p).filter(k=>!skip.includes(k));return between(i>0?N.get(l[i-1])?.o:null,N.get(l[i])?.o||null)};
const addAt=(p,i,patch={})=>{const id=uid();put(id,{p,o:orderAt(p,i),...patch});return id};
const place=(ids,p,i)=>{for(const id of ids){put(id,{p,o:orderAt(p,i,ids.slice(ids.indexOf(id)))});i++}};
const indent=ids=>act(()=>{const p=par(ids[0]),l=kids(p),i=l.indexOf(ids[0]);if(i<1)return;const t=l[i-1];if(N.get(t).c)put(t,{c:0});place(ids,t,kids(t).length)});
const outdent=ids=>{const p=par(ids[0]);if(p==='root')return toast('That is already a big tab, as far left as it goes.');const up=par(p),out=p===zoom;
  act(()=>place(ids,up,kids(up).indexOf(p)+1),out);if(out){go(up);focus(ids[0],'end')}}; // leaving the note you are inside: follow it out
const shift=(ids,d)=>act(()=>{const p=par(ids[0]),l=kids(p),i=l.indexOf(ids[0]);if(d<0?i<1:i+ids.length>=l.length)return;place(ids,p,i+d)});
const wipe=ids=>{const v=visible(),i=v.indexOf(ids[0]);let c=0;act(()=>{for(const id of ids)for(const k of under(id)){put(k,null);c++}});
  const w=visible();if(w.length)focus(w[Math.max(0,Math.min(i-1,w.length-1))],'end');if(c>1)toast(`Deleted ${c} notes.`,'Undo',()=>swing(undos,redos))};
const flip=(ids,key)=>act(()=>{const on=ids.some(i=>!node(i)[key]);for(const i of ids)put(i,{[key]:on?1:0})});
const foldAll=c=>{act(()=>{for(const id of under(zoom))if(id!==zoom&&kids(id).length&&N.get(id).c!==c)put(id,{c})});main.scrollTop=0};
const atEdge=(el,end)=>{const s=getSelection();if(!s.rangeCount||!s.isCollapsed)return false;const r=document.createRange();r.selectNodeContents(el);end?r.setStart(s.focusNode,s.focusOffset):r.setEnd(s.focusNode,s.focusOffset);const f=r.cloneContents();return !f.textContent.replace(/\u200b/g,'')&&!f.querySelector('br')};
const enter=(id,el)=>{if(linkify(el))typed(id,el);
  if(id===zoom){const n=act(()=>addAt(zoom,0));return focus(n,'end')}
  const n=N.get(id),p=par(id);
  if(!read(el)&&!n.im.length&&!kids(id).length&&p!==zoom&&p!=='root'&&kids(p).at(-1)===id){outdent([id]);return focus(id,'end')}
  const s=getSelection();if(!s.isCollapsed){s.deleteFromDocument();typed(id,el)}
  if(atEdge(el,true)){const open=kids(id).length?!n.c:p==='root'&&zoom==='root',q=act(()=>open?(n.c&&put(id,{c:0}),addAt(id,0)):addAt(p,kids(p).indexOf(id)+1));return focus(q,'end')}
  const r=document.createRange();r.selectNodeContents(el);r.setEnd(s.focusNode,s.focusOffset);const box=document.createElement('div');box.append(r.extractContents());
  act(()=>{put(id,{t:read(el)});addAt(p,kids(p).indexOf(id),{t:read(box),k:n.k})});focus(id,'start')};
const merge=(id,to)=>{ // pull note `id` up into the end of note `to`
  const a=node(to),b=N.get(id),ks=kids(id);if(!b)return false;
  const empty=!b.t&&!b.im.length&&!ks.length;
  if(!empty&&(to===zoom||hits))return false;
  if(ks.length&&(kids(to).some(k=>k!==id)))return false;
  if(!empty&&!a.t&&!a.im.length&&!kids(to).length){act(()=>put(to,null));focus(id,'start');return true}
  const el=textEl(to),off=el.childNodes.length;
  act(()=>{if(ks.length)place([...ks],to,0);if(b.t||b.im.length)put(to,{t:a.t+b.t,im:[...a.im,...b.im]});put(id,null)});
  focus(to,'end');if(b.t){const e2=textEl(to),r=document.createRange(),n=plain(a.t).length;let left=n;const w=document.createTreeWalker(e2,4);let last=null;while(w.nextNode()){last=w.currentNode;if(left<=last.length)break;left-=last.length}if(last)try{setCaret(last,Math.min(left,last.length))}catch{}}
  return true};
const prevOf=id=>{const v=visible(),i=v.indexOf(id);return i>0?v[i-1]:i===0&&zoom!=='root'?zoom:null},nextOf=id=>{const v=visible();return id===zoom?v[0]:v[v.indexOf(id)+1]};
const line=(el,d)=>{const s=getSelection();if(!s.rangeCount)return null;const r=document.createRange();r.setStart(s.focusNode,s.focusOffset);const c=r.getClientRects()[0],b=el.getBoundingClientRect();
  if(!c)return (!el.textContent||atEdge(el,d>0))?{x:b.left,d}:null;
  return (d<0?c.top-b.top<c.height*.7:b.bottom-c.bottom<c.height*.7)?{x:c.left,d}:null};

/* ---------- selecting several notes ---------- */
let S=null;
function clearSel(){if(!S)return;S=null;for(const l of document.querySelectorAll('li.sel'))l.classList.remove('sel')}
const select=(a,b)=>{const chain=i=>{const r=[i];while(i!==zoom&&i!=='root'){i=par(i);r.unshift(i)}return r};
  const A=chain(a),B=chain(b);let i=0;while(A[i+1]&&B[i+1]&&A[i]===B[i]&&A[i+1]===B[i+1])i++;
  let ids;if(!A[i+1]||!B[i+1]||A[i]!==B[i])ids=[A[i]];else{const l=kids(A[i]),x=l.indexOf(A[i+1]),y=l.indexOf(B[i+1]);ids=l.slice(Math.min(x,y),Math.max(x,y)+1)}
  if(ids[0]===zoom)return;if(S&&S.ids.join()===ids.join()){S.b=b;return}
  S={a,b,ids};getSelection().removeAllRanges();main.focus({preventScroll:true});for(const [id,l] of els)l.classList.toggle('sel',ids.includes(id))};
const picked=()=>S?S.ids:(h=>h&&h!==zoom?[h]:[])(here()||lastId);
let lastId=null;
document.addEventListener('focusin',e=>{if(e.target.classList?.contains('tx')){lastId=idOf(e.target);clearSel()}});
let downId=null;
$('page').addEventListener('pointerdown',e=>{downId=e.pointerType==='mouse'&&e.button===0&&e.target.closest('.body')?idOf(e.target):null;if(!e.target.closest('.tx'))clearSel()});
$('page').addEventListener('pointermove',e=>{if(!downId||!(e.buttons&1))return;const t=idOf(document.elementFromPoint(e.clientX,e.clientY));if(t&&t!==zoom&&(t!==downId||S)){e.preventDefault();select(downId,t)}});
addEventListener('pointerup',()=>downId=null);

/* ---------- copy and paste ---------- */
let clip=null;
const tree=id=>{const n=N.get(id);return{t:n.t,d:n.d,k:n.k,h:n.h,c:n.c,im:n.im.map(i=>({...i})),kids:kids(id).map(tree)}};
const asText=(l,d=0)=>l.map(n=>'\t'.repeat(d)+'- '+(n.d?'[x] ':'')+plain(n.t).replace(/\n/g,' ')+(n.kids.length?'\n'+asText(n.kids,d+1):'')).join('\n');
const asHtml=l=>'<ul>'+l.map(n=>`<li>${safe(n.t)}${n.kids.length?asHtml(n.kids):''}</li>`).join('')+'</ul>';
const plant=(p,i,l)=>{const out=[];let prev=i>0?N.get(kids(p)[i-1]).o:null;const next=N.get(kids(p)[i])?.o||null;
  for(const n of l){const id=uid();prev=between(prev,next);put(id,{p,o:prev,t:n.t||'',d:n.d||0,k:n.k||'',h:n.h||0,c:n.c||0,im:n.im||[]});n.got?.(id);if(n.kids?.length)plant(id,0,n.kids);out.push(id)}return out};
const parseLines=txt=>{const top=[],st=[{w:-1,kids:top}];
  for(const raw of txt.replace(/\r/g,'').split('\n')){if(!raw.trim())continue;const lead=/^[\s]*/.exec(raw)[0],w=[...lead].reduce((s,c)=>s+(c==='\t'?4:1),0);
    let t=raw.trim().replace(/^[-*•◦▪‣]\s+/,'').replace(/^[-*•]$/,''),d=0;const m=/^\[( |x)\]\s*/i.exec(t);if(m){d=m[1]===' '?0:1;t=t.slice(m[0].length)}
    while(st.at(-1).w>=w)st.pop();const n={t:linkText(t),d,kids:[]};st.at(-1).kids.push(n);st.push({w,kids:n.kids})}return top};
const parseOpml=s=>{const x=new DOMParser().parseFromString(s,'text/xml'),b=x.querySelector('body');if(!b||x.querySelector('parsererror'))return null;
  const rd=t=>{const h=(t||'').replace(/\n/g,'<br>');return h.includes('<')||h.includes('&')?clean(dom(h)):linkText(h)};
  const f=e=>[...e.children].filter(c=>c.tagName==='outline').map(o=>{const nt=o.getAttribute('_note'),t=rd(o.getAttribute('text'));return{t:t+(nt?'<br>'+rd(nt):''),d:o.getAttribute('_complete')==='true'?1:0,kids:f(o)}});return f(b)};
const count=l=>l.reduce((s,n)=>s+1+count(n.kids),0);
document.addEventListener('copy',e=>onCopy(e));document.addEventListener('cut',e=>{if(onCopy(e))wipe(S.ids)});
const onCopy=e=>{if(!S)return false;const l=S.ids.map(tree),t=asText(l);clip={t,l};e.clipboardData.setData('text/plain',t);e.clipboardData.setData('text/html',asHtml(l));e.preventDefault();return true};
const insertHtml=(el,h)=>{const s=getSelection(),r=s.getRangeAt(0);r.deleteContents();const b=document.createElement('div');b.innerHTML=safe(h);const last=b.lastChild;r.insertNode(document.createRange().createContextualFragment(b.innerHTML+'<i id="_c"></i>'));tidy(el);const m=el.querySelector('#_c'),t=document.createTextNode('\u200b');m.replaceWith(t);setCaret(t,1);typed(idOf(el),el)};
const dropTree=(id,l)=>{const ids=act(()=>{if(id===zoom)return plant(zoom,kids(zoom).length,l);const p=par(id),n=N.get(id),r=plant(p,kids(p).indexOf(id)+1,l);if(!n.t&&!n.im.length&&!kids(id).length)put(id,null);return r});if(ids.length)focus(ids.at(-1),'end')};
document.addEventListener('paste',e=>{
  const inTx=e.target.closest?.('.tx');if(!inTx&&!S)return;const id=S?S.ids.at(-1):idOf(inTx),cd=e.clipboardData,txt=cd.getData('text/plain'),html=cd.getData('text/html'),files=[...cd.files].filter(f=>f.type.startsWith('image/'));
  e.preventDefault();
  if(files.length&&!txt.trim())return addPics(id,files);
  if(clip&&clip.t===txt.replace(/\r/g,''))return dropTree(id,clip.l);
  const t=txt.trim();
  if(/^(<\?xml[^>]*>\s*)?<opml/i.test(t)){const l=parseOpml(t);if(l?.length)return dropTree(id,l)}
  if(!t){if(/<img/i.test(html))toast('That site only shared a link to the picture. Right-click it and choose Copy image, or save it and add it with the picture button.');return}
  const lines=txt.replace(/\r/g,'').split('\n').filter(x=>x.trim());
  if(lines.length>1||S)return dropTree(id,parseLines(txt));
  const s=getSelection();
  if(/^https?:\/\/\S+$/i.test(t)&&!s.isCollapsed)return makeLink(t);
  const rich=html?clean(dom(html),true).trim():'';
  insertHtml(inTx,rich&&/<(a|b|i|u|s|code)\b/.test(rich)?rich:linkText(lines[0]))});

/* ---------- pictures ---------- */
const shrink=async f=>{const ok=/^image\/(png|jpeg|gif|webp)$/.test(f.type);if(f.type==='image/gif'||(ok&&f.size<1.5e6))return f;
  const g=new Image(),u=URL.createObjectURL(f);try{g.src=u;await g.decode();const k=Math.min(1,2200/Math.max(g.naturalWidth,g.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(g.naturalWidth*k);c.height=Math.round(g.naturalHeight*k);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(g,0,0,c.width,c.height);const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.86));return ok&&b.size>f.size?f:b}finally{URL.revokeObjectURL(u)}};
const addPics=async(id,files)=>{
  if(id===ghost)act(()=>put(id,{}),true);
  for(const f of files){const u=URL.createObjectURL(f);ups.set(id,[...(ups.get(id)||[]),u]);render();
    try{const r=await assets.upload(await shrink(f));if(node(id))act(()=>put(id,{im:[...node(id).im,{i:r.id,w:'m'}]}),true)}
    catch(e){toast(e?.code==='quota_or_state'?'Your picture space is full, so that one was not added.':e?.code==='too_large'?'That picture is too big to add.':'That picture could not be added. Try a JPG or PNG.')}
    ups.set(id,(ups.get(id)||[]).filter(x=>x!==u));if(!ups.get(id).length)ups.delete(id);URL.revokeObjectURL(u);render()}};
const showPic=(id,i)=>{const m=node(id).im[i];if(!m)return;const b=$('big');b.innerHTML='<img alt="Picture"><div></div>';picShow(b.firstChild,m.i);
  const size=w=>()=>{act(()=>put(id,{im:node(id).im.map((x,j)=>j===i?{...x,w}:x)}));b.hidden=true};
  for(const [l,f] of [['Small',size('s')],['Medium',size('m')],['Large',size('l')],['Remove',()=>{act(()=>put(id,{im:node(id).im.filter((_,j)=>j!==i)}));b.hidden=true;toast('Picture removed.','Undo',()=>swing(undos,redos))}],['Close',()=>b.hidden=true]]){const x=document.createElement('button');x.textContent=l;x.onclick=f;b.lastChild.append(x)}
  b.onclick=e=>{if(e.target===b)b.hidden=true};b.hidden=false;b.lastChild.lastChild.focus()};
let picFor=null;
$('pic').onchange=e=>{const f=[...e.target.files];e.target.value='';if(picFor&&f.length)addPics(picFor,f)};
main.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()});
main.addEventListener('drop',e=>{const f=[...e.dataTransfer.files];if(!f.length)return;e.preventDefault();const im=f.filter(x=>x.type.startsWith('image/'));let id=idOf(e.target);if(!im.length)return readFile(f[0]);if(!id||id===zoom)id=act(()=>addAt(zoom,kids(zoom).length));addPics(id,im)});

/* ---------- keyboard ---------- */
const DO={undo:()=>swing(undos,redos),redo:()=>swing(redos,undos)};
document.addEventListener('keydown',e=>{
  if(e.isComposing)return;const mod=e.ctrlKey||e.metaKey,k=e.key,tx=e.target.closest?.('.tx');
  if(k==='Escape'){for(const p of ['big','cols','linkp','lookp','morep'])if(!$(p).hidden){$(p).hidden=true;return}if(query){$('q').value=query='';render();return}if(tx&&idOf(tx)!==zoom){e.preventDefault();return select(idOf(tx),idOf(tx))}if(S){const i=S.ids[0];clearSel();focus(i,'end')}return}
  if(mod&&k.toLowerCase()==='f'&&!e.shiftKey&&!e.altKey&&(tx||S)){e.preventDefault();return $('q').focus()}
  if(!tx&&!S)return;
  if(mod&&!e.altKey&&k.toLowerCase()==='z'){e.preventDefault();return e.shiftKey?DO.redo():DO.undo()}
  if(mod&&k.toLowerCase()==='y'){e.preventDefault();return DO.redo()}
  const id=tx?idOf(tx):S.ids[0],ids=picked();
  if(mod&&e.code==='Period'){e.preventDefault();return e.shiftKey?(zoom!=='root'&&(z=>{go(par(z));focus(z,'end')})(zoom)):id!==zoom&&go(id,id)}
  if(!ids.length&&!(tx&&id===zoom))return;
  if(k==='Tab'){e.preventDefault();if(!ids.length||hits)return;return e.shiftKey?outdent(ids):indent(ids)}
  if(mod&&k==='Enter'){e.preventDefault();if(ids.length)flip(ids,'d');return}
  if(mod&&e.shiftKey&&k==='Backspace'){e.preventDefault();if(ids.length){const w=ids;clearSel();wipe(w)}return}
  if(e.altKey&&e.shiftKey&&(k==='ArrowUp'||k==='ArrowDown')){e.preventDefault();if(ids.length&&!hits)shift(ids,k==='ArrowUp'?-1:1);return}
  if(mod&&!e.shiftKey&&(k==='ArrowUp'||k==='ArrowDown')){const c=k==='ArrowUp'?1:0,l=ids.filter(i=>kids(i).length&&N.get(i).c!==c);if(l.length){e.preventDefault();act(()=>l.forEach(i=>put(i,{c})))}return}
  if(S){
    if(k==='Backspace'||k==='Delete'){e.preventDefault();clearSel();wipe(ids)}
    else if(k==='Enter'){e.preventDefault();clearSel();focus(ids.at(-1),'end')}
    else if(k==='ArrowUp'||k==='ArrowDown'){e.preventDefault();const d=k==='ArrowUp'?-1:1;if(!e.shiftKey){const v=visible(),t=v[v.indexOf(d<0?ids[0]:ids.at(-1))+d];clearSel();return focus(t||ids[0],'end')}
      const l=kids(par(ids[0]));let a=S.a,b=S.b;while(!l.includes(a))a=par(a);while(!l.includes(b))b=par(b);const n=l[l.indexOf(b)+d];n?select(a,n):par(b)!==zoom&&select(par(b),par(b));els.get(S.b)?.scrollIntoView({block:'nearest'})}
    else if(mod&&k.toLowerCase()==='a'){e.preventDefault();const l=kids(zoom);select(l[0],l.at(-1))}
    return}
  if(mod&&!e.altKey&&k.toLowerCase()==='k'){e.preventDefault();return openLink()}
  if(mod&&!e.altKey&&'biu'.includes(k.toLowerCase())){e.preventDefault();return cmd({b:'bold',i:'italic',u:'underline'}[k.toLowerCase()])}
  if(mod&&k.toLowerCase()==='a'){const s=getSelection().toString().replace(/[\u200b\s]/g,''),a=plain(node(id).t).replace(/\s/g,'');if(s.length>=a.length){e.preventDefault();const l=kids(zoom);if(l.length)select(l[0],l.at(-1))}return}
  if(k==='Enter'){e.preventDefault();if(e.shiftKey){document.execCommand('insertLineBreak');return}return enter(id,tx)}
  if(k==='Backspace'&&!mod&&atEdge(tx)){if(id!==zoom){const p=prevOf(id);e.preventDefault();if(p)merge(id,p)}return}
  if(k==='Delete'&&atEdge(tx,true)){const n=nextOf(id);if(n&&id!==zoom){e.preventDefault();merge(n,id)}return}
  if(k==='ArrowUp'||k==='ArrowDown'){const d=k==='ArrowUp'?-1:1,at=line(tx,d);if(!at)return;if(e.shiftKey){if(id===zoom)return;e.preventDefault();return select(id,id)}const t=d<0?(id===zoom?null:prevOf(id)):nextOf(id);if(t){e.preventDefault();focus(t,at)}return}
  if(!e.shiftKey&&!mod&&!e.altKey){if(k==='ArrowLeft'&&id!==zoom&&atEdge(tx)){const p=prevOf(id);if(p){e.preventDefault();focus(p,'end')}}
    if(k==='ArrowRight'&&atEdge(tx,true)){const n=nextOf(id);if(n){e.preventDefault();focus(n,'start')}}}
});
/* phone keyboards often skip keydown, so the same moves are caught here */
$('page').addEventListener('beforeinput',e=>{const tx=e.target.closest('.tx');if(!tx)return;const id=idOf(tx);
  if(e.inputType==='insertParagraph'){e.preventDefault();enter(id,tx)}
  else if(e.inputType==='deleteContentBackward'&&atEdge(tx)&&id!==zoom){e.preventDefault();const p=prevOf(id);if(p)merge(id,p)}
  else if(e.inputType==='historyUndo'){e.preventDefault();DO.undo()}else if(e.inputType==='historyRedo'){e.preventDefault();DO.redo()}});
$('page').addEventListener('input',e=>{const tx=e.target.closest('.tx');if(!tx)return;if(!read(tx)&&tx.innerHTML)tx.innerHTML='';if(e.data===' '&&!e.isComposing)linkify(tx);typed(idOf(tx),tx)});
$('page').addEventListener('focusout',e=>{const tx=e.target.closest?.('.tx');if(tx?.isConnected&&idOf(tx)&&node(idOf(tx))&&linkify(tx))typed(idOf(tx),tx)});

/* ---------- mouse: fold, zoom, drag ---------- */
$('page').addEventListener('click',e=>{const id=idOf(e.target);
  const im=e.target.closest('.ims button');if(im&&!im.classList.contains('up'))return showPic(im.closest('li')?id:zoom,+im.dataset.i);
  if(e.target.closest('.tog'))return act(()=>put(id,{c:node(id).c?0:1}));
  if(e.target.closest('.dot')&&!moved)go(id)});
$('add').onclick=()=>focus(act(()=>addAt(zoom,kids(zoom).length)),'end');
let moved=false,dr=null;
const unmark=()=>document.querySelectorAll('.over').forEach(x=>x.classList.remove('over','top'));
$('page').addEventListener('pointerdown',e=>{moved=false;const d=e.target.closest('.dot');if(!d||e.button||hits)return;const id=idOf(d);dr={id,x:e.clientX,y:e.clientY,d,pid:e.pointerId}});
addEventListener('pointermove',e=>{if(!dr)return;
  if(!moved){if(Math.hypot(e.clientX-dr.x,e.clientY-dr.y)<6)return;moved=true;try{dr.d.setPointerCapture(dr.pid)}catch{}els.get(dr.id)?.classList.add('drag')}
  unmark();dr.to=null;const mb=main.getBoundingClientRect();if(e.clientY<mb.top+40)main.scrollTop-=12;if(e.clientY>mb.bottom-40)main.scrollTop+=12;
  const rows=visible().filter(i=>!inside(i,dr.id));if(!rows.length)return;let at=-1;
  for(let i=0;i<rows.length;i++){const b=els.get(rows[i]).firstElementChild.getBoundingClientRect();if(b.top+b.height/2<e.clientY)at=i;else break}
  const row=els.get(rows[Math.max(at,0)]).firstElementChild,left=row.getBoundingClientRect().left,dotX=i=>{const b=els.get(i).querySelector('.dot').getBoundingClientRect();return b.left+b.width/2};
  let best;if(at<0)best={p:zoom,after:null,x:dotX(rows[0])};
  else{const X=rows[at],ks=kids(X).filter(k=>k!==dr.id),c=[{p:X,after:null,x:dotX(X)+22}];
    if(!ks.length||N.get(X).c)for(let i=X;;i=par(i)){const p=par(i);c.push({p,after:i,x:dotX(i)});if(p===zoom||kids(p).filter(k=>k!==dr.id).at(-1)!==i)break}
    best=c.reduce((m,k)=>Math.abs(k.x-e.clientX)<Math.abs(m.x-e.clientX)?k:m)}
  dr.to=best;row.classList.add('over');row.classList.toggle('top',at<0);row.style.setProperty('--dx',best.x-left-6+'px')});
const endDrag=()=>{if(!dr)return;const {id,to}=dr;els.get(id)?.classList.remove('drag');unmark();dr=null;if(!moved||!to||!N.has(id)||(to.p!=='root'&&!N.has(to.p)))return;
  act(()=>{if(to.p!=='root'&&N.get(to.p).c)put(to.p,{c:0});const l=kids(to.p).filter(k=>k!==id);put(id,{p:to.p,o:orderAt(to.p,to.after?l.indexOf(to.after)+1:0,[id])})})};
addEventListener('pointerup',endDrag);addEventListener('pointercancel',()=>{if(dr){dr.to=null;endDrag()}});

/* ---------- formatting bar ---------- */
const curTx=()=>{const s=getSelection(),n=s.rangeCount&&s.focusNode,el=n&&(n.nodeType===1?n:n.parentElement);return el?.closest('.tx')};
const cmd=c=>{const el=curTx();if(!el)return toast('Tap into a note first.');if(getSelection().isCollapsed&&read(el)){const s=getSelection(),a=s.focusNode,o=s.focusOffset,r=document.createRange();r.selectNodeContents(el);s.removeAllRanges();s.addRange(r);document.execCommand(c);typed(idOf(el),el);const r2=document.createRange();r2.selectNodeContents(el);r2.collapse(false);s.removeAllRanges();s.addRange(r2);return}document.execCommand(c);typed(idOf(el),el)};
const wrap=(tag,c)=>{const s=getSelection(),el=curTx();
  if(!el||s.isCollapsed){const ids=S?S.ids:el?[idOf(el)]:picked();if(!ids.length)return toast('Tap into a note first.');
    return tag==='span'?act(()=>ids.forEach(i=>put(i,{k:c==='ink'?'':c}))):act(()=>ids.forEach(i=>{const b=dom(node(i).t);b.querySelectorAll('mark').forEach(m=>m.replaceWith(...m.childNodes));const t=clean(b);put(i,{t:c==='ink'||!t?t:`<mark class="c-${c}">${t}</mark>`})}))}
  const r=s.getRangeAt(0);if(!el.contains(r.commonAncestorContainer))return;const w=document.createElement(tag);w.className='c-'+c;const f=r.extractContents();f.querySelectorAll(tag).forEach(x=>x.replaceWith(...x.childNodes));w.append(f);r.insertNode(w);r.selectNodeContents(w);s.removeAllRanges();s.addRange(r);typed(idOf(el),el)};
let linkR=null;
const under_=(p,b)=>{p.hidden=false;const r=b.getBoundingClientRect();p.style.top=r.bottom+6+'px';p.style.left=Math.max(10,Math.min(r.left-20,innerWidth-p.offsetWidth-10))+'px'};
const openLink=()=>{const el=curTx();if(!el)return toast('Tap into a note first.');linkR=[el,getSelection().getRangeAt(0).cloneRange()];$('linku').value='';under_($('linkp'),$('f-link'));$('linku').focus()};
const makeLink=u=>{const el=curTx(),s=getSelection();const t=s.toString();insertHtml(el,`<a href="${esc(u)}">${esc(t||u)}</a>`)};
$('linkf').onsubmit=e=>{e.preventDefault();let u=$('linku').value.trim();$('linkp').hidden=true;if(!linkR||!u)return;if(!okUrl(u))u='https://'+u;const [el,r]=linkR;if(!el.isConnected)return;el.focus();const s=getSelection();s.removeAllRanges();s.addRange(r);makeLink(u)};
const need=f=>()=>{const i=picked().filter(x=>N.has(x));i.length?f(i):toast('Tap into a note first.')};
const F=[['out','Move out one level',ic(P.out),need(outdent)],['in','Move in one level',ic(P.in),need(indent)],['up','Move up',ic(P.up),need(i=>shift(i,-1))],['down','Move down',ic(P.down),need(i=>shift(i,1))],0,
['b','Bold','<b>B</b>',()=>cmd('bold')],['i','Italic','<i>I</i>',()=>cmd('italic')],['u','Underline','<u>U</u>',()=>cmd('underline')],['s','Strikethrough','<s>S</s>',()=>cmd('strikeThrough')],['big','Big text','<b style="font-size:20px">A</b>a',need(i=>flip(i,'h'))],['col','Text and highlight color',ic(P.col),()=>{const p=$('cols');p.hidden?under_(p,$('f-col')):p.hidden=true}],0,
['link','Add a link',ic(P.link),openLink],['pic','Add a picture',ic(P.pic),()=>{picFor=here()||(N.has(lastId)?lastId:null)||act(()=>addAt(zoom,kids(zoom).length));$('pic').click()}],['done','Mark done',ic(P.done),need(i=>flip(i,'d'))],['del','Delete note',ic(P.del),need(i=>{clearSel();wipe(i)})],0,['undo','Undo',ic(P.undo),DO.undo],['redo','Redo',ic(P.redo),DO.redo]];
$('fmt').innerHTML=F.map(f=>f?`<button id="f-${f[0]}" title="${f[1]}" aria-label="${f[1]}">${f[2]}</button>`:'<hr>').join('')+'<span id="save" role="status"></span>';
$('cols').innerHTML=['Text','Highlight'].map((l,j)=>`<p>${l}</p><div class="sw">${COL.map(c=>`<button data-j="${j}" data-c="${c}" aria-label="${l} ${c==='ink'?'none':c}">${j?`<mark class="c-${c}">${c==='ink'?'×':'a'}</mark>`:`<span class="c-${c}">A</span>`}</button>`).join('')}</div>`).join('');
for(const b of [$('fmt'),$('cols')])b.addEventListener('mousedown',e=>e.preventDefault());
$('fmt').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.id!=='f-col')$('cols').hidden=true;F.find(f=>f&&'f-'+f[0]===b.id)[3]()};
$('cols').onclick=e=>{const b=e.target.closest('button');if(b){wrap(b.dataset.j==='1'?'mark':'span',b.dataset.c);$('cols').hidden=true}};
document.addEventListener('pointerdown',e=>{for(const [p,b] of [['cols','f-col'],['linkp','f-link']])if(!$(p).hidden&&!e.target.closest('#'+p+',#'+b))$(p).hidden=true});

/* ---------- the look ---------- */
const T={auto:['Match device'],paper:['Paper','#ffffff','#1d1a2b','#f0246e'],night:['Night','#17151f','#f1edf7','#ff6b9d'],butter:['Butter','#ffe98a','#3a2500','#c4321a'],bubble:['Bubblegum','#ffc2dd','#4a0a2c','#c4005f'],lilac:['Lilac','#d9c8ff','#25104d','#6a1fd0'],pool:['Pool','#9fe3f5','#05323f','#c2185b'],melon:['Melon','#ffb59a','#451200','#a3132f'],mint:['Mint','#bdf0cf','#0c3420','#0b7a4b'],grape:['Grape','#2c1145','#f6e9ff','#ffb03a'],ocean:['Deep sea','#06304a','#e2f6ff','#5ff0d0'],hacker:['Terminal','#050805','#7dff8e','#ffffff']};
const FONT={Karla:'Karla,sans-serif',Inter:'Inter,sans-serif',Lora:'Lora,Georgia,serif',Georgia:'Georgia,serif',Verdana:'Verdana,Geneva,sans-serif','Typewriter':'"Courier Prime",monospace','Old ribbon':'"Special Elite",monospace','Handwriting':'"Patrick Hand",cursive','Scribble':'Caveat,cursive','Bubbly':'Fredoka,sans-serif','Round':'Comfortaa,sans-serif','Pixel':'VT323,monospace'};
const PAT={'':'None',dots:'Dots',grid:'Grid',lines:'Lines',stars:'Stars'},BUL={'':'●','♥':'♥','★':'★','–':'–','→':'→','✿':'✿'};
const LK={th:'auto',bg:'',ink:'',ac:'',font:'Karla',fs:17,lh:1.5,w:820,pat:'',b:''};
let look={...LK};
const lum=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};
const hex=(h,d)=>/^#[0-9a-f]{6}$/i.test(h||'')?h:d,num=(v,a,b,d)=>v>=a&&v<=b?+v:d;
const mq=matchMedia('(prefers-color-scheme:dark)');
const now=()=>{const dk=root.dataset.theme?root.dataset.theme==='dark':mq.matches,t=(look.th!=='auto'&&T[look.th])||T[dk?'night':'paper'],bg=hex(look.bg,t[1]),d=lum(bg)<.18;
  const flipd=look.bg&&(lum(t[1])<.18)!==d;return{bg,d,ink:hex(look.ink,flipd?(d?'#ffffff':'#111111'):t[2]),ac:hex(look.ac,flipd?(d?'#ff8fb5':'#b3003f'):t[3])}};
const applyLook=()=>{const c=now(),s=root.style;root.dataset.tone=c.d?'dark':'light';s.colorScheme=c.d?'dark':'light';
  s.setProperty('--bg',c.bg);s.setProperty('--ink',c.ink);s.setProperty('--ac',c.ac);s.setProperty('--font',FONT[look.font]||FONT.Karla);s.setProperty('--fs',num(look.fs,12,30,17)+'px');s.setProperty('--lh',num(look.lh,1.1,2.4,1.5));s.setProperty('--w',num(look.w,480,1600,820)+'px');
  main.dataset.pat=look.pat in PAT?look.pat:'';const b=look.b in BUL?look.b:'';if(b){s.setProperty('--b',`"${b}"`);s.setProperty('--bs','16px');s.setProperty('--bb','none')}else for(const p of ['--b','--bs','--bb'])s.removeProperty(p)};
const setLook=(l,remote)=>{look={...LK,...l};applyLook();ls.set('rabbit.lookcache',look);if(!remote){lookDirty=true;status('Saving…');later(700)}if(!$('lookp').hidden)drawLook()};
const closeB=t=>`<div><h2>${t}</h2><button data-x aria-label="Close">${ic(P.x)}</button></div>`;
const drawLook=()=>{const c=now(),p=$('lookp'),f=document.activeElement?.id;if(!p.firstChild)p.innerHTML=closeB('Look')+`<h3>Themes</h3><div class="themes" id="l-th"></div>
<h3>Your own colors</h3><label><span>Background</span><input type="color" id="l-bg"></label><label><span>Text</span><input type="color" id="l-ink"></label><label><span>Bullets and links</span><input type="color" id="l-ac"></label><button class="wide" id="l-clr">Use the theme's colors</button>
<h3>Font</h3><div class="chips" id="l-font"></div>
<label><span>Text size</span><input type="range" id="l-fs" min="13" max="28" step="1"></label><label><span>Line spacing</span><input type="range" id="l-lh" min="1.2" max="2.2" step=".1"></label><label><span>Page width</span><input type="range" id="l-w" min="520" max="1400" step="20"></label>
<h3>Background pattern</h3><div class="chips" id="l-pat"></div><h3>Bullets</h3><div class="chips" id="l-b"></div><button class="wide" id="l-all" style="margin-top:24px">Reset the whole look</button>`;
  const plainTheme=!look.bg&&!look.ink&&!look.ac;
  $('l-th').innerHTML=Object.entries(T).map(([k,t])=>`<button data-v="${k}" aria-pressed="${look.th===k&&plainTheme}" style="${k==='auto'?'background:linear-gradient(110deg,#fff 50%,#17151f 50%);color:#1d1a2b':`background:${t[1]};color:${t[2]}`}"><span${k==='auto'?' style="width:46%"':''}>${t[0]}</span><i style="background:${t[3]||'#f0246e'}"></i></button>`).join('');
  $('l-font').innerHTML=Object.keys(FONT).map(k=>`<button data-v="${k}" aria-pressed="${look.font===k}" style='font-family:${FONT[k]}'>${k}</button>`).join('');
  $('l-pat').innerHTML=Object.keys(PAT).map(k=>`<button data-v="${k}" aria-pressed="${look.pat===k}">${PAT[k]}</button>`).join('');
  $('l-b').innerHTML=Object.keys(BUL).map(k=>`<button data-v="${k}" aria-pressed="${look.b===k}" style="color:var(--ac)">${BUL[k]}</button>`).join('');
  for(const k of ['bg','ink','ac'])if(f!=='l-'+k)$('l-'+k).value=c[k];for(const k of ['fs','lh','w'])$('l-'+k).value=look[k]};
$('lookp').addEventListener('input',e=>{const k=e.target.id.slice(2);if(k in LK)setLook({...look,[k]:e.target.type==='range'?+e.target.value:e.target.value})});
$('lookp').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='l-clr')return setLook({...look,bg:'',ink:'',ac:''});if(b.id==='l-all')return setLook({});
  const k=b.parentElement.id.slice(2),v=b.dataset.v;if(k==='th')setLook({...look,th:v,bg:'',ink:'',ac:''});else if(k in LK)setLook({...look,[k]:v})});
mq.addEventListener('change',applyLook);const themeObs=new MutationObserver(applyLook);themeObs.observe(root,{attributes:true,attributeFilter:['data-theme']});

/* ---------- more: shortcuts, import, export ---------- */
const M=isMac?'⌘':'Ctrl';
$('morep').innerHTML=closeB('More')+`<h3>Account</h3><p style="margin:0" id="m-who"></p><button class="wide" id="m-code">Get a new recovery code</button><button class="wide" id="m-out">Log out</button><h3>Bring in old notes</h3><p style="margin:0">Paste a list into any note and it keeps its levels. Or open a full backup, a Workflowy export (OPML) or a text file.</p><button class="wide" id="m-imp">Open a file</button>
<h3>Keep a copy</h3><button class="wide" id="m-bak">Download full backup</button><button class="wide" id="m-txt">Download as text</button><button class="wide" id="m-copy">Copy everything</button><p style="font-size:14px;color:var(--dim)">Copies include your words and links. The full backup holds everything, with pictures, colors and formatting. Open it here to bring it all back. The text file has words and levels only. These files are not locked, so keep them somewhere safe.</p>
<h3>Keys</h3><dl>${[['Enter','New note'],['Shift Enter','New line in the same note'],['Tab','Go one level deeper'],['Shift Tab','Come back out'],[M+' ↑ / ↓','Fold / open a note'],['Click a bullet','Go inside that note'],[M+' .','Go inside'],[M+' Shift .','Go back out'],['Drag a bullet','Move it. Drag left or right to change its level'],['Shift Tab, repeated','All the way left makes a big tab'],['Alt Shift ↑ / ↓','Move up / down'],[M+' Enter','Mark done'],['Shift ↑ / ↓','Select several notes'],[M+' B, I, U','Bold, italic, underline'],[M+' K','Add a link'],[M+' Z','Undo'],[M+' F','Search'],['Esc','Select the note']].map(r=>`<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join('')}</dl><h3>Leave for good</h3><p style="margin:0">This erases your account, notes and pictures. It cannot be undone, so download a backup first.</p><button class="wide" id="m-bye">Delete my account</button>`;
const all=()=>kids('root').map(tree);
const saveFile=(name,type,s)=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([s],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);toast('Saved to your downloads.')};
const asData=b=>new Promise((y,n)=>{const r=new FileReader();r.onload=()=>y(r.result);r.onerror=n;r.readAsDataURL(b)});
const backup=async()=>{toast('Packing everything up…');const notes=all();let lost=0;const q=[...notes];
  while(q.length){const n=q.pop();q.push(...n.kids);for(const m of n.im)try{m.data=await asData(await picBlob(m.i));delete m.i}catch{lost++}n.im=n.im.filter(m=>m.data)}
  const s=JSON.stringify({app:'rabbit-hole-notes',v:1,look,notes});await saveFile('rabbit-hole-backup.json','application/json',s);if(lost)toast(`${lost} pictures could not be packed. Everything else is in the file.`)};
const restore=async s=>{let o;try{o=JSON.parse(s)}catch{}if(o?.app!=='rabbit-hole-notes'||!Array.isArray(o.notes))return toast('That file is not a Rabbit hole backup.');
  const jobs=[],fix=l=>(Array.isArray(l)?l:[]).map(n=>({t:safe(String(n.t||'')),d:n.d?1:0,h:n.h?1:0,c:n.c?1:0,k:COL.includes(n.k)?n.k:'',im:[],kids:fix(n.kids),got:id=>{for(const m of n.im||[])if(/^data:image\/(png|jpeg|gif|webp);base64,/.test(m.data||''))jobs.push([id,m])}})),l=fix(o.notes);
  go('root');act(()=>{const bare=N.has(MAIN)&&plain(N.get(MAIN).t)===TITLE&&under(MAIN).every(i=>i===MAIN||!N.get(i).t&&!N.get(i).im.length);plant('root',kids('root').length,l);if(bare)for(const i of under(MAIN))put(i,null)});
  if(o.look&&JSON.stringify(look)===JSON.stringify(LK)){const k={};for(const i in LK)if(typeof o.look[i]===typeof LK[i])k[i]=o.look[i];setLook(k)}
  $('morep').hidden=true;let bad=0,at=0;for(const [id,m] of jobs){toast(`Bringing in pictures, ${++at} of ${jobs.length}…`);try{const [h,b]=m.data.split(','),u=Uint8Array.from(atob(b),c=>c.charCodeAt(0)),r=await assets.upload(new Blob([u],{type:/data:([^;]+)/.exec(h)[1]}));if(N.has(id)){act(()=>put(id,{im:[...N.get(id).im,{i:r.id,w:['s','m','l'].includes(m.w)?m.w:'m'}]}),true);render()}}catch{bad++}}
  toast(bad?`Your notes are back, but ${bad} pictures would not load.`:`Brought back ${count(l)} notes.`)};
const readFile=async f=>{if(!f)return;const s=await f.text();if(/\.json$/i.test(f.name))return restore(s);const l=/<opml/i.test(s)?parseOpml(s):parseLines(s);if(!l?.length)return toast('No notes were found in that file.');
  act(()=>{const g=kids(zoom).filter(i=>!N.get(i).t&&!N.get(i).im.length&&!kids(i).length);plant(zoom,kids(zoom).length,zoom==='root'?[{t:esc(f.name.replace(/\.\w+$/,'')),kids:l}]:l);g.forEach(i=>put(i,null))});$('morep').hidden=true;toast(`Added ${count(l)} notes.`,'Undo',DO.undo)};
$('imp').onchange=e=>{readFile(e.target.files[0]);e.target.value=''};
$('m-imp').onclick=()=>$('imp').click();$('m-bak').onclick=backup;$('m-txt').onclick=()=>saveFile('my-notes.txt','text/plain',asText(all()));
$('m-copy').onclick=()=>navigator.clipboard.writeText(asText(all())).then(()=>toast('Copied.'),()=>toast('Your browser blocked copying. Press '+M+' A twice in a note, then '+M+' C.'));
for(const [b,p,o] of [['look','lookp','morep'],['more','morep','lookp']]){$(b).onclick=()=>{$(o).hidden=true;$(p).hidden=!$(p).hidden;if(p==='lookp'&&!$(p).hidden)drawLook()};$(p).addEventListener('click',e=>{if(e.target.closest('[data-x]'))$(p).hidden=true})}

/* ---------- top bar ---------- */
let qt;$('q').oninput=e=>{clearTimeout(qt);qt=setTimeout(()=>{query=e.target.value.trim();render()},120)};
$('q').onkeydown=e=>{if((e.key==='Enter'||e.key==='ArrowDown')&&hits){e.preventDefault();const f=visible().find(i=>hits.get(i));if(f)focus(f,'end')}};
$('fold').onclick=()=>foldAll(1);$('unfold').onclick=()=>foldAll(0);
$('today').onclick=()=>{if(!opened)return;const d=new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'});go('root');
  const id=act(()=>{const m=N.has(MAIN)?MAIN:'root';if(node(m).c)put(m,{c:0});let t=kids(m).find(i=>plain(N.get(i).t).trim()===d);if(!t)t=addAt(m,0,{t:esc(d),h:1});if(N.get(t).c)put(t,{c:0});const l=kids(t).at(-1);return l&&!N.get(l).t&&!N.get(l).im.length&&!kids(l).length?l:addAt(t,kids(t).length)});focus(id,'end')};

const cached=ls.get('rabbit.lookcache');if(cached)look={...LK,...cached};applyLook();
boot();
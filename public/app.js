const $=id=>document.getElementById(id);
const nf=(n,d)=>n.toLocaleString(LOC(),{minimumFractionDigits:d,maximumFractionDigits:d});
const fmt=n=>Number(n).toLocaleString(LOC(),{minimumFractionDigits:2,maximumFractionDigits:6});
const brl=n=>n.toLocaleString(LOC(),{style:'currency',currency:'BRL'});
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---------- navegação ---------- */
function go(tab){
  if(!$('v-'+tab)) tab='home';
  document.querySelectorAll('.view').forEach(v=>v.classList.toggle('on',v.id==='v-'+tab));
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.go===tab));
  try{history.replaceState(null,'',tab==='home'?'/':'/?tab='+tab)}catch(e){}
  window.scrollTo(0,0);
  if(tab!=='suporte') supportClose();
  if(tab==='suporte') supportOpen();
  if(tab==='carteira') initWallet();
  if(tab==='conta') renderConta();
  if(tab==='depositar') loadDeposit();
  if((tab==='home'||tab==='render') && signedIn) refreshAll();
}
document.addEventListener('click',e=>{const t=e.target.closest('[data-go]'); if(!t) return; go(t.dataset.go); const sc=t.dataset.scroll; if(sc) setTimeout(()=>{const el=$(sc); if(el&&el.offsetParent) el.scrollIntoView({behavior:'smooth',block:'start'})},350)});

/* ---------- unidades (6 casas) ---------- */
const unitsOf=s=>{const [i,d='']=String(s).split('.');return BigInt(i+d.padEnd(6,'0').slice(0,6))};
function unitsStr(u){const s=u.toString().padStart(7,'0');const i=s.slice(0,-6),d=s.slice(-6).replace(/0+$/,'');return i+(d?(L(',','.'))+d:'')}

/* ---------- dados reais (lidos da blockchain) ---------- */
function backedUp(){try{return localStorage.getItem('flexBackup')==='1'}catch(e){return false}}
const MIN_ETH=50000000000000n; /* 0,00005 ETH: folga para aprovar + depositar na Base */
let P=null, earn=null, apyV=null, rate=null, ethUsdV=null, act=null, actFail=false, gate='load', busyOp=false, refreshing=null;
const GATE_TXT={
  off:'A carteira ainda não está configurada.',
  login:'Para ver seu saldo e começar a render, ative sua carteira. Leva um minuto.',
  err:'Não foi possível carregar a carteira agora. Verifique a conexão e tente de novo.'
};
function balHTML(v){
  const [i,d]=v.toFixed(6).split('.');
  return nf(Number(i),0)+'<span class="dec"><b>,</b>'+d.split('').map(c=>'<i>'+c+'</i>').join('')+'</span>';
}
async function ensureAddr(){
  const r=await wEnsure();
  if(r.off) return 'off';
  if(!(await W.isSignedIn())) return 'login';
  wAddr=wAddr||await W.address();
  return wAddr?'ok':'login';
}
function renderGate(){
  const ok=gate==='ok', txt=GATE_TXT[gate]||'';
  $('h-none').classList.toggle('hide',ok||gate==='load');
  $('hero').classList.toggle('hide',!ok&&gate!=='load');
  $('r-need').classList.toggle('hide',ok||gate==='load');
  $('r-main').classList.toggle('hide',!ok);
  $('hNoneTxt').textContent=txt; $('rNeedTxt').textContent=txt;
  const retry=gate==='err';
  $('hNoneBtn').textContent=$('rNeedBtn').textContent=retry?'Tentar de novo':'Ativar carteira';
  $('hNoneBtn').dataset.go=$('rNeedBtn').dataset.go=retry?'':'carteira';
  if(gate==='off'){$('hNoneBtn').classList.add('hide');$('rNeedBtn').classList.add('hide')}
  else{$('hNoneBtn').classList.remove('hide');$('rNeedBtn').classList.remove('hide')}
}
// Dados do histórico que não batem com o saldo (ex.: o depósito ainda não apareceu na leitura): não mostra rendimento.
// "dia 15/31": dia do mês em horário de Brasília e quantos dias o mês tem.
function monthDay(){
  const p=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).split('-').map(Number);
  return '· '+L('dia ','day ')+p[2]+'/'+new Date(p[0],p[1],0).getDate();
}
function earnBad(){
  if(!P||!earn||earn.shares!==P.sharesUnits||P.assetsUnits===0n) return false;
  if(earn.deposited===0n) return true;
  if(earn.month&&earn.month.startAssets+earn.month.deposited===0n) return true;
  return false;
}
let earnTry=0, earnTimer=null;
function loadEarn(fresh){
  if(!P||!wAddr) return;
  const sh=P.sharesUnits;
  W.earnings(wAddr,fresh).then(x=>{
    earn={deposited:x.deposited,withdrawn:x.withdrawn,month:x.month,shares:sh}; renderAll();
    clearTimeout(earnTimer);
    if(earnBad()){ if(earnTry<4){ earnTry++; earnTimer=setTimeout(()=>loadEarn(true),15000) } } else earnTry=0;
  }).catch(()=>{});
}
function renderAll(){
  renderGate();
  if(gate!=='ok') return;
  const has=!!P;
  const total=has?Number(P.usdc)+Number(P.vaultAssets):0;
  $('bal').innerHTML=has?balHTML(total):'—';
  $('brlEst').textContent=has&&rate?(total>0?'≈ '+brl(total*rate)+' · ':'')+'1 USDC ≈ '+brl(rate)+' (aprox.)':'';
  $('sEarn').textContent=has?fmt(P.vaultAssets):'—';
  $('sWallet').textContent=has?fmt(P.usdc):'—';
  { const g=$('sGain'), row=$('gainRow'); let t='—', show=true;
    if(has&&earn&&earn.shares===P.sharesUnits&&!earnBad()){
      const gain=P.assetsUnits+earn.withdrawn-earn.deposited, gp=gain>0n?gain:0n, v=Number(gp)/1e6;
      if(earn.deposited===0n&&P.assetsUnits===0n) show=false;
      else t='+'+fmt(v)+' USDC'+(rate?' ≈ '+brl(v*rate):'');
    }
    row.classList.toggle('hide',!show); g.textContent=t }
  { const g=$('sMonth'), row=$('monthRow'); let t='—', show=true;
    if(has&&earn&&earn.shares===P.sharesUnits&&!earnBad()){
      if(earn.deposited===0n&&P.assetsUnits===0n) show=false;
      else if(earn.month){
        const m=earn.month, gain=P.assetsUnits+m.withdrawn-m.deposited-m.startAssets, gp=gain>0n?gain:0n, v=Number(gp)/1e6;
        t='+'+fmt(v)+' USDC'+(rate?' ≈ '+brl(v*rate):'');
      } else show=false;
    }
    $('mDays').textContent=show?monthDay():''; row.classList.toggle('hide',!show); g.textContent=t }
  { const e=$('sEth'); e.textContent=has?Number(P.eth).toLocaleString(LOC(),{maximumFractionDigits:6})+' ETH'+(ethUsdV?' ≈ US$ '+(Number(P.eth)*ethUsdV).toLocaleString(LOC(),{minimumFractionDigits:2,maximumFractionDigits:2}):'')+(P.ethWei<MIN_ETH?L(' · baixo',' · low'):''):'—'; e.classList.toggle('low',!!(has&&P.ethWei<MIN_ETH)) }
  const apyTxt=apyV!==null?nf(apyV*100,2)+'%':'—';
  $('apy').textContent=apyTxt; $('rApy').textContent=apyTxt;
  $('rDay').textContent=apyV!==null?'Média de 7 dias · variável':'Variável, não garantida';
  $('rBal').textContent=has?fmt(P.vaultAssets):'—';
  $('rAvail').textContent=has?fmt(P.usdc):'—';
  $('rwAvail').textContent=has?fmt(P.withdrawable):'—';
  $('h-hint').classList.toggle('hide',!(has&&P.usdcUnits===0n&&P.assetsUnits===0n));
  if(W){ $('rExplorer').href=W.vault.explorerUrl; $('rMorpho').href=W.vault.morphoUrl; $('histLink').href=W.chain.explorer+'/address/'+wAddr; }
  $('h-backup').classList.toggle('hide',!(has&&total>0&&!backedUp()));
  $('rEthWarn').classList.toggle('hide',!(has&&P.ethWei<MIN_ETH));
  drawActivity();
}
function refreshAll(){
  if(refreshing) return refreshing;
  refreshing=(async()=>{
    try{ gate=await ensureAddr() }catch(e){ gate='err' }
    if(gate!=='ok'){ P=null; earn=null; renderAll(); return }
    try{ P=await W.portfolio(wAddr) }catch(e){ P=null }
    renderAll();
    W.apy().then(x=>{apyV=x;renderAll()}).catch(()=>{});
    W.usdBrl().then(x=>{rate=x;renderAll()}).catch(()=>{});
    W.ethUsd().then(x=>{ethUsdV=x;renderAll()}).catch(()=>{});
    if(P){ loadEarn(!earn||earn.shares!==P.sharesUnits) } // saldo mudou: pede dados novos, sem cache do servidor
    loadActivity();
  })().finally(()=>{refreshing=null});
  return refreshing;
}
$('hNoneBtn').addEventListener('click',()=>{ if(gate==='err') refreshAll() });
$('rNeedBtn').addEventListener('click',()=>{ if(gate==='err') refreshAll() });

/* ---------- movimentações ---------- */
const I_IN='<svg viewBox="0 0 24 24"><path d="M17 7L7 17M15 17H7V9"/></svg>';
const I_OUT='<svg viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8"/></svg>';
const KIND={
  'in':['Recebido','in',1],'out':['Enviado','out',-1],
  'vault-in':['Depositado no cofre','out',-1],'vault-out':['Resgatado do cofre','in',1]
};
async function loadActivity(){
  try{ act=await W.activity(wAddr); actFail=false }catch(e){ actFail=true }
  drawActivity();
}
function drawActivity(){
  const el=$('hist');
  if(gate!=='ok'){ el.innerHTML=''; return }
  if(actFail&&!act){ el.innerHTML='<div class="empty">Não foi possível carregar o histórico agora. Veja no explorador abaixo.</div>'; return }
  if(!act){ el.innerHTML='<div class="empty">Carregando…</div>'; return }
  if(!act.length){ el.innerHTML='<div class="empty">Quando você depositar ou resgatar, aparece aqui.</div>'; return }
  el.innerHTML=act.slice(0,8).map(e=>{
    const k=KIND[e.kind]||['Movimentação','in',1];
    const d=e.ts?new Date(e.ts).toLocaleDateString(LOC(),{day:'2-digit',month:'short'}):'';
    const who=e.other?' · '+esc(e.other.slice(0,6)+'…'+e.other.slice(-4)):'';
    return '<div class="tx"><div class="ic '+k[1]+'">'+(k[2]>0?I_IN:I_OUT)+'</div><div class="m"><b>'+k[0]+'</b><span>'+d+who+'</span></div><div class="r"><b>'+(k[2]>0?'+':'−')+fmt(e.amount)+'</b><span>USDC</span></div></div>';
  }).join('');
}

/* ---------- render: depositar / resgatar ---------- */
document.querySelectorAll('.chip[data-t]').forEach(c=>c.onclick=()=>{
  if(!P) return;
  const pct=BigInt(c.dataset.rp), dep=c.dataset.t==='dep';
  const base=dep?P.usdcUnits:unitsOf(P.withdrawable);
  $(dep?'rAmt':'rwAmt').value=unitsStr(pct===100n?base:base*pct/100n);
});
function setBusy(b){ busyOp=b; ['rBtn','rwBtn'].forEach(id=>$(id).disabled=b) }
const STEP={approve:'Passo 1: autorize o USDC na sua carteira…',wait:'Aguardando a confirmação da rede…',deposit:'Assinando o depósito…',withdraw:'Assinando o resgate…'};
function stepMsg(m){return s=>{ let t=STEP[s.step]||'Processando…'; if(s.total>1&&s.step==='deposit') t='Passo '+s.n+' de '+s.total+': '+t; wLoad(m,t) }}
function doneMsg(m,text,hash){
  m.className='msg ok'; m.textContent=text+' ';
  if(hash){const a=document.createElement('a');a.href=W.chain.explorer+'/tx/'+hash;a.target='_blank';a.rel='noopener';a.textContent='Ver no explorador';m.appendChild(a)}
}
async function runOp(btn,m,label,fn){
  if(busyOp||!P) return;
  setBusy(true); const old=btn.textContent; btn.textContent=t(label);
  try{ await fn() }
  catch(e){
    if(e&&e.code==='SESSION_EXPIRED'){ wMsg(m,'Sua sessão da carteira expirou. Vá em Carteira e entre de novo com o código do e-mail.',false); gate='login'; wAddr=null; renderAll() }
    else if(e&&e.code==='PENDING'){ doneMsg(m,'Enviado, mas a rede ainda não confirmou. Confira o andamento:',e.hash); setTimeout(refreshAll,8000) }
    else wMsg(m,wErr(e),false);
  }
  btn.textContent=old; setBusy(false);
}
$('rBtn').onclick=()=>{
  const m=$('rMsg'), v=$('rAmt').value; m.textContent=''; m.className='msg';
  if(!P){wMsg(m,'Aguarde o carregamento dos saldos.',false);return}
  const bad=W.validateDeposit(v,P);
  if(bad){wMsg(m,bad,false);return}
  if(P.ethWei<MIN_ETH){wMsg(m,'Falta ETH na carteira para pagar a taxa de rede. Envie cerca de US$ 1 em ETH (rede Base) pela aba Depositar.',false);return}
  if(!confirm(L('Depositar '+v.replace('.',',')+' USDC no cofre Steakhouse Prime USDC (Morpho, rede Base)?\n\nA taxa de rendimento varia e não é garantida. Há risco de perda (falha de contrato, de quem gerencia o cofre ou de tomadores). Você poderá resgatar quando houver liquidez.','Deposit '+v.replace(',','.')+' USDC into the Steakhouse Prime USDC vault (Morpho, Base network)?\n\nThe yield rate varies and is not guaranteed. There is a risk of loss (contract failure, vault manager error or borrowers). You can withdraw when there is liquidity.'))) return;
  runOp($('rBtn'),m,'Depositando…',async()=>{
    const h=await W.deposit(v,stepMsg(m));
    $('rAmt').value=''; doneMsg(m,'Depósito confirmado.',h); await refreshAll();
  });
};
$('rwBtn').onclick=()=>{
  const m=$('rwMsg'), v=$('rwAmt').value; m.textContent=''; m.className='msg';
  if(!P){wMsg(m,'Aguarde o carregamento dos saldos.',false);return}
  const all=P.sharesUnits>0n && ($('rwAmt').value.trim()==='' ? false : parseAmountUI(v)===P.assetsUnits);
  const bad=W.validateWithdraw(v,all,P);
  if(bad){wMsg(m,bad,false);return}
  if(P.ethWei<MIN_ETH){wMsg(m,'Falta ETH na carteira para pagar a taxa de rede. Envie cerca de US$ 1 em ETH (rede Base) pela aba Depositar.',false);return}
  if(!confirm(L('Resgatar '+(all?'todo o saldo ('+fmt(P.vaultAssets)+')':v.replace('.',','))+' USDC do cofre para a sua carteira?','Withdraw '+(all?'the whole balance ('+fmt(P.vaultAssets)+')':v.replace(',','.'))+' USDC from the vault to your wallet?'))) return;
  runOp($('rwBtn'),m,'Resgatando…',async()=>{
    const h=await W.withdraw(v,all,stepMsg(m));
    $('rwAmt').value=''; doneMsg(m,'Resgate confirmado. O USDC voltou para a sua carteira.',h); await refreshAll();
  });
};
function parseAmountUI(s){
  let t=String(s||'').trim().replace(',','.'); if(!/^\d+(\.\d{1,6})?$/.test(t)) return null; return unitsOf(t);
}


/* ---------- suporte ---------- */
const FAQ={
  'Como depositar?':'Em Depositar, copie o endereço da sua carteira e envie USDC pela rede Base. O foco do Flex é USDC (e ETH para taxas) na rede Base: outras moedas enviadas pela Base ficam na sua carteira, mas o Flex não dá suporte a elas. Você também precisa de um pouco de ETH na Base para a taxa. Depois, em Render, escolha quanto colocar para render.',
  'Onde está meu dinheiro?':'Na sua carteira e, se você depositou, no cofre. Tudo na rede Base. O Flex não guarda o seu dinheiro: os saldos são lidos da blockchain.',
  'Preciso de ETH?':'Sim, para a taxa da rede (centavos de dólar por operação). Envie cerca de US$ 1 em ETH, pela rede Base, para o endereço da aba Depositar.',
  'Quanto rende?':'A taxa do cofre varia e não é garantida, e há risco de perda. Os detalhes estão em Render, em "Como funciona e riscos".',
  'Como resgatar?':'Em Render, use Resgatar. O USDC volta para a sua carteira, desde que o cofre tenha liquidez.',
  'Enviei outra moeda':'Se foi pela rede Base, a moeda continua na sua carteira, mas o Flex só dá suporte a USDC e ETH. Para tirá-la de lá, abra Carteira, toque em “Exportar chave privada” e importe a chave em outra carteira, como a MetaMask. Guarde a chave com cuidado e nunca a envie a ninguém. Se foi por outra rede, conte aqui, com o endereço da transação, e a equipe olha. Não há garantia de recuperação.',
  'Perdi meu e-mail':'Só a chave privada exportada recupera a carteira. Se você exportou, guarde-a. Se não, fale com a equipe.',
  'E o Pix?':'Ainda não está disponível. Quando estiver, aparece na aba Pix.'
};
// Resposta automática: reconhece o assunto da mensagem e responde na hora com o texto do FAQ (só no app, não é gravada).
const AUTO_RULES=[
  ['Enviei outra moeda',/rede errada|wrong network|outra moeda|outro token|other (coin|token)|enviei (errado|para (a )?rede)|sent .*wrong/],
  ['Perdi meu e-mail',/perdi|esqueci|recuperar|nao consigo entrar|lost (my )?(email|access)|recover/],
  ['E o Pix?',/\bpix\b/],
  ['Como resgatar?',/resgat|sacar|saque|retirar|withdraw|redeem|cash ?out/],
  ['Preciso de ETH?',/\beth\b|taxa de rede|\bgas\b|network fee/],
  ['Quanto rende?',/rend(e|imento|er)|juros|\bapy\b|yield|interest|\bearn/],
  ['Onde está meu dinheiro?',/onde (esta|fica)|meu dinheiro|meu saldo|where.*(money|funds|balance)/],
  ['Como depositar?',/deposit|colocar dinheiro|enviar usdc|como envio|add funds|send usdc/]
];
function autoTopic(text){
  const t=String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  for(const [k,re] of AUTO_RULES) if(re.test(t)) return k;
  return null;
}
let sMsgs=[], sReadAt=0, sLocal=[], sTimer=null, sBusy=false, sFirst=true, sTick=0, sActive=Date.now(), sGreeted=false;
const SEEN_KEY='flexSeen';
const seenTs=()=>{try{return Number(localStorage.getItem(SEEN_KEY)||0)}catch(e){return 0}};
async function sApi(opts){
  const tok=window.getToken?await window.getToken():null;
  if(!tok) throw new Error('Entre na sua conta para falar com o suporte.');
  const r=await fetch('/api/support',{...opts,headers:{'content-type':'application/json',Authorization:'Bearer '+tok}});
  let j={}; try{j=await r.json()}catch(e){}
  if(!r.ok) throw new Error(j.error||'Não foi possível falar com o suporte agora.');
  return j;
}
const latestTeamTs=()=>sMsgs.reduce((t,m)=>m.from==='admin'?Math.max(t,Date.parse(m.ts)||0):t,0);
function updateDot(){ $('helpDot').classList.toggle('hide',!(latestTeamTs()>seenTs()) || $('v-suporte').classList.contains('on')) }
function dayLabel(ts){
  const d=new Date(ts), n=new Date(), s=x=>new Date(x.getFullYear(),x.getMonth(),x.getDate()).getTime(), diff=Math.round((s(n)-s(d))/86400000);
  if(diff===0) return 'Hoje'; if(diff===1) return 'Ontem';
  const t=d.toLocaleDateString(LOC(),{weekday:'long',day:'numeric',month:'long'}); return t.charAt(0).toUpperCase()+t.slice(1);
}
const hhmm=ts=>new Date(ts).toLocaleTimeString(LOC(),{hour:'2-digit',minute:'2-digit'});
const I_CHECK='<svg viewBox="0 0 24 24"><path d="M2 13l4 4L14 8M10 15l2 2L22 8"/></svg>';
function chip(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;return b}
function drawChat(){
  const el=$('sChat'), near=el.scrollHeight-el.scrollTop-el.clientHeight<90;
  el.textContent='';
  const items=[
    ...sMsgs.map(m=>({kind:m.from==='admin'?'team':'me',text:m.text,ts:Date.parse(m.ts)||0,pending:m.pending})),
    ...sLocal
  ].sort((x,y)=>x.ts-y.ts);
  const bub=(it)=>{
    const b=document.createElement('div'); b.className='bub '+it.kind;
    if(it.kind==='team'||it.kind==='bot'){ const w=document.createElement('span'); w.className='who'; w.textContent=it.kind==='team'?'Equipe Flex':'Assistente Flex'; b.appendChild(w) }
    b.appendChild(document.createTextNode(it.text));
    const s=document.createElement('small'); s.textContent=it.pending?'Enviando…':hhmm(it.ts); b.appendChild(s);
    return b;
  };
  // boas-vindas (só no app, não é gravada)
  const hi=document.createElement('div'); hi.className='bub bot';
  const w=document.createElement('span'); w.className='who'; w.textContent='Assistente Flex'; hi.appendChild(w);
  hi.appendChild(document.createTextNode('Olá! Escolha um assunto abaixo ou escreva a sua mensagem. A equipe responde por aqui.')); el.appendChild(hi);
  const qr=document.createElement('div'); qr.className='qr';
  Object.keys(FAQ).forEach(q=>qr.appendChild(chip(q,()=>askFaq(q))));
  el.appendChild(qr);
  let lastDay='', lastMeIdx=-1;
  items.forEach((it,i)=>{ if(it.kind==='me') lastMeIdx=i });
  items.forEach((it,i)=>{
    const dl=dayLabel(it.ts);
    if(dl!==lastDay){ const d=document.createElement('div'); d.className='day'; d.textContent=dl; el.appendChild(d); lastDay=dl }
    el.appendChild(bub(it));
    if(it.kind==='bot'&&it.chips){ const q=document.createElement('div'); q.className='qr'; q.appendChild(chip('Falar com a equipe',()=>$('sText').focus())); el.appendChild(q) }
    if(i===lastMeIdx&&!it.pending){ const r=document.createElement('div'); const read=sReadAt>=it.ts&&sReadAt>0; r.className='rd'+(read?' ok':''); r.innerHTML=read?I_CHECK+'Lido':'Enviado'; el.appendChild(r) }
  });
  if(near||sFirst) el.scrollTop=el.scrollHeight;
}
function askFaq(q){
  const now=Date.now();
  sLocal.push({kind:'me',text:q,ts:now,local:true},{kind:'bot',text:FAQ[q],ts:now+1,chips:true});
  sFirst=true; drawChat(); sFirst=false;
}
async function loadSupport(quiet){
  if(sBusy) return;
  try{
    const j=await sApi({method:'GET'}); sMsgs=j.messages||[]; sReadAt=j.readAt?Date.parse(j.readAt)||0:0;
    if($('v-suporte').classList.contains('on')){ drawChat(); sFirst=false; try{localStorage.setItem(SEEN_KEY,String(Math.max(latestTeamTs(),seenTs())))}catch(e){} }
    updateDot();
  }catch(e){ if(!quiet) wMsg($('sMsg'),e.message,false) }
}
function supportOpen(){
  sFirst=true; sActive=Date.now(); $('sMsg').textContent=''; $('sMsg').className='msg'; drawChat(); loadSupport(false);
  clearInterval(sTimer);
  // 3 s com a conversa ativa; depois de 2 min parado, 9 s
  sTimer=setInterval(()=>{ if(document.hidden) return; sTick++; if(Date.now()-sActive>120000 && sTick%3) return; loadSupport(true) },3000);
  updateDot();
}
function supportClose(){ clearInterval(sTimer); sTimer=null }
function growBox(){ const b=$('sText'); b.style.height='24px'; b.style.height=Math.min(b.scrollHeight,120)+'px' }
$('sText').addEventListener('input',()=>{ growBox(); sActive=Date.now() });
$('sText').addEventListener('keydown',e=>{ if(e.key==='Enter'&&!e.shiftKey&&matchMedia('(pointer:fine)').matches){ e.preventDefault(); $('sSend').click() } });
$('sSend').onclick=async()=>{
  const m=$('sMsg'), box=$('sText'), text=box.value.trim();
  m.textContent=''; m.className='msg';
  if(!text||sBusy) return;
  sBusy=true; sActive=Date.now(); $('sSend').disabled=true;
  const tmp={from:'user',text,ts:new Date().toISOString(),pending:true}; sMsgs.push(tmp); box.value=''; growBox(); sFirst=true; drawChat(); sFirst=false;
  try{
    const body={text}; if($('sAddr').checked && wAddr) body.addr=wAddr;
    const j=await sApi({method:'POST',body:JSON.stringify(body)});
    sMsgs[sMsgs.indexOf(tmp)]=j.message;
    const topic=autoTopic(text);
    if(topic){ sLocal.push({kind:'bot',text:FAQ[topic],ts:Date.now()},{kind:'bot',text:'Resposta automática. A equipe também recebeu a sua mensagem e responde aqui se precisar.',ts:Date.now()+1,chips:true}) }
    else if(!sGreeted && !sMsgs.some(x=>x.from==='admin')){ sGreeted=true; sLocal.push({kind:'bot',text:'Recebemos a sua mensagem. A equipe responde aqui na conversa. Você também verá um aviso em Ajuda quando chegar a resposta.',ts:Date.now()}) }
  }catch(e){ sMsgs.splice(sMsgs.indexOf(tmp),1); box.value=text; growBox(); wMsg(m,e.message,false) }
  sBusy=false; $('sSend').disabled=false; drawChat();
};
/* aviso de resposta nova (sem abrir o chat) */
let sBadgeTimer=null;
function startBadge(){ clearInterval(sBadgeTimer); loadSupport(true); sBadgeTimer=setInterval(()=>{ if(!document.hidden && !$('v-suporte').classList.contains('on')) loadSupport(true) },60000) }
function stopBadge(){ clearInterval(sBadgeTimer); sBadgeTimer=null; supportClose(); sMsgs=[]; sLocal=[]; sReadAt=0; sGreeted=false; $('helpDot').classList.add('hide') }

/* ---------- depósito ---------- */
$('dCopy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('dAddr').textContent);$('dCopy').textContent='Endereço copiado'}
  catch(e){$('dCopy').textContent='Selecione e copie o endereço'}
  setTimeout(()=>$('dCopy').textContent='Copiar endereço',2000);
};
const dShow=id=>['d-load','d-ready','d-none','d-off','d-err'].forEach(x=>$(x).classList.toggle('hide',x!==id));
async function loadDeposit(){
  dShow('d-load');
  try{
    const r=await wEnsure();
    if(r.off){ dShow('d-off'); return }
    const a=await W.address();
    if(!a){ dShow('d-none'); return }
    $('dAddr').textContent=a; $('dExplorer').href=W.chain.explorer+'/address/'+a; dShow('d-ready');
  }catch(e){ $('dErr').textContent='Não foi possível carregar a carteira: '+wErr(e); dShow('d-err') }
}
$('dRetry').onclick=loadDeposit;

/* ---------- carteira (Base Mainnet) ---------- */
let W=null, wAddr=null, wBal=null, wBusy=false, wStarted=false;
const wShow=id=>['w-load','w-off','w-login','w-main'].forEach(x=>$(x).classList.toggle('hide',x!==id));
const wMsg=(el,text,ok)=>{el.className='msg '+(ok?'ok':'err');el.textContent=text};
function wLoad(el,text){el.className='msg load';el.textContent='';const i=document.createElement('span');i.className='spin';i.setAttribute('aria-hidden','true');el.append(i,text)}
const short=a=>a.slice(0,6)+'…'+a.slice(-4);
function wErr(e){const m=(e&&e.message)||'';if(/Network ?Error|ERR_NETWORK/i.test(m))return 'A carteira não respondeu agora. Aguarde um instante e toque em Enviar código de novo.';if(/nonce/i.test(m))return 'A rede ainda estava processando a operação anterior. Aguarde alguns segundos e tente de novo. Nada foi perdido.';if(/dynamically imported|Failed to fetch|Load failed/i.test(m))return 'Sem conexão ou bloqueio do navegador. Verifique a internet e tente de novo.';return m&&m.length<140?m:'Algo deu errado. Tente de novo.'}

let wReady=null;
/* Modo proxy (login em navegadores com anti-rastreamento): ative com /?proxy=1, desative com /?proxy=0, ou walletConfig.useProxy. */
function useProxy(cfg){
  try{
    const q=new URLSearchParams(location.search).get('proxy');
    if(q==='1'||q==='0') localStorage.setItem('flexProxy',q);
    const s=localStorage.getItem('flexProxy');
    if(s) return s==='1';
  }catch(e){}
  return !!(cfg&&cfg.useProxy);
}
async function wEnsure(){
  if(!wReady) wReady=(async()=>{
    const cfg=(await import('/wallet-config.js')).walletConfig;
    if(!cfg||!cfg.cdpProjectId||String(cfg.cdpProjectId).startsWith('COLE')) return {off:true};
    const mod=(await import('/wallet.js')).default;
    await mod.init(cfg.cdpProjectId,{proxy:useProxy(cfg)});
    W=mod; return {off:false};
  })().catch(e=>{wReady=null;throw e});
  return wReady;
}
async function initWallet(){
  if(wStarted){ if(W && wAddr) refreshWallet(); return }
  wStarted=true; wShow('w-load');
  try{
    const r=await wEnsure();
    if(r.off){ wShow('w-off'); wStarted=false; return }
    if(await W.isSignedIn()){ await openWallet() } else { $('wEmail').value=$('wEmail').value||window.flexEmail||''; wShow('w-login') }
  }catch(e){
    wStarted=false; wShow('w-login');
    wMsg($('wLoginMsg'),'Não foi possível carregar a carteira: '+wErr(e),false);
  }
}
async function openWallet(){
  wAddr=await W.address();
  if(!wAddr){ wShow('w-login'); return }
  $('wAddr').textContent=wAddr;
  $('wExplorer').href=W.chain.explorer+'/address/'+wAddr;
  wShow('w-main'); refreshWallet(); if(signedIn) refreshAll();
}
async function refreshWallet(){
  try{
    wBal=await W.balances(wAddr);
    $('wUsdc').textContent=Number(wBal.usdc).toLocaleString(LOC(),{minimumFractionDigits:2,maximumFractionDigits:6});
    $('wEth').textContent=Number(wBal.eth).toLocaleString(LOC(),{maximumFractionDigits:6});
  }catch(e){ $('wUsdc').textContent='—'; $('wEth').textContent='—' }
}
$('wSend').onclick=async()=>{
  const email=$('wEmail').value.trim(), m=$('wLoginMsg');
  if(!email){wMsg(m,'Digite seu e-mail.',false);return}
  $('wSend').disabled=true; wLoad(m,'Enviando o código…');
  try{ try{ await W.startEmail(email) }catch(e1){ if(/Network ?Error|ERR_NETWORK/i.test((e1&&e1.message)||'')){ await new Promise(r=>setTimeout(r,1500)); await W.startEmail(email) } else throw e1 } $('w-code').classList.remove('hide'); $('wOtp').focus(); wMsg(m,'Enviamos um código para '+email+'.',true) }
  catch(e){ wMsg(m,wErr(e),false) }
  $('wSend').disabled=false;
};
$('wVerify').onclick=async()=>{
  const m=$('wLoginMsg'); $('wVerify').disabled=true; wLoad(m,'Criando sua carteira. Isso leva alguns segundos.');
  try{ await W.verifyCode($('wOtp').value); $('wOtp').value=''; $('w-code').classList.add('hide'); m.textContent=''; m.className='msg'; await openWallet() }
  catch(e){ wMsg(m,wErr(e),false) }
  $('wVerify').disabled=false;
};
$('wCopy').onclick=async()=>{
  try{await navigator.clipboard.writeText(wAddr);$('wCopy').textContent='Copiado'}catch(e){$('wCopy').textContent='Selecione'}
  setTimeout(()=>$('wCopy').textContent='Copiar',1800);
};
$('wRefresh').onclick=refreshWallet;
$('wSendUsdc').onclick=async()=>{
  if(wBusy) return;
  const m=$('wSendMsg'), to=$('wTo').value.trim(), v=$('wValue').value;
  m.textContent='';
  const bad=W.validateSend(to,v,wBal&&wBal.usdcUnits);
  if(bad){wMsg(m,bad,false);return}
  if(wBal && wBal.ethWei===0n){wMsg(m,'Você precisa de um pouco de ETH na rede Base para pagar a taxa. Veja “Receber” acima.',false);return}
  if(!confirm(L('Enviar '+v.replace(',','.')+' USDC na rede Base para:\n\n'+to+'\n\nConfira o endereço inteiro. Envios não podem ser desfeitos.','Send '+v.replace(',','.')+' USDC on the Base network to:\n\n'+to+'\n\nCheck the whole address. Sends cannot be undone.'))) return;
  wBusy=true; $('wSendUsdc').disabled=true; $('wSendUsdc').textContent='Enviando…';
  wLoad(m,'Enviando. Pode levar alguns segundos.');
  try{
    const hash=await W.sendUsdc(to,v);
    m.className='msg ok'; m.textContent='Enviado. ';
    const a=document.createElement('a'); a.href=W.chain.explorer+'/tx/'+hash; a.target='_blank'; a.rel='noopener'; a.textContent='Ver no explorador';
    m.appendChild(a); $('wValue').value=''; setTimeout(refreshWallet,4000);
  }catch(e){ if(e&&e.code==='SESSION_EXPIRED') await sessionExpired(); else wMsg(m,wErr(e),false) }
  wBusy=false; $('wSendUsdc').disabled=false; $('wSendUsdc').textContent='Enviar';
};
let exportCleanup=null, exportBusy=false;
function resetExport(){ if(exportCleanup){try{exportCleanup()}catch(e){}} exportCleanup=null; $('w-export').textContent=''; $('wExport').textContent='Exportar chave privada'; }
async function sessionExpired(){ wAddr=null; wBal=null; resetExport(); wShow('w-login'); wMsg($('wLoginMsg'),'Sua sessão da carteira expirou. Entre de novo com o código do e-mail.',false); }
$('wExport').onclick=async()=>{
  if(exportBusy) return;
  const m=$('wExportMsg'); m.textContent='';
  if(exportCleanup){ resetExport(); return }
  exportBusy=true; $('wExport').disabled=true; $('wExport').textContent='Abrindo janela segura…';
  wLoad(m,'Abrindo a janela segura da Coinbase. Isso leva alguns segundos.');
  try{
    const r=await W.exportKey($('w-export'),(status,msg)=>{
      if(status==='ready') { try{localStorage.setItem('flexBackup','1')}catch(e){} $('wExport').disabled=false; $('wExport').textContent='Fechar'; wMsg(m,'Toque em “Copiar chave privada” acima.',true) }
      else if(status==='success') wMsg(m,'Chave copiada. Cole em outra carteira, como a MetaMask, para conferir que é a mesma conta.',true);
      else if(status==='error'){ resetExport(); $('wExport').disabled=false; wMsg(m,msg||'Não foi possível exportar a chave.',false) }
    });
    exportCleanup=r.cleanup;
  }catch(e){
    resetExport();
    if(e&&e.code==='SESSION_EXPIRED') await sessionExpired(); else wMsg(m,wErr(e),false);
  }
  exportBusy=false; $('wExport').disabled=false;
  if(exportCleanup && $('wExport').textContent==='Abrindo janela segura…') $('wExport').textContent='Fechar';
};
function wipeWallet(){ wAddr=null; wBal=null; P=null; act=null; apyV=null; wStarted=false; resetExport(); }
$('wOut').onclick=async()=>{
  try{ if(W) await W.signOut() }catch(e){}
  wipeWallet(); gate='login'; renderAll(); $('w-code').classList.add('hide'); wShow('w-login');
};

/* ---------- idioma ---------- */
$('lang').onclick=()=>flexI18n.set(flexI18n.lang==='en'?'pt':'en');
window.onLang=()=>{
  try{ renderAll() }catch(e){}
  try{ if($('v-suporte').classList.contains('on')) drawChat() }catch(e){}
  try{ if(wBal) $('wUsdc').textContent=Number(wBal.usdc).toLocaleString(LOC(),{minimumFractionDigits:2,maximumFractionDigits:6}), $('wEth').textContent=Number(wBal.eth).toLocaleString(LOC(),{maximumFractionDigits:6}) }catch(e){}
  flexI18n.apply();
};

/* ---------- brilho do cartão (segue o dedo) ---------- */
const hero=$('hero');
hero.addEventListener('pointermove',e=>{
  const r=hero.getBoundingClientRect();
  hero.style.setProperty('--mx',(e.clientX-r.left)+'px');
  hero.style.setProperty('--my',(e.clientY-r.top)+'px');
});
hero.addEventListener('pointerleave',()=>{hero.style.removeProperty('--mx');hero.style.removeProperty('--my')});

/* ---------- instalação (PWA) ---------- */
let deferred=null;
const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
function dismissed(){try{return localStorage.getItem('instX')==='1'}catch(e){return false}}
function showInstall(){ if(!standalone&&!dismissed()&&signedIn) $('inst').classList.remove('hide') }
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;showInstall()});
window.addEventListener('appinstalled',()=>$('inst').classList.add('hide'));
$('instBtn').onclick=async()=>{
  if(deferred){deferred.prompt();await deferred.userChoice;deferred=null;$('inst').classList.add('hide')}
};
$('instX').onclick=()=>{$('inst').classList.add('hide');try{localStorage.setItem('instX','1')}catch(e){}};
if(ios&&!standalone){
  $('instTxt').innerHTML='<b>Instale o Flex</b><br><small>Toque em Compartilhar e depois em “Adicionar à Tela de Início”.</small>';
  $('instBtn').classList.add('hide');
}
window.addEventListener('offline',()=>$('off').classList.remove('hide'));
window.addEventListener('online',()=>{ $('off').classList.add('hide'); if(signedIn) refreshAll() });
if('serviceWorker' in navigator) window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));

/* ---------- início do app / login ---------- */
let signedIn=false, decided=false;
window.startApp=function(email){
  signedIn=true; decided=true; window.flexEmail=email||'';
  $('off').classList.add('hide'); $('off').textContent='Sem conexão. O saldo pode estar desatualizado.';
  gate='load'; $('nav').classList.remove('hide');
  if(email){$('who').textContent=email;$('who').classList.remove('hide');$('out').classList.remove('hide')}
  $('helpBtn').classList.remove('hide'); startBadge();
  go(new URLSearchParams(location.search).get('tab')||'home');
  if(ios&&!standalone&&!dismissed()) $('inst').classList.remove('hide'); else if(deferred) showInstall();
};
window.showAuth=function(){
  signedIn=false; decided=true; try{ if(W) W.signOut() }catch(e){} if(typeof wipeWallet==='function') wipeWallet(); gate='load';
  $('nav').classList.add('hide'); $('who').classList.add('hide'); $('out').classList.add('hide'); $('helpBtn').classList.add('hide'); stopBadge(); $('inst').classList.add('hide');
  $('aPass').value=''; $('off').classList.add('hide');
  document.querySelectorAll('.view').forEach(v=>v.classList.toggle('on',v.id==='v-auth'));
  window.scrollTo(0,0);
};
function renderConta(){
  const funds=!!(P&&(P.assetsUnits>0n||P.usdcUnits>0n));
  $('cFunds').classList.toggle('hide',!funds);
  $('cPassField').classList.toggle('hide',window.flexProvider!=='password');
  ['cOk','cType','cPass'].forEach(i=>{const e=$(i); if(e.type==='checkbox') e.checked=false; else e.value=''});
  $('cDelMsg').textContent=''; $('cDelMsg').className='msg';
}
const cErr=e=>{
  const c=(e&&e.code)||'';
  if(/wrong-password|invalid-credential|invalid-login/.test(c)) return 'Senha incorreta.';
  if(/popup-closed|cancelled-popup|popup-blocked/.test(c)) return 'Confirmação cancelada. Tente de novo.';
  if(/too-many-requests/.test(c)) return 'Muitas tentativas. Aguarde um pouco e tente de novo.';
  if(c==='flex/after') return 'Seus dados foram apagados, mas não foi possível encerrar o login agora. Toque em excluir de novo.';
  return 'Não foi possível excluir agora. Tente de novo.';
};
$('cDelete').onclick=async()=>{
  const m=$('cDelMsg'), b=$('cDelete');
  const say=(t,ok)=>{m.className='msg '+(ok?'ok':'err'); m.textContent=t};
  if(!$('cOk').checked){ say('Marque a caixa para confirmar.'); return }
  if(!/^(excluir|delete)$/i.test($('cType').value.trim())){ say('Digite EXCLUIR para confirmar.'); return }
  const pw=$('cPass').value;
  if(window.flexProvider==='password'&&!pw){ say('Digite a sua senha.'); return }
  b.disabled=true; say('Excluindo…',true);
  try{
    await window.deleteAccount(pw);
    try{ Object.keys(localStorage).filter(k=>/^flex/.test(k)&&k!=='flexLang').forEach(k=>localStorage.removeItem(k)); localStorage.removeItem('instX') }catch(e){}
    try{ if(W) await W.signOut() }catch(e){}
    wipeWallet(); showAuth();
    const am=$('aMsg'); am.className='msg ok'; am.textContent='Conta excluída. Os seus dados foram apagados.';
  }catch(e){ say(cErr(e)) }
  b.disabled=false;
};
window.showConsent=function(){
  signedIn=false; decided=true; gate='load';
  $('nav').classList.add('hide'); $('helpBtn').classList.add('hide'); $('inst').classList.add('hide'); $('off').classList.add('hide');
  document.querySelectorAll('.view').forEach(v=>v.classList.toggle('on',v.id==='v-consent'));
  $('cMsg').textContent=''; window.scrollTo(0,0);
};
document.addEventListener('visibilitychange',()=>{ if(!document.hidden && signedIn) refreshAll() });
setTimeout(()=>{ if(!decided){ $('off').textContent='Não foi possível carregar o login. Verifique a conexão e recarregue.'; $('off').classList.remove('hide') } },6000);

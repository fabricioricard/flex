import { firebaseConfig } from './firebase-config.js';
const SDK='https://www.gstatic.com/firebasejs/10.14.1/';
const $=id=>document.getElementById(id);
const { initializeApp }=await import(SDK+'firebase-app.js');
const { getAuth,onAuthStateChanged,signInWithEmailAndPassword,signInWithPopup,GoogleAuthProvider,signOut }=await import(SDK+'firebase-auth.js');
const auth=getAuth(initializeApp(firebaseConfig));
let cur=null,timer=null,timer2=null,lastKey='',lastWait=-1,actx=null;
function beep(){try{actx=actx||new (window.AudioContext||window.webkitAudioContext)();const o=actx.createOscillator(),g=actx.createGain();o.frequency.value=880;g.gain.value=.08;o.connect(g);g.connect(actx.destination);o.start();o.stop(actx.currentTime+.15)}catch(e){}}
async function api(path,opts={}){
  const tok=await auth.currentUser.getIdToken();
  const r=await fetch('/api/'+path,{...opts,headers:{'content-type':'application/json',Authorization:'Bearer '+tok}});
  let j={};try{j=await r.json()}catch(e){}
  if(!r.ok)throw new Error(j.error||('Erro '+r.status));return j;
}
const fmt=d=>new Date(d).toLocaleString('pt-BR',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});
const short=a=>a?a.slice(0,6)+'…'+a.slice(-4):'';
function show(id){['login','denied','app'].forEach(x=>$(x).classList.toggle('hide',x!==id))}
async function loadThreads(){
  try{
    const j=await api('admin-support'); const box=$('threads'); box.textContent='';
    const wait=j.threads.filter(t=>t.lastFrom==='user').length;
    document.title=(wait?'('+wait+') ':'')+'Flex · Painel do suporte';
    if(lastWait>=0&&wait>lastWait)beep(); lastWait=wait;
    $('empty').classList.toggle('hide',j.threads.length>0); $('empty').textContent='Nenhuma conversa ainda.';
    for(const t of j.threads){
      const b=document.createElement('button');b.type='button';b.className='th'+(cur&&cur.uid===t.uid?' on':'');
      const l=document.createElement('b');const n=document.createElement('span');n.textContent=t.email||t.uid;l.appendChild(n);
      if(t.lastFrom==='user'){const w=document.createElement('span');w.className='wait';w.textContent='AGUARDA';l.appendChild(w)}
      const s=document.createElement('small');s.textContent=(t.lastFrom==='admin'?'Você: ':'')+t.lastText;
      const d=document.createElement('small');d.textContent=fmt(t.lastAt)+(t.addr?' · '+short(t.addr):'');
      b.append(l,s,d);b.onclick=()=>open(t);box.appendChild(b);
    }
  }catch(e){$('empty').classList.remove('hide');$('empty').textContent=e.message}
}
async function open(t){
  cur=t;lastKey='';$('grid').classList.add('open');$('reply').classList.remove('hide');$('rm').textContent='';
  const h=$('head');h.textContent='';h.append(document.createTextNode(t.email||t.uid));
  if(t.addr){h.append(document.createTextNode(' · '));const a=document.createElement('a');a.href='https://basescan.org/address/'+t.addr;a.target='_blank';a.rel='noopener';a.textContent=short(t.addr);h.appendChild(a)}
  await loadConv();loadThreads();
}
async function loadConv(){
  if(!cur)return;
  try{
    const j=await api('admin-support?uid='+encodeURIComponent(cur.uid));
    const key=j.messages.length+':'+(j.messages.at(-1)?.ts||'');if(key===lastKey)return;lastKey=key;
    const c=$('chat');c.textContent='';
    for(const m of j.messages){const b=document.createElement('div');b.className='bub '+m.from;b.append(document.createTextNode(m.text));const s=document.createElement('small');s.textContent=(m.from==='admin'?'Equipe':'Usuário')+' · '+fmt(m.ts);b.appendChild(s);c.appendChild(b)}
    c.scrollTop=c.scrollHeight;
  }catch(e){$('rm').textContent=e.message}
}
$('send').onclick=async()=>{
  const text=$('t').value.trim();if(!text||!cur)return;$('send').disabled=true;$('rm').textContent='';
  try{await api('admin-support',{method:'POST',body:JSON.stringify({uid:cur.uid,text})});$('t').value='';lastKey='';await loadConv();loadThreads()}
  catch(e){$('rm').textContent=e.message}$('send').disabled=false;
};
$('back').onclick=()=>$('grid').classList.remove('open');
const lm=t=>$('lm').textContent=t;
$('in').onclick=()=>signInWithEmailAndPassword(auth,$('e').value.trim(),$('p').value).catch(()=>lm('E-mail ou senha incorretos.'));
$('g').onclick=()=>signInWithPopup(auth,new GoogleAuthProvider()).catch(()=>lm('Não foi possível entrar com o Google.'));
$('out1').onclick=$('out2').onclick=()=>signOut(auth);
onAuthStateChanged(auth,async u=>{
  clearInterval(timer);clearInterval(timer2);cur=null;lastWait=-1;
  if(!u){show('login');return}
  try{
    const w=await api('whoami');
    if(!w.admin){$('dm').textContent=(w.email||'')+' (o e-mail precisa estar verificado e listado em ADMIN_EMAILS)';show('denied');return}
    $('me').textContent=w.email;show('app');loadThreads();
    timer=setInterval(()=>{if(!document.hidden)loadThreads()},5000);timer2=setInterval(()=>{if(!document.hidden)loadConv()},3000);
  }catch(e){$('dm').textContent=e.message;show('denied')}
});

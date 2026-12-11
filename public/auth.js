// Login com Firebase Auth (e-mail/senha e Google). Carregado como módulo ES.
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';

const $ = (id) => document.getElementById(id);
const configured = firebaseConfig.apiKey && !String(firebaseConfig.apiKey).startsWith('COLE');

const MSG = {
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/wrong-password': 'E-mail ou senha incorretos.',
  'auth/user-not-found': 'E-mail ou senha incorretos.',
  'auth/invalid-email': 'E-mail inválido.',
  'auth/email-already-in-use': 'Este e-mail já tem conta. Use Entrar.',
  'auth/weak-password': 'Senha fraca: use pelo menos 6 caracteres.',
  'auth/missing-password': 'Informe a senha.',
  'auth/too-many-requests': 'Muitas tentativas. Aguarde um pouco e tente de novo.',
  'auth/network-request-failed': 'Sem conexão. Verifique a internet.',
  'auth/popup-closed-by-user': '',
  'auth/cancelled-popup-request': '',
  'auth/popup-blocked': 'O navegador bloqueou a janela do Google. Libere pop-ups e tente de novo.',
  'auth/unauthorized-domain': 'Domínio não autorizado no Firebase (Authentication > Settings > Authorized domains).',
  'auth/operation-not-allowed': 'Método de login não ativado no Firebase.',
};

// Versão dos Termos e da Política aceitos. Precisa ser igual a ConsentVersion em core/consent.go.
const TERMS_VERSION = '2026-12-09';
const PENDING = 'flexConsentPending';
const getPending = () => { try { return localStorage.getItem(PENDING) === TERMS_VERSION; } catch (e) { return false; } };
const setPending = (on) => { try { on ? localStorage.setItem(PENDING, TERMS_VERSION) : localStorage.removeItem(PENDING); } catch (e) {} };

async function main() {
  // O SDK só é baixado quando o Firebase está configurado.
  const { initializeApp } = await import(SDK + 'firebase-app.js');
  const {
    getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
    signInWithPopup, GoogleAuthProvider, signOut, sendPasswordResetEmail,
    deleteUser, reauthenticateWithCredential, reauthenticateWithPopup, EmailAuthProvider,
  } = await import(SDK + 'firebase-auth.js');
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  auth.languageCode = (window.flexI18n && window.flexI18n.lang === 'en') ? 'en' : 'pt-BR';

  window.getToken = async () => (auth.currentUser ? auth.currentUser.getIdToken() : null);
  window.signOutNow = () => signOut(auth);

  const say = (text, ok) => {
    const m = $('aMsg');
    m.className = 'msg ' + (ok ? 'ok' : 'err');
    m.textContent = text;
  };
  const busy = (on) => document.querySelectorAll('#v-auth button').forEach((b) => (b.disabled = on));
  const run = async (fn) => {
    say('', true);
    busy(true);
    try { await fn(); }
    catch (e) { say(MSG[e.code] !== undefined ? MSG[e.code] : 'Não foi possível entrar. Tente novamente.', false); }
    busy(false);
  };
  const creds = () => [$('aEmail').value.trim(), $('aPass').value];
  const needTerms = () => {
    if ($('aTerms').checked) return false;
    say('Marque a caixa para aceitar os Termos de uso e a Política de privacidade.', false);
    return true;
  };
  // Pergunta ao servidor se esta conta já aceitou a versão atual. 'ok' | 'need' | 'unknown'.
  const consentCall = async (method, body) => {
    const tok = await window.getToken();
    const r = await fetch('/api/consent', {
      method, headers: { authorization: 'Bearer ' + tok, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  };
  const accept = () => consentCall('POST', { version: TERMS_VERSION });
  const consentState = async () => {
    try { return (await consentCall('GET')).accepted ? 'ok' : 'need'; } catch (e) { return 'unknown'; }
  };

  $('aIn').onclick = () => run(() => signInWithEmailAndPassword(auth, ...creds()));
  $('aUp').onclick = () => {
    if (needTerms()) return;
    setPending(true); // o aceite é registrado assim que a conta existe (onAuthStateChanged)
    run(async () => { try { await createUserWithEmailAndPassword(auth, ...creds()); } catch (e) { setPending(false); throw e; } });
  };
  $('aG').onclick = () => {
    if (needTerms()) return;
    setPending(true);
    run(async () => { try { await signInWithPopup(auth, new GoogleAuthProvider()); } catch (e) { setPending(false); throw e; } });
  };
  $('aReset').onclick = () => run(async () => {
    const [email] = creds();
    if (!email) { say('Digite seu e-mail acima para receber o link.', false); return; }
    await sendPasswordResetEmail(auth, email);
    say('Enviamos um link para redefinir a senha, se o e-mail tiver conta.', true);
  });
  $('out').onclick = () => signOut(auth);

  $('cAccept').onclick = async () => {
    const m = $('cMsg'), b = $('cAccept');
    m.textContent = ''; b.disabled = true;
    try { await accept(); setPending(false); window.startApp(auth.currentUser ? auth.currentUser.email || '' : ''); }
    catch (e) { m.className = 'msg err'; m.textContent = 'Não foi possível registrar o aceite agora. Tente de novo.'; }
    b.disabled = false;
  };
  $('cOut').onclick = () => signOut(auth);

  // Exclui a conta: confirma a identidade de novo, apaga os dados no servidor e depois o login.
  window.deleteAccount = async (password) => {
    const u = auth.currentUser;
    if (!u) throw new Error('sem login');
    if (u.providerData.some((p) => p.providerId === 'password')) {
      await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, password));
    } else {
      await reauthenticateWithPopup(u, new GoogleAuthProvider());
    }
    const tok = await u.getIdToken(true); // token novo, com o login recente
    const r = await fetch('/api/account', { method: 'DELETE', headers: { authorization: 'Bearer ' + tok }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { code: 'flex/server' });
    try { await deleteUser(u); } catch (e) { throw Object.assign(e, { code: 'flex/after' }); }
  };

  onAuthStateChanged(auth, async (u) => {
    if (!u) { setPending(false); window.showAuth(); return; }
    window.flexProvider = u.providerData.some((p) => p.providerId === 'password') ? 'password' : 'google';
    const email = u.email || '';
    if (getPending()) { // acabou de marcar a caixa ao criar a conta ou entrar com o Google
      try { await accept(); setPending(false); window.startApp(email); return; } catch (e) { /* cai na checagem abaixo */ }
    }
    const st = await consentState();
    if (st === 'need') window.showConsent(); // conta antiga ou texto novo: pede o aceite
    else window.startApp(email); // 'ok', ou servidor sem resposta (não trava o acesso à carteira)
  });
}

if (!configured) {
  // Sem Firebase configurado: abre o app direto (modo demo local; na Vercel a API vai recusar).
  window.startApp();
} else {
  main().catch(() => {
    const off = document.getElementById('off');
    off.textContent = 'Não foi possível carregar o login. Verifique a conexão e recarregue.';
    off.classList.remove('hide');
  });
}

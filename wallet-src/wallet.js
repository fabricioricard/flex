// Módulo da carteira do Flex (Base Mainnet). Empacotado por build.mjs em ../public/wallet.js
// e carregado só depois do login. Toda a lógica do cofre fica em earn.js.
import {
  initialize, signInWithEmail, verifyEmailOTP, getCurrentUser, isSignedIn,
  sendEvmTransaction, signOut, createEvmKeyExportIframe, getAccessToken,
} from '@coinbase/cdp-core';
import {
  createPublicClient, http, encodeFunctionData, formatUnits, formatEther, isAddress, parseAbiItem,
} from 'viem';
import { base } from 'viem/chains';
import {
  ERC20, VAULT_ABI, parseAmount, validateDeposit, validateWithdraw, runDeposit, runWithdraw,
  parseApy, parseRate, parseEthUsd, parseActivity,
} from './earn.js';

// Rede única: Base Mainnet. USDC nativo da Circle (developers.circle.com/stablecoins/usdc-contract-addresses).
const net = {
  chain: base, cdp: 'base', label: 'Base',
  usdc: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  rpc: 'https://mainnet.base.org', explorer: 'https://basescan.org',
};
const USDC = net.usdc;
// Cofre Morpho (ERC-4626, Vault V2) "Steakhouse Prime USDC" na Base (aparece como "Steakhouse Prime Instant"
// na Basescan). No V2, maxDeposit/maxWithdraw/maxRedeem podem devolver 0: 0 vale como "desconhecido".
// Rendimento variável, sem garantia. O cofre anterior era 0xbeef0e0834849aCC03f0089F01f4F1Eeb06873C9.
const VAULT = {
  address: '0xbeef0e0834849aCC03f0089F01f4F1Eeb06873C9',
  name: 'Steakhouse Prime USDC', protocol: 'Morpho', curator: 'Steakhouse',
};
const client = createPublicClient({ chain: net.chain, transport: http(net.rpc) });

// Fonte reserva do histórico: lê as transferências de USDC direto da rede Base (RPC), sem depender da Blockscout.
// Só cobre as últimas ~33 horas: é o último recurso. Devolve itens no formato que parseActivity entende.
const TRANSFER_EVT = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 value)');
async function activityFromRpc(addr) {
  const latest = await client.getBlockNumber();
  // O RPC público da Base recomenda intervalos de até 2.000 blocos; 30 trechos cobrem ~33 horas.
  const STEP = 2000n, CHUNKS = 30;
  const seen = new Map();
  let okCalls = 0;
  for (let batch = 0; batch < CHUNKS; batch += 10) {
    const jobs = [];
    for (let k = batch; k < Math.min(batch + 10, CHUNKS); k++) {
      const toBlock = latest - BigInt(k) * STEP;
      if (toBlock < 0n) break;
      const fromBlock = toBlock - STEP + 1n > 0n ? toBlock - STEP + 1n : 0n;
      for (const args of [{ from: addr }, { to: addr }]) {
        jobs.push(client.getLogs({ address: USDC, event: TRANSFER_EVT, args, fromBlock, toBlock })
          .then((r) => { okCalls++; return r; }).catch(() => []));
      }
    }
    for (const l of (await Promise.all(jobs)).flat()) seen.set(`${l.transactionHash}:${l.logIndex}`, l);
    if (seen.size >= 20) break;
  }
  if (okCalls === 0) throw new Error('RPC sem resposta');
  const logs = [...seen.values()].sort((a, b) => (a.blockNumber < b.blockNumber ? 1 : -1)).slice(0, 25);
  const blocks = [...new Set(logs.map((l) => l.blockNumber))];
  const ts = new Map();
  await Promise.all(blocks.map((b) => client.getBlock({ blockNumber: b }).then((x) => ts.set(b, Number(x.timestamp) * 1000)).catch(() => {})));
  return logs.map((l) => ({
    token: { address_hash: USDC, decimals: '6' },
    from: { hash: l.args.from }, to: { hash: l.args.to },
    transaction_hash: l.transactionHash,
    total: { value: String(l.args.value), decimals: '6' },
    timestamp: new Date(ts.get(l.blockNumber) || 0).toISOString(),
  }));
}

let projectId = null;
let flowId = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function address() {
  const u = await getCurrentUser();
  return u?.evmAccountObjects?.[0]?.address || null;
}

/** Renova a sessão da Coinbase. Se falhar, a sessão expirou e é preciso entrar de novo. */
async function ensureSession() {
  let t = null;
  try { t = await getAccessToken({ forceRefresh: true }); } catch { t = null; }
  if (!t) {
    try { await signOut(); } catch {}
    const e = new Error('Sua sessão da carteira expirou. Entre de novo com o código do e-mail.');
    e.code = 'SESSION_EXPIRED';
    throw e;
  }
}

async function estimateGasRetry(args) {
  let last;
  for (let i = 0; i < 3; i++) {
    try { return await client.estimateGas(args); } catch (e) { last = e; await sleep(1200); }
  }
  throw last;
}

/** Monta e envia uma transação EIP-1559 pela carteira da pessoa. Devolve o hash. */
const lastNonce = {}; // último nonce enviado por endereço (evita "nonce too low" com RPC atrasado)

async function sendTx(from, to, data, revertMsg) {
  const fees = await client.estimateFeesPerGas();
  let gas;
  try {
    gas = await estimateGasRetry({ account: from, to, data });
  } catch (e) {
    const m = String(e?.shortMessage || e?.message || '');
    if (/revert|exceed|insufficient|allowance|transfer/i.test(m)) throw new Error(revertMsg || 'A rede recusou a operação. Nada foi movido.');
    throw e;
  }
  const key = String(from).toLowerCase();
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    const rpcNonce = await client.getTransactionCount({ address: from, blockTag: 'pending' });
    const nonce = Math.max(Number(rpcNonce), (lastNonce[key] ?? -1) + 1);
    try {
      const r = await sendEvmTransaction({
        evmAccount: from,
        network: net.cdp,
        transaction: {
          to, data, value: 0n, nonce,
          gas: (gas * 12n) / 10n,
          maxFeePerGas: fees.maxFeePerGas,
          maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
          chainId: net.chain.id, type: 'eip1559',
        },
      });
      lastNonce[key] = nonce;
      return r.transactionHash;
    } catch (e) {
      lastErr = e;
      const m = String(e?.shortMessage || e?.message || '');
      if (!/nonce.{0,12}(too )?low|already known|nonce has already/i.test(m)) throw e;
      lastNonce[key] = Math.max(lastNonce[key] ?? -1, nonce); // o nonce já foi usado: tenta o próximo
      await sleep(1500);
    }
  }
  throw lastErr;
}

async function confirmTx(hash) {
  let rc;
  try {
    rc = await client.waitForTransactionReceipt({ hash, timeout: 120_000, pollingInterval: 2000 });
  } catch {
    const e = new Error('A rede está demorando para confirmar. Veja o status no explorador e atualize depois.');
    e.code = 'PENDING'; e.hash = hash;
    throw e;
  }
  if (rc.status !== 'success') throw new Error('A transação falhou na rede.');
  return rc;
}

const PROXY_PATH = '/cdp/platform';

async function getJSON(url, ms = 7000) {
  const r = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

/** Como getJSON, mas com o login do Flex (as rotas /api/activity e /api/earnings exigem). */
async function getAuthJSON(url, ms = 7000) {
  let token = '';
  try { token = (await window.getToken?.()) || ''; } catch {}
  if (!token) throw new Error('Sem login.');
  const r = await fetch(url, { headers: { accept: 'application/json', authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

const api = {
  chain: { name: net.label, id: net.chain.id, explorer: net.explorer },
  usdc: USDC,
  vault: {
    ...VAULT,
    explorerUrl: net.explorer + '/address/' + VAULT.address,
    morphoUrl: 'https://app.morpho.org/base/vault/' + VAULT.address,
  },

  async init(id, opts = {}) {
    projectId = id;
    const cfg = { projectId: id, disableAnalytics: true, ethereum: { createOnLogin: 'eoa' } };
    // Modo proxy: as chamadas da Coinbase passam pelo domínio do Flex (cookie de 1ª parte).
    if (opts.proxy) cfg.basePath = location.origin + PROXY_PATH;
    await initialize(cfg);
    return isSignedIn();
  },
  isSignedIn,

  /** Envia o código de 6 dígitos para o e-mail. */
  async startEmail(email) {
    const r = await signInWithEmail({ email });
    flowId = r.flowId;
  },
  /** Confirma o código; devolve o endereço da carteira (criada no primeiro login). */
  async verifyCode(otp) {
    if (!flowId) throw new Error('Peça o código primeiro.');
    await verifyEmailOTP({ flowId, otp: String(otp).trim() });
    flowId = null;
    for (let i = 0; i < 8; i++) {
      const a = await address();
      if (a) return a;
      await sleep(500);
    }
    throw new Error('Carteira ainda sendo criada. Recarregue em alguns segundos.');
  },
  address,

  /** Saldos só da carteira (aba Carteira). */
  async balances(addr) {
    const [eth, usdc] = await Promise.all([
      client.getBalance({ address: addr }),
      client.readContract({ address: USDC, abi: ERC20, functionName: 'balanceOf', args: [addr] }),
    ]);
    return { eth: formatEther(eth), ethWei: eth, usdc: formatUnits(usdc, 6), usdcUnits: usdc };
  },

  /** Carteira + posição no cofre, tudo lido da blockchain. */
  async portfolio(addr) {
    const V = VAULT.address;
    const [r, eth] = await Promise.all([
      client.multicall({
        allowFailure: true,
        contracts: [
          { address: USDC, abi: ERC20, functionName: 'balanceOf', args: [addr] },
          { address: USDC, abi: ERC20, functionName: 'allowance', args: [addr, V] },
          { address: V, abi: VAULT_ABI, functionName: 'balanceOf', args: [addr] },
          { address: V, abi: VAULT_ABI, functionName: 'maxWithdraw', args: [addr] },
          { address: V, abi: VAULT_ABI, functionName: 'maxRedeem', args: [addr] },
          { address: V, abi: VAULT_ABI, functionName: 'maxDeposit', args: [addr] },
        ],
      }),
      client.getBalance({ address: addr }),
    ]);
    const ok = (i) => (r[i].status === 'success' ? r[i].result : null);
    if (ok(0) === null || ok(1) === null || ok(2) === null) throw new Error('Não foi possível ler seus saldos agora.');
    const shares = ok(2);
    const assets = shares > 0n
      ? await client.readContract({ address: V, abi: VAULT_ABI, functionName: 'convertToAssets', args: [shares] })
      : 0n;
    const maxW = ok(3);
    const withdrawable = maxW !== null && maxW > 0n && maxW < assets ? maxW : assets;
    return {
      usdc: formatUnits(ok(0), 6), usdcUnits: ok(0),
      allowanceUnits: ok(1),
      eth: formatEther(eth), ethWei: eth,
      sharesUnits: shares,
      vaultAssets: formatUnits(assets, 6), assetsUnits: assets,
      withdrawable: formatUnits(withdrawable, 6),
      maxWithdrawUnits: maxW, maxRedeemUnits: ok(4), maxDepositUnits: ok(5),
    };
  },

  validateDeposit, validateWithdraw,

  /** Valida destino e valor antes de enviar. Devolve mensagem de erro ou null. */
  validateSend(to, amount, usdcUnits) {
    if (!isAddress(to)) return 'Endereço de destino inválido.';
    const lo = String(to).toLowerCase();
    if (/^0x0{40}$/.test(lo) || /^0x0{39}1$/.test(lo) || /^0x0{36}dead$/.test(lo) || lo === String(USDC).toLowerCase() || lo === String(VAULT.address).toLowerCase())
      return 'Esse endereço não pode receber USDC com segurança. Confira o destino.';
    const v = parseAmount(amount);
    if (v === null) return 'Valor inválido. Use no máximo 6 casas decimais.';
    if (v <= 0n) return 'Digite um valor maior que zero.';
    if (usdcUnits !== undefined && v > usdcUnits) return 'Saldo de USDC insuficiente.';
    return null;
  },

  /** Envia USDC (ERC-20) da carteira da pessoa. Ela paga a taxa em ETH. */
  async sendUsdc(to, amount) {
    await ensureSession();
    const from = await address();
    if (!from) throw new Error('Carteira não encontrada. Entre de novo.');
    const value = parseAmount(amount);
    if (value === null || value <= 0n) throw new Error('Valor inválido.');
    const data = encodeFunctionData({ abi: ERC20, functionName: 'transfer', args: [to, value] });
    return sendTx(from, USDC, data, 'A rede recusou o envio. Confira o saldo e o endereço.');
  },

  /** Depositar no cofre. onStep({step,n,total}) informa o andamento. Devolve o hash do depósito. */
  async deposit(amount, onStep) {
    await ensureSession();
    const from = await address();
    if (!from) throw new Error('Carteira não encontrada. Entre de novo.');
    const p = await api.portfolio(from);
    // Proteção de cotas (equivale a um minShares): se as cotas que o depósito renderia valem menos de 99,5% do valor, não envia.
    const precheck = async (v) => {
      let back;
      try {
        const sh = await client.readContract({ address: VAULT.address, abi: VAULT_ABI, functionName: 'convertToShares', args: [v] });
        back = await client.readContract({ address: VAULT.address, abi: VAULT_ABI, functionName: 'convertToAssets', args: [sh] });
      } catch { return; } // sem leitura, segue (melhor esforço)
      if (back * 1000n < v * 995n) throw new Error('O cofre está com preço de cotas fora do normal agora. Por segurança, o depósito foi cancelado e nada foi movido. Tente mais tarde.');
    };
    return runDeposit({ sendTx: (to, d, m) => sendTx(from, to, d, m), confirmTx, usdc: USDC, vault: VAULT.address, from, amount, p, onStep, precheck });
  },

  /** Resgatar do cofre para a carteira. all=true devolve tudo (redeem das cotas). */
  async withdraw(amount, all, onStep) {
    await ensureSession();
    const from = await address();
    if (!from) throw new Error('Carteira não encontrada. Entre de novo.');
    const p = await api.portfolio(from);
    return runWithdraw({ sendTx: (to, d, m) => sendTx(from, to, d, m), confirmTx, vault: VAULT.address, from, amount, all, p, onStep });
  },

  /** Taxa atual do cofre (fração ao ano, média de 7 dias) pela API REST da Morpho. Falha → null. */
  async apy() {
    const sel = net.chain.id + ':' + VAULT.address;
    // 1) API REST da Morpho (cofres V1); 2) GraphQL (cofres V2). Qualquer falha → tenta o próximo.
    for (const path of ['v0', 'v1']) {
      try {
        const x = parseApy(await getJSON(`https://api.morpho.org/${path}/vaults-v1/${sel}/apy-averages?lookback=seven_days`));
        if (x !== null) return x;
      } catch {}
    }
    for (const field of ['avgNetApy', 'netApy']) {
      try {
        const q = `{ vaultV2ByAddress(address: "${VAULT.address}", chainId: ${net.chain.id}) { ${field} } }`;
        const r = await fetch('https://api.morpho.org/graphql', {
          method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ query: q }), signal: AbortSignal.timeout(7000),
        });
        if (!r.ok) continue;
        const x = parseApy({ apy: (await r.json())?.data?.vaultV2ByAddress?.[field] });
        if (x !== null) return x;
      } catch {}
    }
    return null;
  },
  /** Cotação do dólar em reais (aproximada). Falha → null. */
  async usdBrl() {
    try { return parseRate(await getJSON('https://economia.awesomeapi.com.br/json/last/USD-BRL')); } catch { return null; }
  },
  /** Preço do ETH em dólar (só informativo). Tenta AwesomeAPI e depois Blockscout; null se falhar. */
  async ethUsd() {
    try { const x = parseEthUsd(await getJSON('https://economia.awesomeapi.com.br/json/last/ETH-USD')); if (x) return x; } catch {}
    try { return parseEthUsd(await getJSON('https://base.blockscout.com/api/v2/stats')); } catch { return null; }
  },
  /** Últimas transferências de USDC da carteira (Blockscout). Lança erro se a consulta falhar. */
  async activity(addr) {
    const ctx = { me: addr, vault: VAULT.address, usdc: USDC };
    const url = `https://base.blockscout.com/api/v2/addresses/${addr}/token-transfers?type=ERC-20`;
    // 1) Pelo servidor do Flex (não depende de o navegador alcançar a Blockscout).
    try { return parseActivity(await getAuthJSON(`/api/activity?address=${addr}`, 10000), ctx); } catch {}
    // 2) Direto da Blockscout.
    try { return parseActivity(await getJSON(url, 9000), ctx); } catch {}
    // 3) Último recurso: lê direto da rede Base (só as últimas horas).
    return parseActivity({ items: await activityFromRpc(addr) }, ctx);
  },

  /** Total já depositado e já resgatado do cofre (USDC, 6 casas), pelo servidor do Flex. Lança erro se falhar. */
  async earnings(addr, fresh) {
    const j = await getAuthJSON(`/api/earnings?address=${addr}${fresh ? '&fresh=1' : ''}`, 12000);
    if (!/^\d+$/.test(String(j?.deposited ?? '')) || !/^\d+$/.test(String(j?.withdrawn ?? ''))) throw new Error('Resposta inválida.');
    const out = { deposited: BigInt(j.deposited), withdrawn: BigInt(j.withdrawn), month: null };
    const ok = (x) => /^\d+$/.test(String(x ?? ''));
    if (ok(j.monthDeposited) && ok(j.monthWithdrawn) && ok(j.monthStartAssets))
      out.month = { deposited: BigInt(j.monthDeposited), withdrawn: BigInt(j.monthWithdrawn), startAssets: BigInt(j.monthStartAssets) };
    return out;
  },

  /** Mostra o botão seguro da Coinbase que copia a chave privada para a área de transferência. */
  async exportKey(target, onStatus) {
    await ensureSession();
    const addr = await address();
    if (!addr) throw new Error('Carteira não encontrada.');
    const r = await createEvmKeyExportIframe({
      address: addr, target, projectId, label: 'Copiar chave privada', copiedLabel: 'Chave copiada',
      fullWidth: true, onStatusUpdate: onStatus,
      theme: {
        pageBg: '#14132C',
        buttonBg: '#2EE6C5', buttonBgHover: '#5AF0D6', buttonBgPressed: '#22C4A8', buttonBgFocus: '#2EE6C5',
        buttonBorder: '#2EE6C5', buttonBorderHover: '#5AF0D6', buttonBorderPressed: '#22C4A8',
        buttonBorderFocus: '#4A86FF', buttonBorderFocusInset: '#14132C',
        buttonText: '#0B0A1E', buttonTextHover: '#0B0A1E', buttonTextPressed: '#0B0A1E', buttonTextFocus: '#0B0A1E',
        buttonBorderRadius: 18, buttonFontSize: 16, buttonFontWeight: 700, buttonSize: 'lg',
      },
    });
    if (r.iframe) { r.iframe.style.width = '100%'; r.iframe.style.colorScheme = 'dark'; }
    return r;
  },

  ensureSession,
  signOut,
};

window.flexWallet = api;
export default api;

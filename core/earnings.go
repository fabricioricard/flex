package core

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

// Quanto a pessoa já depositou e já resgatou do cofre, somando as transferências de USDC dela
// para o cofre (depósitos) e do cofre para ela (resgates), desde sempre.
// O app calcula o rendimento: saldo atual + resgatado − depositado.
// Usa alchemy_getAssetTransfers, que funciona no plano gratuito (eth_getLogs não: limita a 10 blocos).
// Dado público da blockchain. A chave da Alchemy fica no servidor e nunca vai para o navegador.

const (
	baseVault     = "0xbeef0e0834849aCC03f0089F01f4F1Eeb06873C9"
	earnPageLimit = 10 // até 10 páginas de 1000 transferências
)

type pagedTransfer struct {
	RawContract struct {
		Value string `json:"value"`
	} `json:"rawContract"`
	Metadata struct {
		BlockTimestamp string `json:"blockTimestamp"`
	} `json:"metadata"`
}

// sums: total de sempre e total do mês corrente (a partir de monthStart).
type sums struct {
	total, month *big.Int
	before       bool // há transferência anterior ao início do mês
	monthOK      bool // todas as transferências tinham data legível
}

type pagedResp struct {
	Result struct {
		Transfers []pagedTransfer `json:"transfers"`
		PageKey   string          `json:"pageKey"`
	} `json:"result"`
	Error any `json:"error"`
}

// sumTransfers soma o valor (unidades do USDC, 6 casas) de todas as páginas do filtro.
func sumTransfers(ctx context.Context, key, from, to string, monthStart time.Time) (sums, error) {
	r := sums{total: new(big.Int), month: new(big.Int), monthOK: true}
	pageKey := ""
	for page := 0; page < earnPageLimit; page++ {
		filter := map[string]any{
			"fromBlock": "0x0", "toBlock": "latest",
			"fromAddress": from, "toAddress": to,
			"contractAddresses": []string{baseUSDC},
			"category":          []string{"erc20"},
			"excludeZeroValue":  true,
			"withMetadata":      true,
			"maxCount":          "0x3e8",
			"order":             "asc",
		}
		if pageKey != "" {
			filter["pageKey"] = pageKey
		}
		payload, _ := json.Marshal(map[string]any{
			"jsonrpc": "2.0", "id": 1, "method": "alchemy_getAssetTransfers", "params": []any{filter},
		})
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, alchemyBase+key, bytes.NewReader(payload))
		if err != nil {
			return sums{}, err
		}
		req.Header.Set("Content-Type", "application/json")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			return sums{}, errors.New("sem resposta (timeout ou rede)") // o erro original pode conter a URL com a chave
		}
		raw, _ := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
		resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return sums{}, fmt.Errorf("HTTP %d %s", resp.StatusCode, shorten(raw, key))
		}
		var out pagedResp
		if err := json.Unmarshal(raw, &out); err != nil {
			return sums{}, errors.New("resposta inválida")
		}
		if out.Error != nil {
			b, _ := json.Marshal(out.Error)
			return sums{}, fmt.Errorf("erro da Alchemy %s", shorten(b, key))
		}
		for _, t := range out.Result.Transfers {
			h := strings.TrimPrefix(strings.ToLower(t.RawContract.Value), "0x")
			if h == "" {
				continue
			}
			v, ok := new(big.Int).SetString(h, 16)
			if !ok {
				return sums{}, errors.New("valor inválido")
			}
			r.total.Add(r.total, v)
			ts, perr := time.Parse(time.RFC3339, t.Metadata.BlockTimestamp)
			switch {
			case perr != nil:
				r.monthOK = false
			case ts.Before(monthStart):
				r.before = true
			default:
				r.month.Add(r.month, v)
			}
		}
		pageKey = out.Result.PageKey
		if pageKey == "" {
			return r, nil
		}
	}
	return sums{}, errors.New("histórico longo demais")
}

var nowFn = time.Now

// Início do mês no horário de Brasília (UTC-3, sem horário de verão).
func monthStartBR(t time.Time) time.Time {
	loc := time.FixedZone("BRT", -3*3600)
	n := t.In(loc)
	return time.Date(n.Year(), n.Month(), 1, 0, 0, 0, 0, loc)
}

func rpcCall(ctx context.Context, key, method string, params []any) (json.RawMessage, error) {
	payload, _ := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, alchemyBase+key, bytes.NewReader(payload))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, errors.New("sem resposta (timeout ou rede)")
	}
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d %s", resp.StatusCode, shorten(raw, key))
	}
	var out struct {
		Result json.RawMessage `json:"result"`
		Error  any             `json:"error"`
	}
	if json.Unmarshal(raw, &out) != nil {
		return nil, errors.New("resposta inválida")
	}
	if out.Error != nil {
		b, _ := json.Marshal(out.Error)
		return nil, fmt.Errorf("erro da Alchemy %s", shorten(b, key))
	}
	return out.Result, nil
}

func hexBig(raw json.RawMessage) (*big.Int, error) {
	var h string
	if json.Unmarshal(raw, &h) != nil {
		return nil, errors.New("valor inválido")
	}
	h = strings.TrimPrefix(strings.ToLower(h), "0x")
	if h == "" {
		return new(big.Int), nil
	}
	v, ok := new(big.Int).SetString(h, 16)
	if !ok {
		return nil, errors.New("valor inválido")
	}
	return v, nil
}

func blockTime(ctx context.Context, key string, num *big.Int) (int64, error) {
	tag := "latest"
	if num != nil {
		tag = "0x" + num.Text(16)
	}
	raw, err := rpcCall(ctx, key, "eth_getBlockByNumber", []any{tag, false})
	if err != nil {
		return 0, err
	}
	var b struct {
		Number    string `json:"number"`
		Timestamp string `json:"timestamp"`
	}
	if json.Unmarshal(raw, &b) != nil || b.Timestamp == "" {
		return 0, errors.New("bloco inválido")
	}
	ts, ok := new(big.Int).SetString(strings.TrimPrefix(b.Timestamp, "0x"), 16)
	if !ok {
		return 0, errors.New("bloco inválido")
	}
	return ts.Int64(), nil
}

// blockAt acha um bloco da Base perto de "when". O ritmo dos blocos varia (e já mudou na Base),
// então em vez de supor 2 s por bloco usa o método da secante com os próprios horários dos blocos.
func blockAt(ctx context.Context, key string, when time.Time) (*big.Int, error) {
	raw, err := rpcCall(ctx, key, "eth_blockNumber", nil)
	if err != nil {
		return nil, err
	}
	latest, err := hexBig(raw)
	if err != nil {
		return nil, err
	}
	if !latest.IsInt64() || latest.Int64() < 1000 {
		return nil, errors.New("bloco inválido")
	}
	n0 := float64(latest.Int64())
	t0, err := blockTime(ctx, key, nil)
	if err != nil {
		return nil, err
	}
	target := float64(when.Unix())
	if float64(t0) <= target {
		return latest, nil
	}
	n1 := n0 - 200000
	if n1 < 1 {
		n1 = 1
	}
	t1i, err := blockTime(ctx, key, big.NewInt(int64(n1)))
	if err != nil {
		return nil, err
	}
	t1 := float64(t1i)
	for i := 0; i < 10; i++ {
		if t1 == float64(t0) { // sem diferença de horário entre os dois pontos
			return nil, errors.New("não foi possível localizar o bloco")
		}
		n2 := n1 + (target-t1)*(n1-n0)/(t1-float64(t0))
		if n2 < 1 {
			n2 = 1
		}
		if n2 > n0 {
			n2 = n0
		}
		n2 = float64(int64(n2))
		t2i, err := blockTime(ctx, key, big.NewInt(int64(n2)))
		if err != nil {
			return nil, err
		}
		t2 := float64(t2i)
		if t2-target <= 60 && target-t2 <= 60 {
			return big.NewInt(int64(n2)), nil
		}
		if n2 == n1 {
			break
		}
		n0, t0, n1, t1 = n1, int64(t1), n2, t2
	}
	return nil, errors.New("não foi possível localizar o bloco do início do mês")
}

func callAt(ctx context.Context, key, to, data string, block *big.Int) (*big.Int, error) {
	raw, err := rpcCall(ctx, key, "eth_call", []any{map[string]string{"to": to, "data": data}, "0x" + block.Text(16)})
	if err != nil {
		return nil, err
	}
	return hexBig(raw)
}

// startAssets: quanto a pessoa tinha no cofre (em USDC) no início do mês.
func startAssets(ctx context.Context, key, addr string, monthStart time.Time) (*big.Int, error) {
	b, err := blockAt(ctx, key, monthStart)
	if err != nil {
		return nil, err
	}
	pad := strings.Repeat("0", 24) + strings.ToLower(strings.TrimPrefix(addr, "0x"))
	shares, err := callAt(ctx, key, baseVault, "0x70a08231"+pad, b) // balanceOf(addr)
	if err != nil {
		return nil, err
	}
	if shares.Sign() == 0 {
		return new(big.Int), nil
	}
	arg := fmt.Sprintf("%064x", shares)
	return callAt(ctx, key, baseVault, "0x07a2d13a"+arg, b) // convertToAssets(shares)
}

// GET /api/earnings?address=0x... → {"deposited","withdrawn"} de sempre (USDC, 6 casas) e, se possível,
// "monthDeposited","monthWithdrawn","monthStartAssets" do mês corrente (horário de Brasília).
func (a *App) HandleEarnings(w http.ResponseWriter, r *http.Request) {
	if !a.guardAPI(w, r) {
		return
	}
	addr := r.URL.Query().Get("address")
	if !evmAddr.MatchString(addr) {
		errJSON(w, 400, "endereço inválido")
		return
	}
	ck := "earnings:" + strings.ToLower(addr)
	if r.URL.Query().Get("fresh") != "1" { // fresh=1: o app sabe que o saldo mudou e quer dados novos
		if b, ok := cacheGet(ck); ok {
			writeRaw(w, 200, b)
			return
		}
	}
	key := strings.TrimSpace(os.Getenv("ALCHEMY_API_KEY"))
	if key == "" {
		errJSON(w, 503, "rendimento ainda não configurado neste deploy (ALCHEMY_API_KEY)")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 9*time.Second)
	defer cancel()
	ms := monthStartBR(nowFn())

	var (
		wg            sync.WaitGroup
		dep, wd       sums
		errDep, errWd error
	)
	wg.Add(2)
	go func() { defer wg.Done(); dep, errDep = sumTransfers(ctx, key, addr, baseVault, ms) }()
	go func() { defer wg.Done(); wd, errWd = sumTransfers(ctx, key, baseVault, addr, ms) }()
	wg.Wait()
	if errDep != nil || errWd != nil {
		e := errDep
		if e == nil {
			e = errWd
		}
		writeJSON(w, 502, map[string]string{"error": "não foi possível ler o histórico agora", "detail": e.Error()})
		return
	}
	out := map[string]string{"deposited": dep.total.String(), "withdrawn": wd.total.String()}
	if dep.monthOK && wd.monthOK {
		start := new(big.Int)
		ok := true
		if dep.before || wd.before { // já tinha dinheiro antes do mês: lê o saldo do início do mês
			v, err := startAssets(ctx, key, addr, ms)
			if err != nil {
				ok = false // sem o saldo inicial não dá para calcular o mês; o resto segue valendo
			} else {
				start = v
			}
		}
		if ok {
			out["monthDeposited"] = dep.month.String()
			out["monthWithdrawn"] = wd.month.String()
			out["monthStartAssets"] = start.String()
		}
	}
	body, _ := json.Marshal(out)
	cachePut(ck, body, earningsTTL)
	writeRaw(w, 200, body)
}

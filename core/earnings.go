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
}

type pagedResp struct {
	Result struct {
		Transfers []pagedTransfer `json:"transfers"`
		PageKey   string          `json:"pageKey"`
	} `json:"result"`
	Error any `json:"error"`
}

// sumTransfers soma o valor (unidades do USDC, 6 casas) de todas as páginas do filtro.
func sumTransfers(ctx context.Context, key, from, to string) (*big.Int, error) {
	total := new(big.Int)
	pageKey := ""
	for page := 0; page < earnPageLimit; page++ {
		filter := map[string]any{
			"fromBlock": "0x0", "toBlock": "latest",
			"fromAddress": from, "toAddress": to,
			"contractAddresses": []string{baseUSDC},
			"category":          []string{"erc20"},
			"excludeZeroValue":  true,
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
			return nil, err
		}
		req.Header.Set("Content-Type", "application/json")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			return nil, errors.New("sem resposta (timeout ou rede)") // o erro original pode conter a URL com a chave
		}
		raw, _ := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
		resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("HTTP %d %s", resp.StatusCode, shorten(raw, key))
		}
		var out pagedResp
		if err := json.Unmarshal(raw, &out); err != nil {
			return nil, errors.New("resposta inválida")
		}
		if out.Error != nil {
			b, _ := json.Marshal(out.Error)
			return nil, fmt.Errorf("erro da Alchemy %s", shorten(b, key))
		}
		for _, t := range out.Result.Transfers {
			h := strings.TrimPrefix(strings.ToLower(t.RawContract.Value), "0x")
			if h == "" {
				continue
			}
			v, ok := new(big.Int).SetString(h, 16)
			if !ok {
				return nil, errors.New("valor inválido")
			}
			total.Add(total, v)
		}
		pageKey = out.Result.PageKey
		if pageKey == "" {
			return total, nil
		}
	}
	return nil, errors.New("histórico longo demais")
}

// GET /api/earnings?address=0x... → {"deposited":"<unidades>","withdrawn":"<unidades>"} (USDC, 6 casas)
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
	if b, ok := cacheGet(ck); ok {
		writeRaw(w, 200, b)
		return
	}
	key := strings.TrimSpace(os.Getenv("ALCHEMY_API_KEY"))
	if key == "" {
		errJSON(w, 503, "rendimento ainda não configurado neste deploy (ALCHEMY_API_KEY)")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 9*time.Second)
	defer cancel()

	var (
		wg            sync.WaitGroup
		dep, wd       *big.Int
		errDep, errWd error
	)
	wg.Add(2)
	go func() { defer wg.Done(); dep, errDep = sumTransfers(ctx, key, addr, baseVault) }()
	go func() { defer wg.Done(); wd, errWd = sumTransfers(ctx, key, baseVault, addr) }()
	wg.Wait()
	if errDep != nil || errWd != nil {
		e := errDep
		if e == nil {
			e = errWd
		}
		writeJSON(w, 502, map[string]string{"error": "não foi possível ler o histórico agora", "detail": e.Error()})
		return
	}
	body, _ := json.Marshal(map[string]string{"deposited": dep.String(), "withdrawn": wd.String()})
	cachePut(ck, body, earningsTTL)
	writeRaw(w, 200, body)
}

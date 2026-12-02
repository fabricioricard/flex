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
	"regexp"
	"sort"
	"strings"
	"time"
)

// Histórico de transferências de USDC de um endereço (dado público da blockchain).
// O navegador às vezes não consegue falar direto com a Blockscout (rede, bloqueios, queda);
// por aqui a consulta sai do servidor. Ordem: Blockscout; se falhar e houver ALCHEMY_API_KEY, Alchemy.
// Não exige login: o endereço só filtra dado público. A chave da Alchemy nunca vai para o navegador.

var evmAddr = regexp.MustCompile(`^0x[0-9a-fA-F]{40}$`)

const baseUSDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"

// Variáveis só para os testes apontarem para servidores falsos.
var (
	activityBase = "https://base.blockscout.com"
	alchemyBase  = "https://base-mainnet.g.alchemy.com/v2/"
)

// GET /api/activity?address=0x...
func (a *App) HandleActivity(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		errJSON(w, 405, "método não permitido")
		return
	}
	addr := r.URL.Query().Get("address")
	if !evmAddr.MatchString(addr) {
		errJSON(w, 400, "endereço inválido")
		return
	}
	detail := ""
	body, err := blockscoutActivity(r.Context(), addr)
	if err != nil {
		detail = "blockscout: " + err.Error()
		if key := strings.TrimSpace(os.Getenv("ALCHEMY_API_KEY")); key != "" {
			body, err = alchemyActivity(r.Context(), key, addr)
			if err != nil {
				detail += "; alchemy: " + err.Error()
			}
		} else {
			detail += "; alchemy: chave ALCHEMY_API_KEY não configurada neste deploy"
		}
	}
	if err != nil {
		writeJSON(w, 502, map[string]string{"error": "explorador indisponível", "detail": detail})
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(200)
	_, _ = w.Write(body)
}

func blockscoutActivity(parent context.Context, addr string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(parent, 4*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet,
		activityBase+"/api/v2/addresses/"+addr+"/token-transfers?type=ERC-20", nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, errors.New("sem resposta (timeout ou rede)")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	return io.ReadAll(io.LimitReader(resp.Body, 4<<20))
}

type alchemyTransfer struct {
	UniqueID    string `json:"uniqueId"`
	Hash        string `json:"hash"`
	From        string `json:"from"`
	To          string `json:"to"`
	RawContract struct {
		Value string `json:"value"`
	} `json:"rawContract"`
	Metadata struct {
		BlockTimestamp string `json:"blockTimestamp"`
	} `json:"metadata"`
}

type alchemyResp struct {
	Result struct {
		Transfers []alchemyTransfer `json:"transfers"`
	} `json:"result"`
	Error any `json:"error"`
}

func alchemyCall(ctx context.Context, key string, filter map[string]any) ([]alchemyTransfer, error) {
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
		return nil, errors.New("sem resposta (timeout ou rede)") // não repassa o erro: ele pode conter a URL com a chave
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d %s", resp.StatusCode, shorten(raw, key))
	}
	var out alchemyResp
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, errors.New("resposta inválida")
	}
	if out.Error != nil {
		b, _ := json.Marshal(out.Error)
		return nil, fmt.Errorf("erro da Alchemy %s", shorten(b, key))
	}
	return out.Result.Transfers, nil
}

// alchemyActivity devolve o mesmo formato da Blockscout ({"items":[...]}), que o app já entende.
func alchemyActivity(parent context.Context, key, addr string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(parent, 5*time.Second)
	defer cancel()
	base := func(side string) map[string]any {
		return map[string]any{
			"fromBlock": "0x0", "toBlock": "latest", side: addr,
			"category": []string{"erc20"}, "contractAddresses": []string{baseUSDC},
			"withMetadata": true, "excludeZeroValue": true, "maxCount": "0x19", "order": "desc",
		}
	}
	sent, err1 := alchemyCall(ctx, key, base("fromAddress"))
	got, err2 := alchemyCall(ctx, key, base("toAddress"))
	if err1 != nil && err2 != nil {
		return nil, err1
	}
	seen := map[string]bool{}
	type row struct {
		ts   time.Time
		item map[string]any
	}
	var rows []row
	for _, t := range append(sent, got...) {
		id := t.UniqueID
		if id == "" {
			id = t.Hash + t.From + t.To + t.RawContract.Value
		}
		if seen[id] {
			continue
		}
		seen[id] = true
		raw := strings.TrimPrefix(strings.ToLower(t.RawContract.Value), "0x")
		v, ok := new(big.Int).SetString(raw, 16)
		if !ok || !evmHash.MatchString(t.Hash) {
			continue
		}
		ts, _ := time.Parse(time.RFC3339, t.Metadata.BlockTimestamp)
		rows = append(rows, row{ts, map[string]any{
			"token":            map[string]any{"address_hash": baseUSDC, "decimals": "6"},
			"from":             map[string]any{"hash": t.From},
			"to":               map[string]any{"hash": t.To},
			"transaction_hash": t.Hash,
			"total":            map[string]any{"value": v.String(), "decimals": "6"},
			"timestamp":        ts.UTC().Format(time.RFC3339),
		}})
	}
	sort.Slice(rows, func(i, j int) bool { return rows[i].ts.After(rows[j].ts) })
	items := make([]map[string]any, 0, len(rows))
	for _, r := range rows {
		items = append(items, r.item)
	}
	return json.Marshal(map[string]any{"items": items})
}

var evmHash = regexp.MustCompile(`^0x[0-9a-fA-F]{64}$`)

// shorten corta a mensagem de erro e garante que a chave não apareça nela.
func shorten(b []byte, key string) string {
	t := strings.ReplaceAll(string(b), key, "***")
	t = strings.Join(strings.Fields(t), " ")
	if len(t) > 140 {
		t = t[:140]
	}
	return t
}

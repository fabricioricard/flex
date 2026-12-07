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

// Quanto a pessoa já depositou e já resgatou do cofre, somando os eventos Deposit e Withdraw
// (ERC-4626) dela desde sempre. O app calcula o rendimento: saldo atual + resgatado − depositado.
// Dado público da blockchain. A chave da Alchemy fica no servidor e nunca vai para o navegador.

const (
	baseVault     = "0xbeef0e0834849aCC03f0089F01f4F1Eeb06873C9"
	topicDeposit  = "0xdcbc1c05240f31ff3ad067ef1ee35ce4997762752e3a095284754544f4c709d7" // Deposit(address,address,uint256,uint256)
	topicWithdraw = "0xfbde797d201c681b91056529119e0b02407c7bb96a4a2c75c01fc9667232c8db" // Withdraw(address,address,address,uint256,uint256)
)

type rpcLog struct {
	Data    string `json:"data"`
	Removed bool   `json:"removed"`
}

type rpcLogsResp struct {
	Result []rpcLog `json:"result"`
	Error  any      `json:"error"`
}

// alchemyLogs chama eth_getLogs no cofre, filtrando pelo dono nos tópicos indicados.
func alchemyLogs(ctx context.Context, key string, topics []any) ([]rpcLog, error) {
	payload, _ := json.Marshal(map[string]any{
		"jsonrpc": "2.0", "id": 1, "method": "eth_getLogs",
		"params": []any{map[string]any{"fromBlock": "0x0", "toBlock": "latest", "address": baseVault, "topics": topics}},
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
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d %s", resp.StatusCode, shorten(raw, key))
	}
	var out rpcLogsResp
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, errors.New("resposta inválida")
	}
	if out.Error != nil {
		b, _ := json.Marshal(out.Error)
		return nil, fmt.Errorf("erro da Alchemy %s", shorten(b, key))
	}
	return out.Result, nil
}

// sumAssets soma o primeiro campo (assets, 32 bytes) do data de cada log.
func sumAssets(logs []rpcLog) (*big.Int, error) {
	total := new(big.Int)
	for _, l := range logs {
		if l.Removed {
			continue
		}
		d := strings.TrimPrefix(strings.ToLower(l.Data), "0x")
		if len(d) < 64 {
			return nil, errors.New("log inválido")
		}
		v, ok := new(big.Int).SetString(d[:64], 16)
		if !ok {
			return nil, errors.New("log inválido")
		}
		total.Add(total, v)
	}
	return total, nil
}

// GET /api/earnings?address=0x... → {"deposited":"<unidades>","withdrawn":"<unidades>"} (USDC, 6 casas)
func (a *App) HandleEarnings(w http.ResponseWriter, r *http.Request) {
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
	key := strings.TrimSpace(os.Getenv("ALCHEMY_API_KEY"))
	if key == "" {
		errJSON(w, 503, "rendimento ainda não configurado neste deploy (ALCHEMY_API_KEY)")
		return
	}
	owner := "0x" + strings.Repeat("0", 24) + strings.ToLower(addr[2:])
	ctx, cancel := context.WithTimeout(r.Context(), 9*time.Second)
	defer cancel()

	var (
		wg            sync.WaitGroup
		dep, wd       []rpcLog
		errDep, errWd error
	)
	wg.Add(2)
	go func() { defer wg.Done(); dep, errDep = alchemyLogs(ctx, key, []any{topicDeposit, nil, owner}) }()
	go func() { defer wg.Done(); wd, errWd = alchemyLogs(ctx, key, []any{topicWithdraw, nil, nil, owner}) }()
	wg.Wait()
	if errDep != nil || errWd != nil {
		e := errDep
		if e == nil {
			e = errWd
		}
		writeJSON(w, 502, map[string]string{"error": "não foi possível ler o histórico agora", "detail": e.Error()})
		return
	}
	sd, err1 := sumAssets(dep)
	sw, err2 := sumAssets(wd)
	if err1 != nil || err2 != nil {
		errJSON(w, 502, "histórico inesperado")
		return
	}
	writeJSON(w, 200, map[string]string{"deposited": sd.String(), "withdrawn": sw.String()})
}

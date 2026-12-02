package core

import (
	"context"
	"io"
	"net/http"
	"regexp"
	"time"
)

// Histórico de transferências de USDC de um endereço (dado público da blockchain).
// O navegador às vezes não consegue falar direto com a Blockscout (rede, bloqueios, CORS);
// por aqui a consulta sai do servidor. Não exige login: o endereço só vale como filtro de dado público.

var evmAddr = regexp.MustCompile(`^0x[0-9a-fA-F]{40}$`)

// activityBase é variável só para os testes apontarem para um servidor falso.
var activityBase = "https://base.blockscout.com"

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
	ctx, cancel := context.WithTimeout(r.Context(), 9*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet,
		activityBase+"/api/v2/addresses/"+addr+"/token-transfers?type=ERC-20", nil)
	if err != nil {
		errJSON(w, 500, "erro interno")
		return
	}
	req.Header.Set("Accept", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		errJSON(w, 502, "explorador indisponível")
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		errJSON(w, 502, "explorador indisponível")
		return
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		errJSON(w, 502, "explorador indisponível")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(200)
	_, _ = w.Write(body)
}

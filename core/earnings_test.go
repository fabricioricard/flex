package core

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

const testAddr = "0x1cccABf5818718d90bf31ad5A60F677971c96614"

func TestHandleEarnings(t *testing.T) {
	calls := map[string]int{}
	alc := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v2/KEY123" {
			t.Errorf("caminho inesperado: %s", r.URL.Path)
		}
		b, _ := io.ReadAll(r.Body)
		var req struct {
			Method string           `json:"method"`
			Params []map[string]any `json:"params"`
		}
		_ = json.Unmarshal(b, &req)
		f := req.Params[0]
		if req.Method != "alchemy_getAssetTransfers" || f["fromBlock"] != "0x0" {
			t.Errorf("chamada inesperada: %s", b)
		}
		if cs, _ := f["contractAddresses"].([]any); len(cs) != 1 || !strings.EqualFold(cs[0].(string), baseUSDC) {
			t.Errorf("contrato do USDC errado: %v", f["contractAddresses"])
		}
		from, to := strings.ToLower(f["fromAddress"].(string)), strings.ToLower(f["toAddress"].(string))
		switch {
		case from == strings.ToLower(testAddr) && to == strings.ToLower(baseVault): // depósitos, em 2 páginas
			calls["dep"]++
			if f["pageKey"] == nil {
				_, _ = w.Write([]byte(`{"result":{"pageKey":"P2","transfers":[{"rawContract":{"value":"0x3d09000"}}]}}`)) // 64 USDC
			} else {
				if f["pageKey"] != "P2" {
					t.Errorf("pageKey errada: %v", f["pageKey"])
				}
				_, _ = w.Write([]byte(`{"result":{"transfers":[{"rawContract":{"value":"0x989680"}}]}}`)) // 10 USDC
			}
		case from == strings.ToLower(baseVault) && to == strings.ToLower(testAddr): // resgates
			calls["wd"]++
			_, _ = w.Write([]byte(`{"result":{"transfers":[{"rawContract":{"value":"0x4c4b40"}}]}}`)) // 5 USDC
		default:
			t.Errorf("filtro inesperado: %s -> %s", from, to)
		}
	}))
	defer alc.Close()
	old := alchemyBase
	alchemyBase = alc.URL + "/v2/"
	defer func() { alchemyBase = old }()
	t.Setenv("ALCHEMY_API_KEY", "KEY123")

	rec := httptest.NewRecorder()
	(&App{}).HandleEarnings(rec, httptest.NewRequest("GET", "/api/earnings?address="+testAddr, nil))
	if rec.Code != 200 {
		t.Fatalf("esperava 200, veio %d %s", rec.Code, rec.Body.String())
	}
	var got map[string]string
	_ = json.Unmarshal(rec.Body.Bytes(), &got)
	if got["deposited"] != "74000000" || got["withdrawn"] != "5000000" {
		t.Fatalf("somas erradas: %v", got)
	}
	if calls["dep"] != 2 || calls["wd"] != 1 {
		t.Fatalf("paginação errada: %v", calls)
	}
}

func TestHandleEarningsErrors(t *testing.T) {
	a := &App{}
	for _, bad := range []string{"", "0x123", "../../x"} {
		rec := httptest.NewRecorder()
		a.HandleEarnings(rec, httptest.NewRequest("GET", "/api/earnings?address="+bad, nil))
		if rec.Code != 400 {
			t.Errorf("endereço %q deveria dar 400, deu %d", bad, rec.Code)
		}
	}
	rec := httptest.NewRecorder()
	a.HandleEarnings(rec, httptest.NewRequest("POST", "/api/earnings", nil))
	if rec.Code != 405 {
		t.Errorf("POST deveria dar 405, deu %d", rec.Code)
	}
	t.Setenv("ALCHEMY_API_KEY", "")
	rec = httptest.NewRecorder()
	a.HandleEarnings(rec, httptest.NewRequest("GET", "/api/earnings?address="+testAddr, nil))
	if rec.Code != 503 {
		t.Errorf("sem chave deveria dar 503, deu %d", rec.Code)
	}

	// erro da Alchemy nunca vaza a chave
	alc := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(401)
		_, _ = w.Write([]byte(`{"error":"invalid key SECRETKEY"}`))
	}))
	defer alc.Close()
	old := alchemyBase
	alchemyBase = alc.URL + "/v2/"
	defer func() { alchemyBase = old }()
	t.Setenv("ALCHEMY_API_KEY", "SECRETKEY")
	rec = httptest.NewRecorder()
	a.HandleEarnings(rec, httptest.NewRequest("GET", "/api/earnings?address="+testAddr, nil))
	if rec.Code != 502 || strings.Contains(rec.Body.String(), "SECRETKEY") {
		t.Fatalf("esperava 502 sem vazar a chave: %d %s", rec.Code, rec.Body.String())
	}
}

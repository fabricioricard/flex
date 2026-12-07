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

func word(n int64) string { return strings.Repeat("0", 64-len(hexOf(n))) + hexOf(n) }
func hexOf(n int64) string {
	const d = "0123456789abcdef"
	if n == 0 {
		return "0"
	}
	s := ""
	for n > 0 {
		s = string(d[n%16]) + s
		n /= 16
	}
	return s
}

func TestHandleEarnings(t *testing.T) {
	owner := "0x" + strings.Repeat("0", 24) + strings.ToLower(testAddr[2:])
	alc := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v2/KEY123" {
			t.Errorf("caminho inesperado: %s", r.URL.Path)
		}
		b, _ := io.ReadAll(r.Body)
		var req struct {
			Method string `json:"method"`
			Params []struct {
				Address string `json:"address"`
				Topics  []any  `json:"topics"`
			} `json:"params"`
		}
		_ = json.Unmarshal(b, &req)
		p := req.Params[0]
		if req.Method != "eth_getLogs" || !strings.EqualFold(p.Address, baseVault) {
			t.Errorf("chamada inesperada: %s", b)
		}
		switch p.Topics[0] {
		case topicDeposit:
			if len(p.Topics) != 3 || p.Topics[2] != owner {
				t.Errorf("tópicos do depósito errados: %v", p.Topics)
			}
			// 64 + 10 USDC depositados, mais um log removido que deve ser ignorado
			_, _ = w.Write([]byte(`{"result":[{"data":"0x` + word(64000000) + word(1) + `"},{"data":"0x` + word(10000000) + word(1) + `"},{"removed":true,"data":"0x` + word(999000000) + word(1) + `"}]}`))
		case topicWithdraw:
			if len(p.Topics) != 4 || p.Topics[3] != owner {
				t.Errorf("tópicos do resgate errados: %v", p.Topics)
			}
			_, _ = w.Write([]byte(`{"result":[{"data":"0x` + word(5000000) + word(1) + `"}]}`))
		default:
			t.Errorf("evento inesperado: %v", p.Topics[0])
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

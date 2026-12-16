package core

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

const testAddr = "0x1cccABf5818718d90bf31ad5A60F677971c96614"

func TestHandleEarnings(t *testing.T) {
	now := time.Date(2026, 12, 8, 0, 0, 0, 0, time.UTC)
	oldNow := nowFn
	nowFn = func() time.Time { return now }
	defer func() { nowFn = oldNow }()
	const latest = 10_000_000 // bloco atual; 4 blocos por segundo (ritmo diferente de 2 s de propósito)

	calls := map[string]int{}
	alc := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v2/KEY123" {
			t.Errorf("caminho inesperado: %s", r.URL.Path)
		}
		b, _ := io.ReadAll(r.Body)
		var req struct {
			Method string `json:"method"`
			Params []any  `json:"params"`
		}
		_ = json.Unmarshal(b, &req)
		switch req.Method {
		case "eth_blockNumber":
			_, _ = w.Write([]byte(`{"result":"0x989680"}`))
			return
		case "eth_getBlockByNumber":
			n := int64(latest)
			if tag := req.Params[0].(string); tag != "latest" {
				n, _ = strconv.ParseInt(strings.TrimPrefix(tag, "0x"), 16, 64)
			}
			ts := now.Unix() - (latest-n)/4
			_, _ = w.Write([]byte(fmt.Sprintf(`{"result":{"number":"0x%x","timestamp":"0x%x"}}`, n, ts)))
			return
		case "eth_call":
			calls["call"]++
			blk, _ := strconv.ParseInt(strings.TrimPrefix(req.Params[1].(string), "0x"), 16, 64)
			if got, want := now.Unix()-(latest-blk)/4, monthStartBR(now).Unix(); got < want-60 || got > want+60 {
				t.Errorf("eth_call no bloco errado: horário %d, esperado perto de %d", got, want)
			}
			data := req.Params[0].(map[string]any)["data"].(string)
			if strings.HasPrefix(data, "0x70a08231") { // balanceOf → 64 USDC em cotas
				_, _ = w.Write([]byte(`{"result":"0x3d09000"}`))
			} else if strings.HasPrefix(data, "0x07a2d13a") { // convertToAssets → 65 USDC
				_, _ = w.Write([]byte(`{"result":"0x3dfd240"}`))
			} else {
				t.Errorf("eth_call inesperado: %s", data)
			}
			return
		}
		f := req.Params[0].(map[string]any)
		if req.Method != "alchemy_getAssetTransfers" || f["fromBlock"] != "0x0" || f["withMetadata"] != true {
			t.Errorf("chamada inesperada: %s", b)
		}
		if cs, _ := f["contractAddresses"].([]any); len(cs) != 1 || !strings.EqualFold(cs[0].(string), baseUSDC) {
			t.Errorf("contrato do USDC errado: %v", f["contractAddresses"])
		}
		from, to := strings.ToLower(f["fromAddress"].(string)), strings.ToLower(f["toAddress"].(string))
		switch {
		case from == strings.ToLower(testAddr) && to == strings.ToLower(baseVault): // depósitos, em 2 páginas
			calls["dep"]++
			if f["pageKey"] == nil { // 64 USDC em novembro
				_, _ = w.Write([]byte(`{"result":{"pageKey":"P2","transfers":[{"rawContract":{"value":"0x3d09000"},"metadata":{"blockTimestamp":"2026-11-10T12:00:00.000Z"}}]}}`))
			} else { // 10 USDC em dezembro
				if f["pageKey"] != "P2" {
					t.Errorf("pageKey errada: %v", f["pageKey"])
				}
				_, _ = w.Write([]byte(`{"result":{"transfers":[{"rawContract":{"value":"0x989680"},"metadata":{"blockTimestamp":"2026-12-03T10:00:00.000Z"}}]}}`))
			}
		case from == strings.ToLower(baseVault) && to == strings.ToLower(testAddr): // resgate de 5 USDC em dezembro
			calls["wd"]++
			_, _ = w.Write([]byte(`{"result":{"transfers":[{"rawContract":{"value":"0x4c4b40"},"metadata":{"blockTimestamp":"2026-12-05T10:00:00.000Z"}}]}}`))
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
	a, rq := authedApp(t)
	a.HandleEarnings(rec, rq("GET", "/api/earnings?address="+testAddr))
	if rec.Code != 200 {
		t.Fatalf("esperava 200, veio %d %s", rec.Code, rec.Body.String())
	}
	var got map[string]string
	_ = json.Unmarshal(rec.Body.Bytes(), &got)
	want := map[string]string{
		"deposited": "74000000", "withdrawn": "5000000",
		"monthDeposited": "10000000", "monthWithdrawn": "5000000", "monthStartAssets": "65000000",
	}
	for k, v := range want {
		if got[k] != v {
			t.Errorf("%s: esperava %s, veio %s (%v)", k, v, got[k], got)
		}
	}
	if calls["dep"] != 2 || calls["wd"] != 1 || calls["call"] != 2 {
		t.Fatalf("chamadas erradas: %v", calls)
	}
}

func TestMonthStartBR(t *testing.T) {
	// 01/12 02:00 UTC ainda é 30/11 em Brasília → o mês corrente é novembro
	got := monthStartBR(time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC))
	if want := time.Date(2026, 11, 1, 3, 0, 0, 0, time.UTC); !got.Equal(want) {
		t.Fatalf("esperava %v, veio %v", want, got)
	}
}

func TestHandleEarningsErrors(t *testing.T) {
	a, rq := authedApp(t)
	for _, bad := range []string{"", "0x123", "../../x"} {
		rec := httptest.NewRecorder()
		a.HandleEarnings(rec, rq("GET", "/api/earnings?address="+bad))
		if rec.Code != 400 {
			t.Errorf("endereço %q deveria dar 400, deu %d", bad, rec.Code)
		}
	}
	rec := httptest.NewRecorder()
	a.HandleEarnings(rec, rq("POST", "/api/earnings"))
	if rec.Code != 405 {
		t.Errorf("POST deveria dar 405, deu %d", rec.Code)
	}
	t.Setenv("ALCHEMY_API_KEY", "")
	rec = httptest.NewRecorder()
	a.HandleEarnings(rec, rq("GET", "/api/earnings?address="+testAddr))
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
	a.HandleEarnings(rec, rq("GET", "/api/earnings?address="+testAddr))
	if rec.Code != 502 || strings.Contains(rec.Body.String(), "SECRETKEY") {
		t.Fatalf("esperava 502 sem vazar a chave: %d %s", rec.Code, rec.Body.String())
	}
}

// fresh=1 ignora o cache do servidor (o app pede assim quando o saldo mudou).
func TestEarningsFreshBypassesCache(t *testing.T) {
	a, rq := authedApp(t)
	t.Setenv("ALCHEMY_API_KEY", "")
	cachePut("earnings:"+strings.ToLower(testAddr), []byte(`{"deposited":"0","withdrawn":"0"}`), time.Minute)
	rec := httptest.NewRecorder()
	a.HandleEarnings(rec, rq("GET", "/api/earnings?address="+testAddr))
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"deposited":"0"`) {
		t.Fatalf("sem fresh deveria vir do cache: %d %s", rec.Code, rec.Body.String())
	}
	rec = httptest.NewRecorder()
	a.HandleEarnings(rec, rq("GET", "/api/earnings?address="+testAddr+"&fresh=1"))
	if rec.Code != 503 { // sem cache e sem chave da Alchemy
		t.Fatalf("com fresh=1 deveria ignorar o cache: %d", rec.Code)
	}
}

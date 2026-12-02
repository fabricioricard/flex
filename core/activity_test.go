package core

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHandleActivity(t *testing.T) {
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/api/v2/addresses/0x1111111111111111111111111111111111111111/token-transfers") {
			t.Errorf("caminho inesperado: %s", r.URL.Path)
		}
		_, _ = w.Write([]byte(`{"items":[]}`))
	}))
	defer up.Close()
	old := activityBase
	activityBase = up.URL
	defer func() { activityBase = old }()
	a := &App{}

	rec := httptest.NewRecorder()
	a.HandleActivity(rec, httptest.NewRequest("GET", "/api/activity?address=0x1111111111111111111111111111111111111111", nil))
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), "items") {
		t.Fatalf("esperava 200 com items, veio %d %s", rec.Code, rec.Body.String())
	}
	for _, bad := range []string{"", "0x123", "../../x", "0x111111111111111111111111111111111111111g"} {
		rec = httptest.NewRecorder()
		a.HandleActivity(rec, httptest.NewRequest("GET", "/api/activity?address="+bad, nil))
		if rec.Code != 400 {
			t.Errorf("endereço %q deveria dar 400, deu %d", bad, rec.Code)
		}
	}
	rec = httptest.NewRecorder()
	a.HandleActivity(rec, httptest.NewRequest("POST", "/api/activity", nil))
	if rec.Code != 405 {
		t.Errorf("POST deveria dar 405, deu %d", rec.Code)
	}
}

func TestHandleActivityAlchemyFallback(t *testing.T) {
	blk := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(503) }))
	defer blk.Close()
	h := "0x" + strings.Repeat("a", 64)
	alc := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v2/KEY123" {
			t.Errorf("caminho da Alchemy inesperado: %s", r.URL.Path)
		}
		_, _ = w.Write([]byte(`{"result":{"transfers":[{"uniqueId":"u1","hash":"` + h + `","from":"0x1111111111111111111111111111111111111111","to":"0xbeef0e0834849aCC03f0089F01f4F1Eeb06873C9","rawContract":{"value":"0x0f4240"},"metadata":{"blockTimestamp":"2026-11-29T12:00:00.000Z"}}]}}`))
	}))
	defer alc.Close()
	ob, oa := activityBase, alchemyBase
	activityBase, alchemyBase = blk.URL, alc.URL+"/v2/"
	defer func() { activityBase, alchemyBase = ob, oa }()
	t.Setenv("ALCHEMY_API_KEY", "KEY123")

	rec := httptest.NewRecorder()
	(&App{}).HandleActivity(rec, httptest.NewRequest("GET", "/api/activity?address=0x1111111111111111111111111111111111111111", nil))
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"value":"1000000"`) || strings.Count(rec.Body.String(), "transaction_hash") != 1 {
		t.Fatalf("fallback Alchemy falhou: %d %s", rec.Code, rec.Body.String())
	}

	t.Setenv("ALCHEMY_API_KEY", "")
	rec = httptest.NewRecorder()
	(&App{}).HandleActivity(rec, httptest.NewRequest("GET", "/api/activity?address=0x1111111111111111111111111111111111111111", nil))
	if rec.Code != 502 {
		t.Fatalf("sem chave e com Blockscout fora deveria dar 502, deu %d", rec.Code)
	}
}

func TestActivityDetailNeverLeaksKey(t *testing.T) {
	blk := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(503) }))
	defer blk.Close()
	alc := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(401)
		_, _ = w.Write([]byte(`{"error":"invalid key SECRETKEY"}`))
	}))
	defer alc.Close()
	ob, oa := activityBase, alchemyBase
	activityBase, alchemyBase = blk.URL, alc.URL+"/v2/"
	defer func() { activityBase, alchemyBase = ob, oa }()
	t.Setenv("ALCHEMY_API_KEY", "SECRETKEY")
	rec := httptest.NewRecorder()
	(&App{}).HandleActivity(rec, httptest.NewRequest("GET", "/api/activity?address=0x1111111111111111111111111111111111111111", nil))
	b := rec.Body.String()
	if rec.Code != 502 || strings.Contains(b, "SECRETKEY") || !strings.Contains(b, "HTTP 503") || !strings.Contains(b, "HTTP 401") {
		t.Fatalf("detalhe inesperado: %d %s", rec.Code, b)
	}
	t.Setenv("ALCHEMY_API_KEY", "")
	rec = httptest.NewRecorder()
	(&App{}).HandleActivity(rec, httptest.NewRequest("GET", "/api/activity?address=0x1111111111111111111111111111111111111111", nil))
	if !strings.Contains(rec.Body.String(), "não configurada") {
		t.Fatalf("deveria avisar chave ausente: %s", rec.Body.String())
	}
}

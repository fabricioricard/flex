package core

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

// authedApp devolve um App com login de teste e uma função que cria requisições já autenticadas.
// Cache desligado e contadores zerados, para cada teste começar limpo.
func authedApp(t *testing.T) (*App, func(method, url string) *http.Request) {
	t.Helper()
	idp := newTestIdP(t)
	tok := idp.token(t, good("uid-teste"))
	resetAPIState()
	oa, oe := activityTTL, earningsTTL
	activityTTL, earningsTTL = 0, 0
	t.Cleanup(func() { activityTTL, earningsTTL = oa, oe; resetAPIState() })
	return &App{auth: idp.verifier()}, func(method, url string) *http.Request {
		r := httptest.NewRequest(method, url, nil)
		r.Header.Set("Authorization", "Bearer "+tok)
		return r
	}
}

func TestAPIRequiresLogin(t *testing.T) {
	idp := newTestIdP(t)
	a := &App{auth: idp.verifier()}
	for _, h := range []http.HandlerFunc{a.HandleActivity, a.HandleEarnings} {
		rec := httptest.NewRecorder()
		h(rec, httptest.NewRequest("GET", "/api/x?address="+testAddr, nil))
		if rec.Code != 401 {
			t.Errorf("sem login deveria dar 401, deu %d", rec.Code)
		}
		rec = httptest.NewRecorder()
		r := httptest.NewRequest("GET", "/api/x?address="+testAddr, nil)
		r.Header.Set("Authorization", "Bearer lixo")
		h(rec, r)
		if rec.Code != 401 {
			t.Errorf("token inválido deveria dar 401, deu %d", rec.Code)
		}
	}
}

func TestAPIRateLimit(t *testing.T) {
	a, rq := authedApp(t)
	old := apiRateMax
	apiRateMax = 3
	defer func() { apiRateMax = old }()
	var last int
	for i := 0; i < 4; i++ {
		rec := httptest.NewRecorder()
		a.HandleEarnings(rec, rq("GET", "/api/earnings?address=0x123")) // 400, mas conta no limite
		last = rec.Code
	}
	if last != 429 {
		t.Fatalf("4ª consulta deveria dar 429, deu %d", last)
	}
}

func TestAPICache(t *testing.T) {
	cachePut("k", []byte("v"), time.Minute)
	if b, ok := cacheGet("k"); !ok || string(b) != "v" {
		t.Fatal("cache não guardou")
	}
	cachePut("k2", []byte("v"), 0)
	if _, ok := cacheGet("k2"); ok {
		t.Fatal("ttl 0 não deveria guardar")
	}
	resetAPIState()
}

func TestNotifyCap(t *testing.T) {
	old := notifyMax
	notifyMax = 2
	notifyState.Lock()
	notifyState.hits = nil
	notifyState.Unlock()
	defer func() { notifyMax = old }()
	if !notifyAllow() || !notifyAllow() || notifyAllow() {
		t.Fatal("o teto de avisos deveria barrar o 3º")
	}
}

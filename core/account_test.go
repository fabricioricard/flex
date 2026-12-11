package core

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func delReq(method, tok string) *http.Request {
	r := httptest.NewRequest(method, "/api/account", nil)
	if tok != "" {
		r.Header.Set("Authorization", "Bearer "+tok)
	}
	return r
}

func TestAccountDelete(t *testing.T) {
	resetAPIState()
	idp := newTestIdP(t)
	mem := NewMemSupport()
	a := &App{auth: idp.verifier(), support: mem}
	ctx := context.Background()
	now := time.Now()
	for _, u := range []string{"u1", "u2"} {
		_ = mem.AddMessage(ctx, Thread{UID: u, Email: u + "@x.com", LastText: "oi", LastFrom: "user", LastAt: now}, Msg{From: "user", Text: "oi", TS: now})
		_ = mem.SaveConsent(ctx, u, Consent{Version: ConsentVersion, AcceptedAt: now})
	}
	call := func(r *http.Request) int {
		rec := httptest.NewRecorder()
		a.HandleAccount(rec, r)
		return rec.Code
	}
	if c := call(delReq("DELETE", "")); c != 401 {
		t.Fatalf("sem login: %d", c)
	}
	if c := call(delReq("GET", idp.token(t, good("u1")))); c != 405 {
		t.Fatalf("GET: %d", c)
	}
	old := good("u1")
	old["auth_time"] = time.Now().Add(-time.Hour).Unix()
	if c := call(delReq("DELETE", idp.token(t, old))); c != 403 {
		t.Fatalf("login antigo deveria dar 403, deu %d", c)
	}
	if ms, _ := mem.Messages(ctx, "u1", 10); len(ms) != 1 {
		t.Fatal("não deveria ter apagado com login antigo")
	}
	if c := call(delReq("DELETE", idp.token(t, good("u1")))); c != 200 {
		t.Fatalf("exclusão: %d", c)
	}
	if c := call(delReq("DELETE", idp.token(t, good("u1")))); c != 200 { // idempotente
		t.Fatalf("repetir: %d", c)
	}
	if ms, _ := mem.Messages(ctx, "u1", 10); len(ms) != 0 {
		t.Fatal("mensagens de u1 deveriam ter sumido")
	}
	if cs, _ := mem.GetConsent(ctx, "u1"); cs.Version != "" {
		t.Fatal("aceite de u1 deveria ter sumido")
	}
	if th, _ := mem.Threads(ctx, 10); len(th) != 1 || th[0].UID != "u2" {
		t.Fatalf("só u2 deveria restar: %+v", th)
	}
	if ms, _ := mem.Messages(ctx, "u2", 10); len(ms) != 1 {
		t.Fatal("dados de u2 não podem ser tocados")
	}
}

func TestFirestoreDeleteUserData(t *testing.T) {
	key, _ := rsa.GenerateKey(rand.Reader, 2048)
	der, _ := x509.MarshalPKCS8PrivateKey(key)
	pemKey := string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}))
	base := "/v1/projects/p/databases/(default)/documents"
	live := map[string]bool{ // documentos existentes
		"/support_threads/ana": true, "/support_threads/ana/messages/m1": true, "/support_threads/ana/messages/m2": true,
		"/consents/ana": true, "/consents/ana/history/h1": true,
		"/support_threads/bia": true, "/support_threads/bia/messages/m9": true,
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/token" {
			_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
			return
		}
		p := strings.TrimPrefix(r.URL.Path, base)
		switch r.Method {
		case "DELETE":
			delete(live, p)
			_, _ = w.Write([]byte(`{}`))
		case "GET": // lista os filhos diretos da coleção
			var docs []string
			for k := range live {
				if strings.HasPrefix(k, p+"/") && !strings.Contains(strings.TrimPrefix(k, p+"/"), "/") {
					docs = append(docs, `{"name":"projects/p/databases/(default)/documents`+k+`"}`)
				}
			}
			if len(docs) == 0 {
				_, _ = w.Write([]byte(`{}`))
				return
			}
			_, _ = w.Write([]byte(`{"documents":[` + strings.Join(docs, ",") + `]}`))
		}
	}))
	defer srv.Close()
	f, err := NewFirestoreSupport(`{"project_id":"p","client_email":"sa@p.iam","private_key":` + mustJSON(pemKey) + `,"token_uri":"` + srv.URL + `/token"}`)
	if err != nil {
		t.Fatal(err)
	}
	f.base = srv.URL + base
	if err := f.DeleteUserData(context.Background(), "ana"); err != nil {
		t.Fatal(err)
	}
	for k := range live {
		if strings.Contains(k, "/ana") {
			t.Errorf("sobrou dado da ana: %s", k)
		}
	}
	if !live["/support_threads/bia"] || !live["/support_threads/bia/messages/m9"] {
		t.Fatal("dados de outra pessoa foram apagados")
	}
}

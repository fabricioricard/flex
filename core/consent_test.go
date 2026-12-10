package core

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func consentReq(method, tok, body string) *http.Request {
	r := httptest.NewRequest(method, "/api/consent", strings.NewReader(body))
	if tok != "" {
		r.Header.Set("Authorization", "Bearer "+tok)
	}
	return r
}

func TestConsentFlow(t *testing.T) {
	resetAPIState()
	idp := newTestIdP(t)
	a := &App{auth: idp.verifier(), support: NewMemSupport()}
	tok := idp.token(t, good("u1"))
	do := func(r *http.Request) (int, map[string]any) {
		rec := httptest.NewRecorder()
		a.HandleConsent(rec, r)
		var m map[string]any
		_ = json.Unmarshal(rec.Body.Bytes(), &m)
		return rec.Code, m
	}
	if code, _ := do(consentReq("GET", "", "")); code != 401 {
		t.Fatalf("sem login deveria dar 401, deu %d", code)
	}
	if code, m := do(consentReq("GET", tok, "")); code != 200 || m["accepted"] != false || m["current"] != ConsentVersion {
		t.Fatalf("antes do aceite: %d %v", code, m)
	}
	if code, _ := do(consentReq("POST", tok, `{"version":"1999-01-01"}`)); code != 409 {
		t.Fatalf("versão antiga deveria dar 409, deu %d", code)
	}
	if code, _ := do(consentReq("POST", tok, `{}`)); code != 400 {
		t.Fatalf("sem versão deveria dar 400, deu %d", code)
	}
	code, first := do(consentReq("POST", tok, `{"version":"`+ConsentVersion+`"}`))
	if code != 200 || first["accepted"] != true {
		t.Fatalf("aceite: %d %v", code, first)
	}
	if code, m := do(consentReq("GET", tok, "")); code != 200 || m["accepted"] != true {
		t.Fatalf("depois do aceite: %d %v", code, m)
	}
	// aceitar de novo não troca a data do primeiro aceite
	if _, again := do(consentReq("POST", tok, `{"version":"`+ConsentVersion+`"}`)); again["acceptedAt"] != first["acceptedAt"] {
		t.Fatalf("aceite repetido mudou a data: %v vs %v", again["acceptedAt"], first["acceptedAt"])
	}
	// outro usuário não herda o aceite
	if _, m := do(consentReq("GET", idp.token(t, good("u2")), "")); m["accepted"] != false {
		t.Fatalf("outro usuário não deveria constar como aceito: %v", m)
	}
}

// A versão do servidor e a do navegador precisam ser a mesma, senão ninguém consegue aceitar.
func TestConsentVersionMatchesClient(t *testing.T) {
	b, err := os.ReadFile("../public/auth.js")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(b), "TERMS_VERSION = '"+ConsentVersion+"'") {
		t.Fatalf("public/auth.js precisa ter TERMS_VERSION = '%s'", ConsentVersion)
	}
}

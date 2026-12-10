package core

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func testKey(b byte) string {
	return base64.StdEncoding.EncodeToString([]byte(strings.Repeat(string([]byte{b}), 32)))
}

func TestCipher(t *testing.T) {
	c, err := NewCipher(testKey('a'))
	if err != nil {
		t.Fatal(err)
	}
	enc := c.Seal("olá, meu e-mail é ana@x.com", "u1|text")
	if !strings.HasPrefix(enc, encPrefix) || strings.Contains(enc, "ana") {
		t.Fatalf("não cifrou: %s", enc)
	}
	if c.Seal("olá", "u1|text") == c.Seal("olá", "u1|text") {
		t.Fatal("o mesmo texto deveria gerar cifras diferentes (nonce aleatório)")
	}
	if got := c.Open(enc, "u1|text"); got != "olá, meu e-mail é ana@x.com" {
		t.Fatalf("não abriu: %q", got)
	}
	if got := c.Open(enc, "u2|text"); got != encUnavailable { // copiado para outro usuário
		t.Fatalf("outro usuário não deveria abrir: %q", got)
	}
	if got := c.Open(enc, "u1|email"); got != encUnavailable { // copiado para outro campo
		t.Fatalf("outro campo não deveria abrir: %q", got)
	}
	other, _ := NewCipher(testKey('b'))
	if got := other.Open(enc, "u1|text"); got != encUnavailable {
		t.Fatalf("chave errada não deveria abrir: %q", got)
	}
	var none *Cipher
	if got := none.Open(enc, "u1|text"); got != encUnavailable {
		t.Fatalf("sem chave deveria avisar: %q", got)
	}
	if none.Seal("x", "a") != "x" || none.Open("antigo", "a") != "antigo" || c.Open("antigo", "a") != "antigo" {
		t.Fatal("dados antigos (sem prefixo) devem passar como estão")
	}
	if c.Seal("", "a") != "" {
		t.Fatal("vazio fica vazio")
	}
	for _, bad := range []string{"", "curta", base64.StdEncoding.EncodeToString([]byte("so 16 bytes aqui"))} {
		if _, err := NewCipher(bad); err == nil {
			t.Fatalf("chave %q deveria ser recusada", bad)
		}
	}
}

// O que vai para o Firestore não pode ter texto legível, e o que volta precisa abrir.
func TestFirestoreEncrypts(t *testing.T) {
	key, _ := rsa.GenerateKey(rand.Reader, 2048)
	der, _ := x509.MarshalPKCS8PrivateKey(key)
	pemKey := string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}))

	var bodies []string
	stored := map[string]string{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/token" {
			_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
			return
		}
		b, _ := io.ReadAll(r.Body)
		if r.Method != "GET" {
			bodies = append(bodies, string(b))
			var d struct {
				Fields map[string]struct {
					StringValue string `json:"stringValue"`
				} `json:"fields"`
			}
			_ = json.Unmarshal(b, &d)
			for k, v := range d.Fields {
				if v.StringValue != "" {
					stored[k] = v.StringValue
				}
			}
			_, _ = w.Write([]byte(`{}`))
			return
		}
		switch {
		case strings.HasSuffix(r.URL.Path, "/messages"):
			_, _ = w.Write([]byte(`{"documents":[{"fields":{"from":{"stringValue":"user"},"text":{"stringValue":"` + stored["text"] + `"},"ts":{"timestampValue":"2026-11-19T10:00:01Z"}}}]}`))
		default:
			_, _ = w.Write([]byte(`{"documents":[{"name":"projects/p/databases/(default)/documents/support_threads/ana","fields":{"email":{"stringValue":"` + stored["email"] + `"},"addr":{"stringValue":"` + stored["addr"] + `"},"lastText":{"stringValue":"` + stored["lastText"] + `"},"lastFrom":{"stringValue":"user"},"lastAt":{"timestampValue":"2026-11-19T10:00:00Z"}}}]}`))
		}
	}))
	defer srv.Close()
	ci, _ := NewCipher(testKey('k'))
	f, err := NewFirestoreSupport(`{"project_id":"p","client_email":"sa@p.iam","private_key":` + mustJSON(pemKey) + `,"token_uri":"` + srv.URL + `/token"}`)
	if err != nil {
		t.Fatal(err)
	}
	f.base = srv.URL + "/v1/projects/p/databases/(default)/documents"
	f.WithCipher(ci)

	now := time.Now()
	th := Thread{UID: "ana", Email: "ana@x.com", Addr: "0x1111111111111111111111111111111111111111", LastText: "segredo da ana", LastFrom: "user", LastAt: now}
	if err := f.AddMessage(context.Background(), th, Msg{From: "user", Text: "segredo da ana", TS: now}); err != nil {
		t.Fatal(err)
	}
	all := strings.Join(bodies, "\n")
	for _, plain := range []string{"segredo", "ana@x.com", "0x1111"} {
		if strings.Contains(all, plain) {
			t.Fatalf("%q foi para o banco em texto aberto:\n%s", plain, all)
		}
	}
	if !strings.Contains(all, `"from":{"stringValue":"user"}`) {
		t.Fatalf("o campo from deveria seguir legível (usado em consultas):\n%s", all)
	}
	ms, err := f.Messages(context.Background(), "ana", 10)
	if err != nil || len(ms) != 1 || ms[0].Text != "segredo da ana" {
		t.Fatalf("mensagem não abriu: %v %+v", err, ms)
	}
	ts, err := f.Threads(context.Background(), 10)
	if err != nil || len(ts) != 1 || ts[0].Email != "ana@x.com" || ts[0].Addr != th.Addr || ts[0].LastText != "segredo da ana" {
		t.Fatalf("conversa não abriu: %v %+v", err, ts)
	}

	// consentimento: o e-mail também vai cifrado
	bodies = nil
	if err := f.SaveConsent(context.Background(), "ana", Consent{Version: ConsentVersion, AcceptedAt: now, Email: "ana@x.com"}); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(strings.Join(bodies, "\n"), "ana@x.com") {
		t.Fatal("e-mail do aceite foi em texto aberto")
	}
}

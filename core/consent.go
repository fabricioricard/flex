package core

import (
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Registro do aceite dos Termos de uso e da Política de privacidade (prova de data e versão).
// Guarda só: uid, e-mail, versão e data. Sem IP. Coleção consents/{uid} (último aceite) e
// consents/{uid}/history (um documento por aceite).

// ConsentVersion identifica o texto aceito. Mude junto com public/auth.js (TERMS_VERSION)
// sempre que os Termos ou a Política mudarem de forma relevante: todos terão de aceitar de novo.
const ConsentVersion = "2026-12-09"

type Consent struct {
	Version    string    `json:"version"`
	AcceptedAt time.Time `json:"acceptedAt"`
	Email      string    `json:"email,omitempty"`
}

type ConsentStore interface {
	GetConsent(ctx context.Context, uid string) (Consent, error) // zero se nunca aceitou
	SaveConsent(ctx context.Context, uid string, c Consent) error
}

// ---- memória (testes e desenvolvimento local) ----

func (s *MemSupport) GetConsent(_ context.Context, uid string) (Consent, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.consents[uid], nil
}

func (s *MemSupport) SaveConsent(_ context.Context, uid string, c Consent) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.consents == nil {
		s.consents = map[string]Consent{}
	}
	s.consents[uid] = c
	return nil
}

// ---- Firestore ----

func (f *FirestoreSupport) GetConsent(ctx context.Context, uid string) (Consent, error) {
	b, err := f.do(ctx, http.MethodGet, "/consents/"+url.PathEscape(uid), nil, nil)
	if err != nil {
		if strings.Contains(err.Error(), "status 404") {
			return Consent{}, nil
		}
		return Consent{}, err
	}
	var d fsDoc
	if err := json.Unmarshal(b, &d); err != nil {
		return Consent{}, err
	}
	at, _ := time.Parse(time.RFC3339Nano, d.Fields["acceptedAt"].TimestampValue)
	return Consent{Version: d.Fields["version"].StringValue, AcceptedAt: at, Email: f.open(uid, "consentEmail", d.Fields["email"].StringValue)}, nil
}

func (f *FirestoreSupport) SaveConsent(ctx context.Context, uid string, c Consent) error {
	fields := map[string]any{"version": sv(c.Version), "acceptedAt": tv(c.AcceptedAt), "email": sv(f.seal(uid, "consentEmail", c.Email))}
	if _, err := f.do(ctx, http.MethodPost, "/consents/"+url.PathEscape(uid)+"/history", nil, map[string]any{"fields": fields}); err != nil {
		return err
	}
	_, err := f.do(ctx, http.MethodPatch, "/consents/"+url.PathEscape(uid),
		url.Values{"updateMask.fieldPaths": {"version", "acceptedAt", "email"}}, map[string]any{"fields": fields})
	return err
}

// GET  /api/consent → {"current":"<versão>","accepted":true|false,"acceptedAt":"…"}
// POST /api/consent {"version":"<versão>"} → registra o aceite (só da versão atual)
func (a *App) HandleConsent(w http.ResponseWriter, r *http.Request) {
	c, ok := a.claims(w, r)
	if !ok {
		return
	}
	cs, ok := a.support.(ConsentStore)
	if !ok || a.support == nil {
		errJSON(w, 503, "registro de aceite ainda não configurado")
		return
	}
	if !apiAllow("consent:" + c.UID) {
		errJSON(w, 429, "muitas consultas, aguarde um instante")
		return
	}
	switch r.Method {
	case http.MethodGet:
		cur, err := cs.GetConsent(r.Context(), c.UID)
		if err != nil {
			errJSON(w, 502, "não foi possível consultar agora")
			return
		}
		writeJSON(w, 200, map[string]any{"current": ConsentVersion, "accepted": cur.Version == ConsentVersion, "acceptedAt": cur.AcceptedAt})
	case http.MethodPost:
		var in struct {
			Version string `json:"version"`
		}
		r.Body = http.MaxBytesReader(w, r.Body, 1<<10)
		if json.NewDecoder(r.Body).Decode(&in) != nil || in.Version == "" {
			errJSON(w, 400, "pedido inválido")
			return
		}
		if in.Version != ConsentVersion {
			errJSON(w, 409, "os textos foram atualizados, recarregue o app")
			return
		}
		cur, err := cs.GetConsent(r.Context(), c.UID)
		if err != nil {
			errJSON(w, 502, "não foi possível registrar agora")
			return
		}
		if cur.Version != ConsentVersion { // idempotente: não duplica o registro
			cur = Consent{Version: ConsentVersion, AcceptedAt: time.Now().UTC(), Email: c.Email}
			if err := cs.SaveConsent(r.Context(), c.UID, cur); err != nil {
				errJSON(w, 502, "não foi possível registrar agora")
				return
			}
		}
		writeJSON(w, 200, map[string]any{"current": ConsentVersion, "accepted": true, "acceptedAt": cur.AcceptedAt})
	default:
		w.Header().Set("Allow", "GET, POST")
		errJSON(w, 405, "método não permitido")
	}
}

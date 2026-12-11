package core

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Exclusão da conta: apaga do banco tudo o que o Flex guarda sobre a pessoa (conversas de suporte e
// registro de aceite). O usuário do login (Firebase Authentication) é apagado pelo próprio navegador
// logo depois, depois de uma nova confirmação de senha ou do Google. A blockchain e a carteira da
// Coinbase não estão sob controle do Flex.

const recentLogin = 5 * time.Minute

type UserDataStore interface {
	// DeleteUserData apaga tudo do usuário. Pode ser chamado de novo sem erro (idempotente).
	DeleteUserData(ctx context.Context, uid string) error
}

func (s *MemSupport) DeleteUserData(_ context.Context, uid string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.msgs, uid)
	delete(s.threads, uid)
	delete(s.read, uid)
	delete(s.consents, uid)
	return nil
}

// deleteCollection apaga todos os documentos de uma subcoleção, página por página.
func (f *FirestoreSupport) deleteCollection(ctx context.Context, path string) error {
	for i := 0; i < 200; i++ { // teto de segurança: 200 páginas
		b, err := f.do(ctx, http.MethodGet, path, url.Values{"pageSize": {"100"}, "mask.fieldPaths": {"__name__"}}, nil)
		if err != nil {
			return err
		}
		var out struct {
			Documents []struct {
				Name string `json:"name"`
			} `json:"documents"`
		}
		if err := json.Unmarshal(b, &out); err != nil {
			return err
		}
		if len(out.Documents) == 0 {
			return nil
		}
		for _, d := range out.Documents {
			i := strings.Index(d.Name, "/documents/")
			if i < 0 {
				return fmt.Errorf("nome de documento inesperado")
			}
			if _, err := f.do(ctx, http.MethodDelete, d.Name[i+len("/documents"):], nil, nil); err != nil {
				return err
			}
		}
	}
	return fmt.Errorf("coleção grande demais")
}

func (f *FirestoreSupport) DeleteUserData(ctx context.Context, uid string) error {
	e := url.PathEscape(uid)
	if err := f.deleteCollection(ctx, "/support_threads/"+e+"/messages"); err != nil {
		return err
	}
	if _, err := f.do(ctx, http.MethodDelete, "/support_threads/"+e, nil, nil); err != nil {
		return err
	}
	if err := f.deleteCollection(ctx, "/consents/"+e+"/history"); err != nil {
		return err
	}
	_, err := f.do(ctx, http.MethodDelete, "/consents/"+e, nil, nil)
	return err
}

// DELETE /api/account → apaga os dados do usuário no banco. Exige login feito há poucos minutos.
func (a *App) HandleAccount(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodDelete {
		w.Header().Set("Allow", http.MethodDelete)
		errJSON(w, 405, "método não permitido")
		return
	}
	c, ok := a.claims(w, r)
	if !ok {
		return
	}
	if c.AuthTime == 0 || time.Since(time.Unix(c.AuthTime, 0)) > recentLogin {
		errJSON(w, 403, "confirme a sua senha ou o Google de novo para excluir a conta")
		return
	}
	us, ok := a.support.(UserDataStore)
	if !ok || a.support == nil {
		errJSON(w, 503, "exclusão ainda não configurada")
		return
	}
	if !apiAllow("account:" + c.UID) {
		errJSON(w, 429, "muitas tentativas, aguarde um instante")
		return
	}
	if err := us.DeleteUserData(r.Context(), c.UID); err != nil {
		errJSON(w, 502, "não foi possível apagar os dados agora, tente de novo")
		return
	}
	writeJSON(w, 200, map[string]bool{"deleted": true})
}

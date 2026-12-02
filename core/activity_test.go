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

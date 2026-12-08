package core

import (
	"net/http"
	"sync"
	"time"
)

// Proteção das rotas que gastam a cota da Alchemy (/api/activity e /api/earnings):
// exigem login, têm limite de consultas por usuário e guardam a resposta por alguns segundos.
// O estado fica na memória da instância: no serverless é um freio de melhor esforço, não uma garantia.

var (
	activityTTL   = 15 * time.Second
	earningsTTL   = 30 * time.Second
	apiRateMax    = 40 // consultas por usuário por janela
	apiRateWindow = time.Minute
)

const apiCacheMax = 500

type cacheEntry struct {
	body []byte
	exp  time.Time
}

var apiState = struct {
	sync.Mutex
	cache map[string]cacheEntry
	hits  map[string][]time.Time
}{cache: map[string]cacheEntry{}, hits: map[string][]time.Time{}}

// resetAPIState limpa cache e contadores (usado pelos testes).
func resetAPIState() {
	apiState.Lock()
	defer apiState.Unlock()
	apiState.cache = map[string]cacheEntry{}
	apiState.hits = map[string][]time.Time{}
}

func cacheGet(key string) ([]byte, bool) {
	apiState.Lock()
	defer apiState.Unlock()
	e, ok := apiState.cache[key]
	if !ok || time.Now().After(e.exp) {
		delete(apiState.cache, key)
		return nil, false
	}
	return e.body, true
}

func cachePut(key string, body []byte, ttl time.Duration) {
	if ttl <= 0 {
		return
	}
	apiState.Lock()
	defer apiState.Unlock()
	if len(apiState.cache) >= apiCacheMax {
		now := time.Now()
		for k, e := range apiState.cache {
			if now.After(e.exp) {
				delete(apiState.cache, k)
			}
		}
		if len(apiState.cache) >= apiCacheMax {
			apiState.cache = map[string]cacheEntry{}
		}
	}
	apiState.cache[key] = cacheEntry{body: body, exp: time.Now().Add(ttl)}
}

// apiAllow diz se o usuário ainda pode consultar agora (janela deslizante).
func apiAllow(uid string) bool {
	apiState.Lock()
	defer apiState.Unlock()
	now := time.Now()
	cut := now.Add(-apiRateWindow)
	kept := apiState.hits[uid][:0]
	for _, t := range apiState.hits[uid] {
		if t.After(cut) {
			kept = append(kept, t)
		}
	}
	if len(kept) >= apiRateMax {
		apiState.hits[uid] = kept
		return false
	}
	apiState.hits[uid] = append(kept, now)
	if len(apiState.hits) > 5000 { // limpeza de quem não consulta mais
		for k, ts := range apiState.hits {
			if len(ts) == 0 || ts[len(ts)-1].Before(cut) {
				delete(apiState.hits, k)
			}
		}
	}
	return true
}

// guardAPI confere método, login e limite. Devolve false (já respondendo) se a consulta não puder seguir.
func (a *App) guardAPI(w http.ResponseWriter, r *http.Request) bool {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", http.MethodGet)
		errJSON(w, 405, "método não permitido")
		return false
	}
	uid, ok := a.userID(w, r)
	if !ok {
		return false
	}
	if !apiAllow(uid) {
		w.Header().Set("Retry-After", "30")
		errJSON(w, 429, "muitas consultas, aguarde um instante")
		return false
	}
	return true
}

func writeRaw(w http.ResponseWriter, code int, body []byte) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_, _ = w.Write(body)
}

// Teto global de avisos ao Telegram: várias contas não conseguem inundar o canal da equipe.
// As mensagens continuam salvas e aparecem no painel (/admin.html); só o aviso é contido.
var (
	notifyMax    = 20
	notifyWindow = 10 * time.Minute
)

var notifyState = struct {
	sync.Mutex
	hits []time.Time
}{}

func notifyAllow() bool {
	notifyState.Lock()
	defer notifyState.Unlock()
	now := time.Now()
	cut := now.Add(-notifyWindow)
	kept := notifyState.hits[:0]
	for _, t := range notifyState.hits {
		if t.After(cut) {
			kept = append(kept, t)
		}
	}
	if len(kept) >= notifyMax {
		notifyState.hits = kept
		return false
	}
	notifyState.hits = append(kept, now)
	return true
}

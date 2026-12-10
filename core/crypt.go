package core

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"io"
	"os"
	"strings"
)

// Criptografia dos dados pessoais antes de irem para o banco (AES-256-GCM, campo a campo).
// A chave fica só no servidor (DATA_ENCRYPTION_KEY, 32 bytes em base64). Quem tiver acesso ao banco
// sem a chave vê apenas texto cifrado. Cada valor é preso ao usuário e ao campo (dado adicional
// autenticado), então um valor copiado para outro registro não abre.
//
// Formato: "enc:v1:" + base64(nonce + texto cifrado). Valores sem esse prefixo são lidos como estão
// (dados antigos, gravados antes da criptografia).

const encPrefix = "enc:v1:"

// Mostrado quando o valor está cifrado e não dá para abrir (chave ausente ou errada).
const encUnavailable = "[conteúdo protegido: chave de criptografia indisponível]"

type Cipher struct{ aead cipher.AEAD }

// NewCipher aceita 32 bytes em base64 (padrão ou URL).
func NewCipher(b64 string) (*Cipher, error) {
	b64 = strings.TrimSpace(b64)
	var key []byte
	var err error
	for _, enc := range []*base64.Encoding{base64.StdEncoding, base64.RawStdEncoding, base64.URLEncoding, base64.RawURLEncoding} {
		if key, err = enc.DecodeString(b64); err == nil {
			break
		}
	}
	if err != nil || len(key) != 32 {
		return nil, errors.New("DATA_ENCRYPTION_KEY inválida: precisa ter 32 bytes em base64")
	}
	blk, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	g, err := cipher.NewGCM(blk)
	if err != nil {
		return nil, err
	}
	return &Cipher{aead: g}, nil
}

// CipherFromEnv devolve nil (sem erro) quando a variável não existe.
func CipherFromEnv() (*Cipher, error) {
	v := os.Getenv("DATA_ENCRYPTION_KEY")
	if strings.TrimSpace(v) == "" {
		return nil, nil
	}
	return NewCipher(v)
}

// Seal cifra s. aad liga o valor ao dono e ao campo (ex.: "uid|email").
func (c *Cipher) Seal(s, aad string) string {
	if c == nil || s == "" {
		return s
	}
	nonce := make([]byte, c.aead.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		panic("sem aleatoriedade segura: " + err.Error())
	}
	return encPrefix + base64.StdEncoding.EncodeToString(c.aead.Seal(nonce, nonce, []byte(s), []byte(aad)))
}

// Open abre um valor cifrado. Valores sem o prefixo (dados antigos) voltam como estão.
func (c *Cipher) Open(s, aad string) string {
	if !strings.HasPrefix(s, encPrefix) {
		return s
	}
	if c == nil {
		return encUnavailable
	}
	raw, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(s, encPrefix))
	if err != nil || len(raw) < c.aead.NonceSize() {
		return encUnavailable
	}
	n := c.aead.NonceSize()
	pt, err := c.aead.Open(nil, raw[:n], raw[n:], []byte(aad))
	if err != nil {
		return encUnavailable
	}
	return string(pt)
}

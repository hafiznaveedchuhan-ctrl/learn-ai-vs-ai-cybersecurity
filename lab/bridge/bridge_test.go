package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"math/big"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

type signingFile struct {
	Key      string `json:"key"`
	Examples []struct {
		Name      string `json:"name"`
		Timestamp string `json:"timestamp"`
		ID        string `json:"id"`
		Body      string `json:"body_base64"`
		Signature string `json:"signature"`
		Valid     bool   `json:"valid"`
	} `json:"examples"`
}

// The same examples are checked by Sentinel's TypeScript (sentinel/test/bridge-signing.test.ts).
func TestSigningExamples(t *testing.T) {
	b, err := os.ReadFile("testdata/signing.json")
	if err != nil {
		t.Fatal(err)
	}
	var sf signingFile
	if err := json.Unmarshal(b, &sf); err != nil {
		t.Fatal(err)
	}
	for _, e := range sf.Examples {
		body, err := base64.StdEncoding.DecodeString(e.Body)
		if err != nil {
			t.Fatal(err)
		}
		got := Sign([]byte(sf.Key), e.Timestamp, e.ID, body)
		if (got == e.Signature) != e.Valid {
			t.Errorf("%s: got %s, want match=%v with %s", e.Name, got, e.Valid, e.Signature)
		}
	}
}

func lines(t *testing.T, path string) [][]byte {
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	var out [][]byte
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		out = append(out, append([]byte(nil), sc.Bytes()...))
	}
	return out
}

func TestGoodFindings(t *testing.T) {
	for _, l := range lines(t, "testdata/findings.jsonl") {
		f, err := ParseHit(l)
		if err != nil {
			t.Fatalf("refused a good finding: %v", err)
		}
		body, err := f.Envelope("valmora")
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Contains(body, []byte(`"synthetic":true`)) || bytes.Contains(body, []byte("decoder")) || f.Level == 0 {
			t.Errorf("envelope should carry only checked fields: %s", body)
		}
	}
}

func TestHostileFindingsRefused(t *testing.T) {
	for i, l := range lines(t, "testdata/hostile.jsonl") {
		if _, err := ParseHit(l); !errors.Is(err, errRefused) {
			t.Errorf("hostile line %d was not refused: %s", i+1, l)
		}
	}
	long := []byte(`{"_id":"x","_source":{"message":"` + strings.Repeat("A", maxHitBytes) + `"}}`)
	if _, err := ParseHit(long); !errors.Is(err, errRefused) {
		t.Error("an over-long line was not refused")
	}
}

// fakeSentinel checks every request's signature the way Sentinel does, and can be told to fail.
type fakeSentinel struct {
	mu       sync.Mutex
	down     bool
	refuse   bool
	accepted []string
	badSigs  int
}

func (f *fakeSentinel) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.down {
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	var body bytes.Buffer
	body.ReadFrom(r.Body)
	want := Sign([]byte(testKey), r.Header.Get("X-Bridge-Timestamp"), r.Header.Get("X-Bridge-Id"), body.Bytes())
	if r.Header.Get("X-Bridge-Signature") != want || r.Header.Get("Authorization") != "Bearer sik_test" {
		f.badSigs++
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	if f.refuse {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	f.accepted = append(f.accepted, r.Header.Get("X-Bridge-Id"))
	w.WriteHeader(http.StatusAccepted)
}

const testKey = "lab-only-test-signing-key-0123456789abcdef"

func newSender(srv *httptest.Server, maxQueue int) *Sender {
	return &Sender{URL: srv.URL + "/ingest", IngestKey: "sik_test", SignKey: []byte(testKey), Org: "valmora",
		Client: srv.Client(), MaxQueue: maxQueue, Now: time.Now, Sent: NewSeen(100)}
}

func finding(id string) Finding {
	return Finding{ID: id, Timestamp: "2027-01-01T10:00:00Z", RuleID: "100200", Level: 6, Title: "test", Agent: "files"}
}

func TestSendRetryNoDuplicates(t *testing.T) {
	fs := &fakeSentinel{down: true}
	srv := httptest.NewTLSServer(fs)
	defer srv.Close()
	s := newSender(srv, 10)
	for _, id := range []string{"a", "b", "a"} { // "a" twice: queued once
		if err := s.Enqueue(finding(id)); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.Flush(context.Background()); !errors.Is(err, errRetry) || s.Waiting() != 2 {
		t.Fatalf("while Sentinel is down the findings must wait: err=%v waiting=%d", err, s.Waiting())
	}
	fs.mu.Lock()
	fs.down = false
	fs.mu.Unlock()
	if err := s.Flush(context.Background()); err != nil {
		t.Fatal(err)
	}
	if err := s.Enqueue(finding("a")); err != nil || s.Waiting() != 0 { // already sent: not again as new
		t.Fatalf("a sent finding was queued again (waiting=%d)", s.Waiting())
	}
	if got := strings.Join(fs.accepted, ","); got != "a,b" || fs.badSigs != 0 {
		t.Fatalf("accepted %q with %d bad signatures, want a,b and 0", got, fs.badSigs)
	}
}

func TestQueueIsBounded(t *testing.T) {
	srv := httptest.NewTLSServer(&fakeSentinel{down: true})
	defer srv.Close()
	s := newSender(srv, 3)
	for _, id := range []string{"1", "2", "3", "4", "5"} {
		s.Enqueue(finding(id))
	}
	if s.Waiting() != 3 || s.Dropped != 2 || s.queue[0].id != "3" {
		t.Fatalf("waiting=%d dropped=%d first=%s, want 3, 2, 3", s.Waiting(), s.Dropped, s.queue[0].id)
	}
}

func TestRefusedIsNotRetried(t *testing.T) {
	srv := httptest.NewTLSServer(&fakeSentinel{refuse: true})
	defer srv.Close()
	s := newSender(srv, 3)
	s.Enqueue(finding("x"))
	if err := s.Flush(context.Background()); err != nil || s.Waiting() != 0 || s.Refused != 1 {
		t.Fatalf("err=%v waiting=%d refused=%d", err, s.Waiting(), s.Refused)
	}
}

func TestNoRedirectsAndHTTPSOnly(t *testing.T) {
	if CheckURL("http://sentinel.example/ingest") == nil {
		t.Error("plain http must be refused")
	}
	other := httptest.NewTLSServer(&fakeSentinel{})
	defer other.Close()
	redir := httptest.NewTLSServer(http.RedirectHandler(other.URL, http.StatusTemporaryRedirect))
	defer redir.Close()
	s := newSender(redir, 3)
	c := NewClient()
	c.Transport = redir.Client().Transport
	s.Client = c
	s.Enqueue(finding("r"))
	s.Flush(context.Background())
	if s.Sent.Has("r") {
		t.Error("a redirect was followed")
	}
}

func TestBackoffGrowsAndCaps(t *testing.T) {
	if Backoff(1, time.Minute) < time.Second || Backoff(4, time.Minute) < 8*time.Second {
		t.Error("backoff should double")
	}
	if Backoff(50, time.Minute) > time.Minute+time.Minute/5 {
		t.Error("backoff should stop at its maximum")
	}
}

// From the indexer to Sentinel: findings read as the read-only user, checked, signed and sent once.
func TestIndexerToSentinel(t *testing.T) {
	var asked string
	ix := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u, p, _ := r.BasicAuth()
		if u != "bridge-reader" || p != "reader-test-password" || r.URL.Path != "/wazuh-findings-v5*/_search" {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		var b bytes.Buffer
		b.ReadFrom(r.Body)
		asked = b.String()
		var hits []string
		for _, l := range lines(t, "testdata/findings.jsonl") {
			hits = append(hits, string(l))
		}
		hits = append(hits, string(lines(t, "testdata/hostile.jsonl")[4])) // one hostile finding mixed in
		w.Write([]byte(`{"hits":{"hits":[` + strings.Join(hits, ",") + `]}}`))
	}))
	defer ix.Close()
	ca := filepath.Join(t.TempDir(), "ca.pem")
	os.WriteFile(ca, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: ix.Certificate().Raw}), 0o600)
	client, err := IndexerClient(ca)
	if err != nil {
		t.Fatal(err)
	}
	src := &Indexer{URL: ix.URL, User: "bridge-reader", Pass: "reader-test-password", Client: client}
	raws, err := src.Since(context.Background(), "2027-01-01T09:00:00Z")
	if err != nil || len(raws) != 4 || !strings.Contains(asked, `"gte":"2027-01-01T09:00:00Z"`) {
		t.Fatalf("err=%v hits=%d query=%s", err, len(raws), asked)
	}
	fs := &fakeSentinel{}
	snt := httptest.NewTLSServer(fs)
	defer snt.Close()
	s := newSender(snt, 10)
	refused := 0
	for round := 0; round < 2; round++ { // the same hits twice: each is sent once
		for _, raw := range raws {
			f, err := ParseHit(raw)
			if err != nil {
				refused++
				continue
			}
			s.Enqueue(f)
		}
		if err := s.Flush(context.Background()); err != nil {
			t.Fatal(err)
		}
	}
	if len(fs.accepted) != 3 || refused != 2 || fs.badSigs != 0 {
		t.Fatalf("accepted=%v refused=%d badSigs=%d, want 3 sent once, 1 hostile refused each round", fs.accepted, refused, fs.badSigs)
	}
}

func TestIndexerRefusesAnUnknownCertificate(t *testing.T) {
	ix := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.Write([]byte(`{}`)) }))
	defer ix.Close()
	// A CA the indexer's certificate was not signed by (httptest servers all share one certificate).
	key, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	tpl := &x509.Certificate{SerialNumber: big.NewInt(7), Subject: pkix.Name{CommonName: "another lab CA"},
		NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().Add(time.Hour), IsCA: true, BasicConstraintsValid: true,
		KeyUsage: x509.KeyUsageCertSign}
	der, err := x509.CreateCertificate(rand.Reader, tpl, tpl, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	ca := filepath.Join(t.TempDir(), "ca.pem")
	os.WriteFile(ca, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), 0o600)
	client, _ := IndexerClient(ca)
	src := &Indexer{URL: ix.URL, User: "u", Pass: "p", Client: client}
	if _, err := src.Since(context.Background(), ""); err == nil {
		t.Fatal("an indexer with a certificate from another CA was trusted")
	}
}

// The bridge opens no port: no code outside the tests may listen.
func TestNoListenerInTheBridge(t *testing.T) {
	files, _ := filepath.Glob("*.go")
	for _, f := range files {
		if strings.HasSuffix(f, "_test.go") {
			continue
		}
		b, _ := os.ReadFile(f)
		for _, bad := range []string{"net.Listen", "ListenAndServe", "ListenPacket", "http.Serve("} {
			if bytes.Contains(b, []byte(bad)) {
				t.Errorf("%s contains %s: the bridge must accept no inbound connection", f, bad)
			}
		}
	}
}

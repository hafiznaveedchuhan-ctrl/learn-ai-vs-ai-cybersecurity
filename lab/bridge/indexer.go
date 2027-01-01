package main

// Where findings come from: Wazuh 5 keeps them in the indexer (wazuh-findings-v5-*), on the SOC network. The
// bridge asks for findings newer than the last one it saw, oldest first, as a read-only user. The indexer's
// certificate is checked against the lab's own CA (lab/secrets/wazuh/certs/root-ca.pem).

import (
	"bytes"
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"time"
)

type Indexer struct {
	URL    string // https://wazuh.indexer:9200
	User   string
	Pass   string
	Client *http.Client
}

func IndexerClient(caFile string) (*http.Client, error) {
	pem, err := os.ReadFile(caFile)
	if err != nil {
		return nil, err
	}
	pool := x509.NewCertPool()
	if !pool.AppendCertsFromPEM(pem) {
		return nil, errors.New("no certificate in the CA file")
	}
	return &http.Client{
		Timeout:   20 * time.Second,
		Transport: &http.Transport{TLSClientConfig: &tls.Config{RootCAs: pool, MinVersion: tls.VersionTLS12}},
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}, nil
}

const pageSize = 200

// Since returns the raw hits with @timestamp at or after since (an RFC 3339 time, or "" for the last hour),
// oldest first. Hits at exactly since come back again; the Seen list drops the ones already sent.
func (ix *Indexer) Since(ctx context.Context, since string) ([]json.RawMessage, error) {
	if since == "" {
		since = "now-1h"
	}
	q := map[string]any{
		"size":  pageSize,
		"sort":  []any{map[string]any{"@timestamp": map[string]any{"order": "asc"}}},
		"query": map[string]any{"range": map[string]any{"@timestamp": map[string]any{"gte": since}}},
	}
	body, err := json.Marshal(q)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, ix.URL+"/wazuh-findings-v5*/_search", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.SetBasicAuth(ix.User, ix.Pass)
	req.Header.Set("Content-Type", "application/json")
	res, err := ix.Client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	data, err := io.ReadAll(io.LimitReader(res.Body, 32<<20))
	if err != nil {
		return nil, err
	}
	if res.StatusCode == http.StatusNotFound { // no findings index yet (a new install)
		return nil, nil
	}
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("indexer answered HTTP %d", res.StatusCode)
	}
	var out struct {
		Hits struct {
			Hits []json.RawMessage `json:"hits"`
		} `json:"hits"`
	}
	if err := json.Unmarshal(data, &out); err != nil {
		return nil, fmt.Errorf("indexer reply: %w", err)
	}
	return out.Hits.Hits, nil
}

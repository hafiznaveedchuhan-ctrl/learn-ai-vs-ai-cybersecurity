// The Valmora lab bridge: reads new Wazuh findings from the indexer and sends them, signed, to Sentinel over one
// outbound HTTPS connection. It listens on no port and accepts no actions.
//
// Settings (environment): BRIDGE_SENTINEL_URL (https://.../ingest), BRIDGE_ORG (valmora),
// BRIDGE_INDEXER_URL (https://wazuh.indexer:9200), BRIDGE_INDEXER_CA (the lab CA), BRIDGE_STATE (its place),
// and files under lab/secrets/, mounted read-only: BRIDGE_INGEST_KEY_FILE, BRIDGE_SIGNING_KEY_FILE,
// BRIDGE_INDEXER_PASSWORD_FILE (the read-only user bridge-reader).
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

const (
	maxQueue    = 1000
	rememberIDs = 5000
	pollEvery   = 5 * time.Second
	maxWait     = 5 * time.Minute
)

type state struct {
	Since string   `json:"since"` // @timestamp of the newest finding read
	Sent  []string `json:"sent"`
}

func readSecret(env string) (string, error) {
	return readFileSetting(env, 32)
}

func readFileSetting(env string, minLen int) (string, error) {
	path := os.Getenv(env)
	if path == "" {
		return "", fmt.Errorf("%s is not set", env)
	}
	b, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	s := strings.TrimSpace(string(b))
	if len(s) < minLen {
		return "", fmt.Errorf("%s: the key is too short", env)
	}
	return s, nil
}

func loadState(path string) (state, error) {
	var st state
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return st, nil
	}
	if err != nil {
		return st, err
	}
	return st, json.Unmarshal(b, &st)
}

// saveState writes to a temporary file and renames it, so a crash never leaves half a state file.
func saveState(path string, st state) error {
	b, err := json.Marshal(st)
	if err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func run(ctx context.Context, log *slog.Logger) error {
	url, org := os.Getenv("BRIDGE_SENTINEL_URL"), os.Getenv("BRIDGE_ORG")
	if err := CheckURL(url); err != nil {
		return err
	}
	if org == "" {
		return errors.New("BRIDGE_ORG is not set")
	}
	ingestKey, err := readSecret("BRIDGE_INGEST_KEY_FILE")
	if err != nil {
		return err
	}
	signKey, err := readSecret("BRIDGE_SIGNING_KEY_FILE")
	if err != nil {
		return err
	}
	statePath := os.Getenv("BRIDGE_STATE")
	st, err := loadState(statePath)
	if err != nil {
		return fmt.Errorf("state: %w", err)
	}
	sent := NewSeen(rememberIDs)
	for _, id := range st.Sent {
		sent.Add(id)
	}
	ixPass, err := readFileSetting("BRIDGE_INDEXER_PASSWORD_FILE", 16)
	if err != nil {
		return err
	}
	ixClient, err := IndexerClient(os.Getenv("BRIDGE_INDEXER_CA"))
	if err != nil {
		return fmt.Errorf("indexer CA: %w", err)
	}
	ix := &Indexer{URL: os.Getenv("BRIDGE_INDEXER_URL"), User: "bridge-reader", Pass: ixPass, Client: ixClient}
	since := st.Since
	s := &Sender{URL: url, IngestKey: ingestKey, SignKey: []byte(signKey), Org: org, Client: NewClient(),
		MaxQueue: maxQueue, Now: time.Now, Sent: sent}
	log.Info("bridge started", "sentinel", url, "org", org, "indexer", ix.URL)

	tries := 0
	wait := time.Duration(0)
	for {
		select {
		case <-ctx.Done():
			return saveState(statePath, state{Since: since, Sent: sent.IDs()})
		case <-time.After(max(wait, pollEvery)):
		}
		hits, err := ix.Since(ctx, since)
		if err != nil {
			log.Warn("cannot read findings", "err", err)
		}
		for _, raw := range hits {
			f, err := ParseHit(raw)
			if err != nil {
				log.Warn("finding refused", "reason", err.Error())
				continue
			}
			if err := s.Enqueue(f); err != nil {
				log.Warn("finding not queued", "id", f.ID, "err", err)
				continue
			}
			since = f.Timestamp
		}
		before := s.Accepted
		if err := s.Flush(ctx); err != nil {
			tries++
			wait = Backoff(tries, maxWait)
			log.Warn("sentinel unavailable, will retry", "err", err, "waiting", s.Waiting(), "next_try_in", wait.Round(time.Second))
		} else {
			tries, wait = 0, 0
		}
		if s.Accepted > before {
			log.Info("sent to Sentinel", "findings", s.Accepted-before, "total", s.Accepted)
		}
		if err := saveState(statePath, state{Since: since, Sent: sent.IDs()}); err != nil {
			log.Warn("cannot save state", "err", err)
		}
		if s.Dropped > 0 || s.Refused > 0 {
			log.Info("counts", "dropped_queue_full", s.Dropped, "refused_by_sentinel", s.Refused)
		}
	}
}

func main() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, log); err != nil {
		log.Error("bridge stopped", "err", err)
		os.Exit(1)
	}
}

package main

// Sending: one outbound HTTPS request per finding, signed, to Sentinel's /ingest. The bridge opens no port and
// takes no actions (step 31 adds approved actions, and only those). In TypeScript terms this is fetch() with
// a retry loop, but errors come back as values, so every one is checked.

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"math/rand/v2"
	"net/http"
	"net/url"
	"strconv"
	"time"
)

type pending struct {
	id   string
	body []byte
}

// Sender keeps a limited queue of findings and sends them in order. A finding is sent as new once: its id is
// remembered after Sentinel accepts it, and a retry carries the same id.
type Sender struct {
	URL       string // Sentinel's ingest endpoint; must be https
	IngestKey string // the company's ingest key (Authorization: Bearer)
	SignKey   []byte // the bridge key, shared with Sentinel's BRIDGE_SIGNING_KEY
	Org       string
	Client    *http.Client
	MaxQueue  int
	Now       func() time.Time

	queue    []pending
	Sent     *Seen
	Dropped  int // findings dropped because the queue was full
	Refused  int // findings Sentinel refused (kept out of the queue: a refusal won't change on retry)
	Accepted int // findings Sentinel accepted
}

// NewClient is an HTTPS client that never follows a redirect, so a finding can't be sent somewhere else.
func NewClient() *http.Client {
	return &http.Client{
		Timeout: 15 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
}

func CheckURL(raw string) error {
	u, err := url.Parse(raw)
	if err != nil {
		return err
	}
	if u.Scheme != "https" || u.Host == "" {
		return errors.New("Sentinel's address must be https://")
	}
	return nil
}

// Enqueue adds a finding unless it was already sent or is already waiting. When the queue is full, the oldest
// waiting finding is dropped and counted, so memory stays bounded however long Sentinel is away.
func (s *Sender) Enqueue(f Finding) error {
	if s.Sent.Has(f.ID) {
		return nil
	}
	for _, p := range s.queue {
		if p.id == f.ID {
			return nil
		}
	}
	body, err := f.Envelope(s.Org)
	if err != nil {
		return err
	}
	if len(s.queue) >= s.MaxQueue {
		s.queue = s.queue[1:]
		s.Dropped++
	}
	s.queue = append(s.queue, pending{id: f.ID, body: body})
	return nil
}

func (s *Sender) Waiting() int { return len(s.queue) }

// errRetry means Sentinel couldn't take the finding now (network, 5xx, 408, 429): try again later.
var errRetry = errors.New("sentinel unavailable")

func (s *Sender) post(ctx context.Context, p pending) (int, error) {
	ts := strconv.FormatInt(s.Now().Unix(), 10)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.URL, bytes.NewReader(p.body))
	if err != nil {
		return 0, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.IngestKey)
	req.Header.Set("X-Bridge-Timestamp", ts)
	req.Header.Set("X-Bridge-Id", p.id)
	req.Header.Set("X-Bridge-Signature", Sign(s.SignKey, ts, p.id, p.body))
	res, err := s.Client.Do(req)
	if err != nil {
		return 0, fmt.Errorf("%w: %v", errRetry, err)
	}
	defer res.Body.Close()
	if _, err := io.Copy(io.Discard, io.LimitReader(res.Body, 64*1024)); err != nil {
		return res.StatusCode, fmt.Errorf("%w: reading reply: %v", errRetry, err)
	}
	return res.StatusCode, nil
}

// Flush sends waiting findings in order until the queue is empty or Sentinel is unavailable (errRetry).
func (s *Sender) Flush(ctx context.Context) error {
	for len(s.queue) > 0 {
		p := s.queue[0]
		code, err := s.post(ctx, p)
		switch {
		case err != nil:
			return err
		case code >= 200 && code < 300:
			s.Sent.Add(p.id)
			s.Accepted++
		case code == http.StatusRequestTimeout || code == http.StatusTooManyRequests || code >= 500:
			return fmt.Errorf("%w: HTTP %d", errRetry, code)
		default: // 4xx: refused. Retrying the same bytes would be refused again.
			s.Refused++
		}
		s.queue = s.queue[1:]
	}
	return nil
}

// Backoff is the wait before try n (n from 1): 1s, 2s, 4s ... up to max, with up to 20% random extra so many
// bridges don't all retry in the same second.
func Backoff(n int, max time.Duration) time.Duration {
	d := time.Second
	for i := 1; i < n && d < max; i++ {
		d *= 2
	}
	if d > max {
		d = max
	}
	return d + time.Duration(rand.Int64N(int64(d)/5+1))
}

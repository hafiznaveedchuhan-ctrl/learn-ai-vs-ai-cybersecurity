package main

// A Wazuh 5 finding, as the indexer returns it from wazuh-findings-v5-*: one search hit, its _id and its
// _source. Log text inside a finding is untrusted: an attacker can put anything in a log line. So each hit is
// decoded into fixed types, every field the bridge forwards is checked, and a hit that doesn't fit is refused,
// never "fixed up". Go has no Zod: these checks mirror sentinel/src/schemas/wazuh.ts, and the two must agree.

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/netip"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	maxHitBytes = 64 * 1024 // a larger hit is refused (Sentinel takes at most 64 KB per alert)
	maxText     = 2000      // title, message
	maxName     = 120       // agent name
	maxList     = 20        // ATT&CK ids
)

var (
	reRuleID = regexp.MustCompile(`^(\d{1,7}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$`)
	reMitre  = regexp.MustCompile(`^T\d{4}(\.\d{3})?$`)
	reID     = regexp.MustCompile(`^[A-Za-z0-9._:-]{1,80}$`)
	reTime   = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:?\d{2})$`)
)

// Wazuh 5 rules carry a Sigma level (a word); older rules a number 0 to 15. Sentinel takes the number.
var levels = map[string]int{"informational": 3, "low": 5, "medium": 8, "high": 12, "critical": 15}

// level is a JSON number 0 to 15 or one of the Sigma words.
type level int

func (l *level) UnmarshalJSON(b []byte) error {
	var n int
	if err := json.Unmarshal(b, &n); err == nil {
		if n < 0 || n > 15 {
			return errors.New("level must be 0 to 15")
		}
		*l = level(n)
		return nil
	}
	var s string
	if err := json.Unmarshal(b, &s); err != nil {
		return errors.New("level must be a number or a word")
	}
	n, ok := levels[strings.ToLower(s)]
	if !ok {
		return fmt.Errorf("unknown level %q", s)
	}
	*l = level(n)
	return nil
}

type hit struct {
	ID     *string `json:"_id"`
	Source *struct {
		Timestamp *string `json:"@timestamp"`
		Message   *string `json:"message"`
		Host      *struct {
			Name *string  `json:"name"`
			IP   []string `json:"ip"`
		} `json:"host"`
		Wazuh *struct {
			Rule *struct {
				ID    *string `json:"id"`
				Title *string `json:"title"`
				Level *level  `json:"level"`
				Mitre *struct {
					Technique *struct {
						ID []string `json:"id"`
					} `json:"technique"`
					Subtechnique *struct {
						ID []string `json:"id"`
					} `json:"subtechnique"`
				} `json:"mitre"`
			} `json:"rule"`
			Agent *struct {
				Name *string `json:"name"`
			} `json:"agent"`
		} `json:"wazuh"`
	} `json:"_source"`
}

// Finding is what the bridge forwards: only the checked fields, in Sentinel's shape.
type Finding struct {
	ID        string
	Timestamp string
	RuleID    string
	Level     int
	Title     string
	Mitre     []string
	Agent     string
	AgentIP   string
	Message   string
}

var errRefused = errors.New("refused")

func refuse(format string, a ...any) error {
	return fmt.Errorf("%w: %s", errRefused, fmt.Sprintf(format, a...))
}

// safeText is true for non-blank, valid UTF-8 text with no control characters (except tab), within max characters.
func safeText(s string, max int) bool {
	if !utf8.ValidString(s) || utf8.RuneCountInString(s) > max || strings.TrimSpace(s) == "" {
		return false
	}
	for _, r := range s {
		if r != '\t' && (unicode.IsControl(r) || r == '\u2028' || r == '\u2029' || r == '\ufeff') {
			return false
		}
	}
	return true
}

// ParseHit decodes one search hit. It refuses a hit that is too large, isn't one JSON object, has a field of
// the wrong type, or has any forwarded field that is missing, too long or unsafe.
func ParseHit(raw []byte) (Finding, error) {
	var f Finding
	if len(raw) > maxHitBytes {
		return f, refuse("finding larger than %d bytes", maxHitBytes)
	}
	var h hit
	dec := json.NewDecoder(bytes.NewReader(raw))
	if err := dec.Decode(&h); err != nil {
		return f, refuse("not a Wazuh finding: %v", err)
	}
	if dec.More() {
		return f, refuse("more than one JSON value")
	}
	if h.ID == nil || !reID.MatchString(*h.ID) {
		return f, refuse("missing or bad _id")
	}
	s := h.Source
	if s == nil || s.Timestamp == nil || !reTime.MatchString(*s.Timestamp) {
		return f, refuse("missing or bad @timestamp")
	}
	if s.Wazuh == nil || s.Wazuh.Rule == nil {
		return f, refuse("missing wazuh.rule")
	}
	r := s.Wazuh.Rule
	switch {
	case r.ID == nil || !reRuleID.MatchString(*r.ID):
		return f, refuse("missing or bad wazuh.rule.id")
	case r.Level == nil:
		return f, refuse("missing wazuh.rule.level")
	case r.Title == nil || !safeText(*r.Title, maxText):
		return f, refuse("missing or unsafe wazuh.rule.title")
	}
	// The agent that saw it: wazuh.agent.name, or the host's name for findings the manager made itself.
	switch {
	case s.Wazuh.Agent != nil && s.Wazuh.Agent.Name != nil:
		f.Agent = *s.Wazuh.Agent.Name
	case s.Host != nil && s.Host.Name != nil:
		f.Agent = *s.Host.Name
	}
	if !safeText(f.Agent, maxName) {
		return f, refuse("missing or unsafe agent name")
	}
	if s.Host != nil && len(s.Host.IP) > 0 {
		if _, err := netip.ParseAddr(s.Host.IP[0]); err != nil {
			return f, refuse("bad host.ip")
		}
		f.AgentIP = s.Host.IP[0]
	}
	if r.Mitre != nil {
		var ids []string
		if r.Mitre.Technique != nil {
			ids = append(ids, r.Mitre.Technique.ID...)
		}
		if r.Mitre.Subtechnique != nil {
			ids = append(ids, r.Mitre.Subtechnique.ID...)
		}
		if len(ids) > maxList {
			return f, refuse("too many ATT&CK ids")
		}
		for _, id := range ids {
			if !reMitre.MatchString(id) {
				return f, refuse("bad ATT&CK id")
			}
		}
		f.Mitre = ids
	}
	if s.Message != nil {
		if !safeText(*s.Message, maxText) {
			return f, refuse("unsafe message")
		}
		f.Message = *s.Message
	}
	f.ID, f.Timestamp, f.RuleID, f.Level, f.Title = *h.ID, *s.Timestamp, *r.ID, int(*r.Level), *r.Title
	return f, nil
}

// Envelope builds the body Sentinel's /ingest takes (sentinel/src/schemas/envelope.ts, source "wazuh").
func (f Finding) Envelope(org string) ([]byte, error) {
	rule := map[string]any{"id": f.RuleID, "level": f.Level, "description": f.Title}
	if len(f.Mitre) > 0 {
		rule["mitre"] = map[string]any{"id": f.Mitre}
	}
	agent := map[string]any{"name": f.Agent}
	if f.AgentIP != "" {
		agent["ip"] = f.AgentIP
	}
	event := map[string]any{"timestamp": f.Timestamp, "rule": rule, "agent": agent}
	if f.Message != "" {
		event["full_log"] = f.Message
	}
	return json.Marshal(map[string]any{"org": org, "synthetic": true, "source": "wazuh", "event": event})
}

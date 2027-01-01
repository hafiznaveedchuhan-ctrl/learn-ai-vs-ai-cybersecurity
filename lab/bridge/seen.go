package main

// Seen remembers the ids of the last findings Sentinel accepted (a fixed number, oldest forgotten first), so a
// restart never sends one again as new.

type Seen struct {
	max   int
	order []string
	set   map[string]struct{}
}

func NewSeen(max int) *Seen { return &Seen{max: max, set: make(map[string]struct{})} }

func (s *Seen) Has(id string) bool { _, ok := s.set[id]; return ok }

func (s *Seen) Add(id string) {
	if s.Has(id) {
		return
	}
	if len(s.order) >= s.max {
		delete(s.set, s.order[0])
		s.order = s.order[1:]
	}
	s.order = append(s.order, id)
	s.set[id] = struct{}{}
}

func (s *Seen) IDs() []string { return append([]string(nil), s.order...) }

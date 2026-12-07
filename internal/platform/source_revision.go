package platform

import "time"

// SourceStamp identifies the file and its filesystem change time. Editors and
// copy tools can restore the last-write time after changing the contents.
type SourceStamp struct {
	Volume, FileID                uint64
	ChangeSeconds, ChangeFraction int64
	Size                          int64
}

// A recent write can share a filesystem clock tick with a later write. Only
// retain a digest taken after that ambiguity window has already passed.
func (s SourceStamp) Settled(at time.Time) bool {
	modified := time.Unix(s.ChangeSeconds, s.ChangeFraction)
	return s.ChangeSeconds > 0 && modified.Before(at.Add(-2*time.Second))
}

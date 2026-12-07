package platform

// SourceStamp identifies the file and its filesystem change time. Editors and
// copy tools can restore the last-write time after changing the contents.
type SourceStamp struct {
	Volume, FileID                uint64
	ChangeSeconds, ChangeFraction int64
	Size                          int64
}

package app

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
)

// Paths are in listing order. Include directory and file times so that external
// changes and sorting by modification time invalidate the client's copy.
func projectListingRevision(p *Project) string {
	h := sha256.New()
	var fields [16]byte
	writeName := func(name string) { h.Write([]byte(name)); h.Write([]byte{0}) }
	writeName(p.Root)
	for _, file := range p.Files {
		writeName(file.Path)
		writeName(file.Kind)
		binary.LittleEndian.PutUint64(fields[:8], uint64(file.Size))
		binary.LittleEndian.PutUint64(fields[8:], uint64(file.ModifiedAt.UnixNano()))
		h.Write(fields[:])
	}
	h.Write([]byte{0})
	for _, dir := range p.Directories {
		writeName(dir)
		binary.LittleEndian.PutUint64(fields[:8], uint64(p.DirectoryModifiedAt[dir].UnixNano()))
		h.Write(fields[:8])
	}
	return hex.EncodeToString(h.Sum(nil))
}

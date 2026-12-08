#!/bin/sh
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
version=$(node -p "require('./package.json').version")
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT HUP INT TERM
bundle="$tmp/local-tex-web-editor"
mkdir -p "$bundle" dist bin
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w -X main.version=$version" -o "$bundle/local-tex-web-editor" ./cmd/local-tex-editor
install -m 755 "$bundle/local-tex-web-editor" bin/local-tex-web-editor
install -m 755 packaging/linux/install-user.sh "$bundle/install-user.sh"
cp internal/branding/app-icon.svg README.md README.ja.md LICENSE web/dist/THIRD_PARTY_LICENSES.txt "$bundle/"
tar -C "$tmp" -czf "dist/local-tex-web-editor-$version-linux-x64.tar.gz" local-tex-web-editor

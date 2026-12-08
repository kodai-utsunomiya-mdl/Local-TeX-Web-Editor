#!/bin/sh
set -eu
base=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
bin="$HOME/.local/bin"
data="${XDG_DATA_HOME:-$HOME/.local/share}"
install -d "$bin" "$data/applications" "$data/icons/hicolor/scalable/apps"
install -m 755 "$base/local-tex-web-editor" "$bin/local-tex-web-editor"
install -m 644 "$base/app-icon.svg" "$data/icons/hicolor/scalable/apps/local-tex-web-editor.svg"
# The desktop file Exec field has its own quoting rules.
exe=$(printf '%s' "$bin/local-tex-web-editor" | sed 's/[\\"$`]/\\&/g;s/%/%%/g')
cat > "$data/applications/local-tex-web-editor.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Local TeX Web Editor
Exec="$exe" %u
Icon=local-tex-web-editor
Terminal=false
Categories=Office;TextEditor;
MimeType=x-scheme-handler/localtexeditor;
EOF
if command -v update-desktop-database >/dev/null 2>&1; then update-desktop-database "$data/applications"; fi
if command -v xdg-mime >/dev/null 2>&1; then xdg-mime default local-tex-web-editor.desktop x-scheme-handler/localtexeditor; fi
printf '%s\n' "$bin/local-tex-web-editor"

#!/usr/bin/env bash
set -euo pipefail

if [[ "$(uname -s)" != "Darwin" && "$(uname -s)" != "Linux" ]]; then
  echo "This installer supports macOS and Linux. Install the matching binary manually on this OS."
  exit 1
fi

command -v curl >/dev/null 2>&1 || { echo "curl is required"; exit 1; }
command -v bash >/dev/null 2>&1 || { echo "bash is required"; exit 1; }

install_dir="${GOOGLE_MAPS_SCRAPER_INSTALL_DIR:-$HOME/.local/bin}"
mkdir -p "$install_dir"
tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT

echo "Installing the official gosom/google-maps-scraper native binary..."
curl -fsSL https://raw.githubusercontent.com/gosom/google-maps-scraper/main/install.sh -o "$tmp_dir/install.sh"
bash "$tmp_dir/install.sh" --install-dir "$install_dir"

binary="$install_dir/google-maps-scraper"
if [[ ! -x "$binary" ]]; then
  echo "Installer finished, but expected executable was not found at: $binary"
  echo "Set GOOGLE_MAPS_SCRAPER_BIN to the installed executable path."
  exit 1
fi

echo
echo "Scraper installed: $binary"
echo "Installing/checking the Playwright browser runtime (first run may take a while)..."
PLAYWRIGHT_INSTALL_ONLY=1 "$binary"
echo
echo "Installation complete. Add this to apps/api/.env if PATH does not include $install_dir:"
echo "GOOGLE_MAPS_SCRAPER_BIN=$binary"
"$binary" --help >/dev/null
echo "CLI verification passed."

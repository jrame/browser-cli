#!/bin/sh
# Downloads, verifies and installs the latest browser release:
#   curl -fsSL https://raw.githubusercontent.com/jrame/browser-cli/main/get.sh | sh
# Installer options go after "sh -s --", for example --skip-browsers.
# BROWSER_CLI_VERSION=0.1.22-atml.5 selects a version.
set -eu

fail() {
    echo "browser: $1" >&2
    exit 1
}

# Everything runs from a function, so that a truncated download does nothing.
main() {
    case "$(uname -s)" in
        Linux) name=browser-linux ;;
        Darwin) name=browser-macos ;;
        *) fail 'use get.ps1 on Windows.' ;;
    esac
    for tool in node curl tar; do
        command -v "$tool" >/dev/null 2>&1 || fail "$tool is required$([ "$tool" = node ] && echo ' (Node.js 20 or newer)' || true)."
    done
    releases=https://github.com/jrame/browser-cli/releases
    if [ -n "${BROWSER_CLI_VERSION:-}" ]; then
        base="$releases/download/v${BROWSER_CLI_VERSION#v}"
    else
        base="$releases/latest/download"
    fi
    base="${BROWSER_CLI_DOWNLOAD_URL:-$base}"

    work=$(mktemp -d)
    trap 'rm -rf "$work"' EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    echo "Downloading $base/$name.tar.gz"
    if ! curl -fsSL -o "$work/$name.tar.gz" "$base/$name.tar.gz"; then
        [ "$name" != browser-macos ] || fail "the download failed. Some releases have no macOS archive: see $releases, or build from source."
        fail 'the download failed.'
    fi
    curl -fsSL -o "$work/$name.tar.gz.sha256" "$base/$name.tar.gz.sha256" || fail 'the checksum download failed.'
    if command -v sha256sum >/dev/null 2>&1; then
        (cd "$work" && sha256sum -c "$name.tar.gz.sha256" >/dev/null) || fail 'checksum mismatch.'
    else
        (cd "$work" && shasum -a 256 -c "$name.tar.gz.sha256" >/dev/null) || fail 'checksum mismatch.'
    fi
    tar -xzf "$work/$name.tar.gz" -C "$work"
    sh "$work/$name/install.sh" "$@"
}

main "$@"

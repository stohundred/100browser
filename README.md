# 100browser

A customizable web browser for Linux, powered by Electron and Chromium. Make the browser your own with distinct interface styles, animated backgrounds, per-site appearance controls, and built-in ad blocking.

## Features

- Five distinct browser layouts: Glass, Minimal, Retro, Winter, and Chrome Classic, with a familiar Chromium-inspired toolbar and optional classic new tab.
- 30 color palettes, 12 animated background styles, original vector artwork, seasonal decorations, and customizable new-tab shortcuts.
- Independent profiles, pinned and muted tabs, recently closed tabs (`Ctrl+Shift+T`), bookmarks, history, and session restoration.
- Built-in Ghostery ad blocking with EasyList and EasyPrivacy, optional filter updates, per-site controls, and additional YouTube ad filtering.
- Original, dark, and light website appearance modes, with per-site exceptions.
- Native find-in-page (`Ctrl+F`), per-site zoom, and local address suggestions.
- Download management with pause, resume, cancel, and record cleanup, plus multiple search engines.
- Linux desktop integration and a standalone application that does not require npm at runtime.

## Installation

### Arch Linux (AUR)

AUR registration is currently closed, so **100browser is not yet available in the AUR**. A tested Arch package recipe is included in [packaging/aur](packaging/aur/README.md). You can build and install it manually:

```bash
yay -S electron45-bin
git clone https://github.com/stohundred/100browser.git
cd 100browser/packaging/aur
makepkg -si
```

The Electron package provides the shared runtime; npm is only required to build 100browser.

### Build from source

Node.js and npm are required for development:

```bash
git clone https://github.com/stohundred/100browser.git
cd 100browser
npm ci
npm start
```

Run the tests:

```bash
npm test
```

### Standalone Linux build

```bash
npm run package -- "$HOME/.local/opt/100browser"
```

Launch `$HOME/.local/opt/100browser/100-browser`. The packaged directory includes a desktop entry and SVG icon for application launchers. Install the desktop entry in `~/.local/share/applications/` with an absolute launcher path in `Exec`, and the icon in `~/.local/share/icons/hicolor/scalable/apps/`.

## Release notes

[1.5.0](RELEASE-1.5.md) · [1.4.0](RELEASE-1.4.md) · [1.3.0](RELEASE-1.3.md) · [1.2.0](RELEASE-1.2.md) · [1.1.0](RELEASE-1.1.md)

## License and limitations

The original project code is licensed under the [ISC license](LICENSE). Third-party dependencies, fonts, and bundled filter lists retain their respective licenses; see [filter notices](filters/NOTICE.txt) and the font license files.

100browser is an independently developed Electron application, not a native Chromium fork. Ad blocking cannot guarantee the removal of every video advertisement or server-inserted ad. Website color conversion can vary by site.

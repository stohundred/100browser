# Manual Arch Linux package

These files build 100browser 1.5.0-1 using Arch's `makepkg`. **100browser is not published to the AUR yet.** The package's runtime dependency, `electron45-bin`, is available separately in the AUR and provides `electron45=45.8.3`. Install that provider first (or a versioned repository `electron45 >= 45.8.3` if one becomes available).

Use an AUR helper for the Electron dependency, for example:

```sh
yay -S electron45-bin
```

Then clone 100browser, review the PKGBUILD, and run makepkg as your normal user:

```sh
git clone https://github.com/stohundred/100browser.git
cd 100browser/packaging/aur
makepkg -si
```

Without an AUR helper, you can review and build the public [electron45-bin PKGBUILD](https://aur.archlinux.org/packages/electron45-bin) with makepkg separately before these steps. `makepkg -si` can install repository dependencies, but it cannot fetch AUR-only dependencies itself.

Run `100browser` or launch **100browser** from your desktop menu. The package installs the app under `/usr/share/100browser`, the launcher in `/usr/bin/100browser`, and the desktop entry and icons in the standard system paths. It does not set the default browser, remove a prior standalone bundle, or erase browser profiles. The packaged and standalone builds use the same profile directory. Close the already-running browser before switching installations. A pre-existing per-user desktop entry with the same name may take precedence over the system entry; use `/usr/bin/100browser` to launch the new package directly. npm is required for building only; a separately packaged Electron provides the runtime.

The source is pinned to commit `85cd102a411e4467dc1ea2efac9941ed2e6dbaf5` and verified by SHA-256. npm installs the lockfile-pinned production JavaScript dependencies with lifecycle scripts disabled. The build's `check()` runs the Node.js unit tests. The primary ISC license and third-party font, dependency and filter notices are installed with the package.

After changing PKGBUILD metadata, regenerate `.SRCINFO` with:

```sh
makepkg --printsrcinfo > .SRCINFO
```

## Validation for 1.5.0-1

The pinned public commit archive passed makepkg SHA-256 verification. Building
with makepkg 7.1.0 on Arch Linux passed all 22 unit tests. The extracted
`/usr/bin/100browser` launcher was also exercised using the exact Electron
45.8.3 executable in a disposable Wayland/Cage environment with a fresh
profile. Chrome Classic light/dark/system/custom palettes, UI scales
80/100/125%, real find, zoom, tab pinning, earlier styles, unchanged quick
links, and restart persistence passed. External guest RGB pixels were
unchanged across Classic light/dark and Glass at both 100% and 125% scale.
The standard profile name (`100 Browser`) was verified with isolated
HOME/XDG directories.

The runtime provider was not installed on the test machine: package building
used `makepkg --nodeps --cleanbuild --log` (no sudo), with the exact separately
extracted Electron runtime substituted only for launch verification. No
clean-chroot build, actual system installation, or AUR publication was
performed. Normal users should follow the dependency installation instructions
above and run makepkg without `--nodeps`.

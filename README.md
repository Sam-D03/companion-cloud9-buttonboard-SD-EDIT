# Cloud9 Button Board (SD Edit)

Companion **5.1+** surface integration for the Cloud9 / Symphony 24-button
board (USB `2C82:012D`, model 0301).

Forked from [RoseOO/companion-cloud9-buttonboard](https://github.com/RoseOO/companion-cloud9-buttonboard).

All 32 physical keys are assignable in Companion’s Buttons tab. The 24 LCD
keys show Companion button text and colour. The eight side keys support the
same native press, hold and release actions.

Companion pushes the button **text** and **background colour**; the module
wraps the text to the board's 4 lines × 8 characters and sends the button
packet. Input reports are translated back to Companion `keyDown`/`keyUp`
events. The board's corner page indicator is updated from the Companion page
number, and brightness maps to the LCD backlight.

> The board is text-only. Companion's button images are not used (there is no
> bitmap command); the button name/text and colour are what appear on the keys.

## Files

| file | purpose |
|------|---------|
| `main.js` | SurfacePlugin / SurfaceInstance implementation |
| `protocol.js` | packet builders, colour conversion, index mapping, text wrap |
| `companion/manifest.json` | surface module manifest (`usbIds`, runtime API 1.4.0) |
| `build-config.cjs` | packaging config (includes `node-hid` prebuilds) |
| `test_standalone.js` | opens the board with node-hid and paints a test label |
| `validate.js` | validates the layout and manifest against `@companion-surface/base` |
| `LICENSE` | MIT |

## Quick test without Companion

```powershell
cd companion-cloud9-buttonboard-SD-EDIT
npm install
node validate.js
node test_standalone.js
```

`test_standalone.js` puts `HELLO / FROM / NODE / HID` on key 1 and prints the
Companion control id for each key you press for 20 seconds.

## Installing into Companion 5.1

### Option A — dev folder (recommended while developing)

1. In `%APPDATA%\companion\config.json` set:
   ```json
   "enable_developer": true,
   "dev_modules_path": "C:\\path\\to\\companion-dev"
   ```
2. Create `companion-dev` and put (or junction/symlink) this folder inside it:
   ```
   companion-dev\cloud9-buttonboard\
     companion\manifest.json
     main.js
     protocol.js
     node_modules\...
     package.json
   ```
3. Restart Companion.
4. Open **Surfaces → Add Surface Integration → Cloud9 Button Board**.

### Option B — installed surface folder

Copy the whole module folder (including `node_modules`) to:

```
%APPDATA%\companion\surfaces\cloud9-buttonboard
```

then restart Companion and add the surface integration. Companion's surface
folder README warns it is for installed modules; this is fine for a local
prototype, but use the module build/packaging tooling for distribution.

### Option C — import a built package

Build the `cloud9-buttonboard-<version>.tgz` below. In Companion, open
**Modules → Import module package** and select the file. Then enable
**Cloud9 Button Board** on the Surfaces page.

The package is a tar.gz archive built with Companion's official surface
packager and includes the `node-hid` prebuilt binaries for Windows, macOS and
Linux (x64/arm64). No `npm install` or internet access is needed on the target
machine.

## Building the release package

```powershell
npm install
npm run build
```

This writes `cloud9-buttonboard-<version>.tgz` in the repository root. The
version comes from `package.json`; the module id and entrypoint come from
`companion/manifest.json`. `build-config.cjs` tells the packager to include the
`node-hid` prebuilds.

To sanity-check the manifest and layout before packaging:

```powershell
npx companion-surface-check
npm run validate
```

## Mapping

Open **Buttons** in Companion and assign controls on the page you want the
surface to use. With the surface offset at zero, `n` is its current page
number and the row and column are zero-based.

| Physical row | Left key | LCD keys, left to right | Right key |
|--------------|----------|-------------------------|-----------|
| 1 | `n/0/0` | `n/0/1` to `n/0/12` | `n/0/13` |
| 2 | `n/1/0` | `n/1/1` to `n/1/12` | `n/1/13` |
| 3 | `n/2/0` | | `n/2/13` |
| 4 | `n/3/0` | | `n/3/13` |

The grid needs at least **14 columns × 4 rows**. Use Companion’s **Resize grid
to fit** prompt or change the grid size under **Settings → Button Grid**.

Assign Companion’s native page buttons in the same grid if you want side
keys for page navigation. The module has no custom surface settings.
Brightness and other standard Companion surface controls are available.

### Moving existing bindings from 0.2.x

On each existing page, move the two rows of LCD bindings one column to the
right, starting at the rightmost key. For example, move `n/0/11` to
`n/0/12` before moving `n/0/10` to `n/0/11`. Recreate any former
side-key assignments in columns 0 and 13.

## Rendering notes

- Text is wrapped to 4 lines × 8 characters; longer text is truncated.
- Unicode punctuation is normalised to displayable characters: em/en dash →
  `-`, curly quotes → `'`/`"`, ellipsis → `...`, bullet → `*`, arrows → `->`
  etc. Unsupported glyphs become `?`.
- The LCD text is left-aligned. Unassigned LCD keys show their
  `page/row/column` in grey on black.
- **Pressed buttons** get a yellow border locally while held.
- **Companion error state**: Companion's surface API does not expose the
  connection/button error flag, but it draws a red error triangle into the
  rendered button image. The module requests a 32×32 bitmap and samples the
  top-right area for that red icon, then mirrors it as a red border.
- On a page change all 24 keys are reset to their page placeholders first, so
  stale labels from the previous page do not persist.
- `setBrightness(percent)` → `0x53` LCD packet, brightness `0..255`.
- `blank()` clears all 24 keys but **keeps the backlight on** (Companion calls
  it after `setBrightness`, so turning the light off here would blank the keys).

## Surface lock / PIN code

The surface registers a Companion **single-page pincode map**, so Companion's
"lock surface" feature works without any custom lock handling in the module.
When locked, Companion blanks the board and draws its own keypad on the **left
bank** only:

- **1–5** on the top row, columns 1–5 (`0/1` … `0/5`)
- **6–0** on the bottom row, columns 1–5 (`1/1` … `1/5`)
- the PIN entry / `Lockout` display at the bottom-right of the bank (`1/6`)
- `LOCKED` on the top-right key of the bank (`0/6`)

Digit keys use a dark background (`#141a20`).

Press the matching keys to enter the PIN; Companion submits it automatically
once the expected number of digits is entered. The module does not need to know
the PIN.

The PIN entry display shows `*` characters.

## Packaging for distribution

`npm pack` does not include `node_modules`, and `node-hid` ships a native
prebuild (`node_modules/node-hid/prebuilds/HID-win32-x64/node-napi-v4.node`).
Use Companion's module build/packaging workflow (or ship the folder with
`node_modules`) so the native prebuild is included in the offline bundle.

## Known limitations

- A control with no text and a black background shows the address placeholder.
  Add text or a colour when you want a visible label or state on the LCD.
- **Text colour is not exposed by the public API.** The surface draw props
  contain only the background `color`, text, and rendered image; Companion's
  HTTP API has only style *setters* (no getter for button style). The board
  therefore chooses black or white text from the background brightness instead
  of mirroring a per-button text colour.
- **Error border is inferred.** Companion does not expose the connection/button
  error flag to surface modules; the red border is derived from the rendered
  red error icon in the 32×32 bitmap. If no icon is rendered, no red border.
- **Text-only display.** No arbitrary images. An ASCII approximation of icons
  was tried and removed because it was unreadable and affected empty buttons.

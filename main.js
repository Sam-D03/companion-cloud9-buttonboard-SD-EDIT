// Bitfocus Companion surface module for the Cloud9 / Symphony 24-button board.
//
// Companion 5.1 surface API v1.4.0. The device is a single vendor HID
// collection (usage page 0xFF00) with 65-byte reports:
//
//   [0x00][command + payload][0xFF padding to 64 bytes]
//
import { HID } from 'node-hid'

import {
  VID,
  PID,
  buttonPacket,
  lcdPacket,
  toUsbReport,
  normalizeInput,
  statusRequest,
  hexTo565,
  luma565,
  controlIdForBit,
  boxForControlId,
  wrapText,
  alignTextLines,
  buildLayout,
  CMD,
} from './protocol.js'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function imageHasErrorIcon(image, w = 32, h = 32) {
  if (!image || image.length < w * h * 3) return false
  // Companion draws its error as a red triangle in the top-right corner.
  let red = 0
  const x0 = Math.floor(w * 0.5)
  const y1 = Math.ceil(h * 0.55)
  for (let y = 0; y < y1; y++) {
    for (let x = x0; x < w; x++) {
      const i = (y * w + x) * 3
      const r = image[i]
      const g = image[i + 1]
      const b = image[i + 2]
      if (r > 140 && g < 110 && b < 110) red++
    }
  }
  return red >= 3
}

const LAYOUT = buildLayout()
const LOCK_BACKGROUND = hexTo565('#141a20')

// Companion's lock screen (pincode) draws the digits itself and routes presses
// on these controls to pincode entry, so no custom entry logic is needed.
// Keep the whole lock UI on the left bank: 1-5 on the top row, 6-0 on the
// bottom row, and the asterisk / "Lockout" display at the bottom-right of the
// bank (1/6).
const PINCODE_MAP = {
  type: 'single-page',
  pincode: '1/6',
  0: '1/5',
  1: '0/1',
  2: '0/2',
  3: '0/3',
  4: '0/4',
  5: '0/5',
  6: '1/1',
  7: '1/2',
  8: '1/3',
  9: '1/4',
}

class Cloud9Surface {
  constructor(surfaceId, pluginInfo, context) {
    this.surfaceId = surfaceId
    this.productName = pluginInfo.product || 'Cloud9 Button Board (0301)'
    this._info = pluginInfo
    this._context = context
    this._hid = null
    this._closed = false
    this._brightness = 200
    this._page = 1
    this._lastMap = 0
    this._pressed = new Set()
    this._lastDraw = new Map()
    this._pending = new Map()
    this._draining = false
    this._lockLabelShown = false
  }

  // -------------------------------------------------------------- lifecycle
  async init() {
    this._hid = new HID(this._info.path)
    this._hid.on('data', (data) => this._onData(data))
    this._hid.on('error', (err) => {
      if (!this._closed) this._context.disconnect(err instanceof Error ? err : new Error(String(err)))
    })

    // Turn on the backlight and request firmware/status.
    await this._write(lcdPacket({ enable: true, brightness: this._brightness, page: this._page }))
    await this._write(statusRequest())
  }

  async ready() {}

  async close() {
    try {
      await this._blankNow(true)
    } catch {
      // ignore
    }
    this._closed = true
    try {
      this._hid?.close()
    } catch {
      // ignore
    }
    this._hid = null
  }

  // ---------------------------------------------------------------- output
  async setBrightness(percent) {
    this._brightness = Math.max(0, Math.min(255, Math.round(percent * 2.55)))
    await this._write(
      lcdPacket({
        enable: this._brightness > 0,
        brightness: this._brightness,
        page: this._page,
      }),
    )
  }

  async blank() {
    // Companion calls blank() after setBrightness(); clearing must not turn the
    // backlight off or the following draws are invisible.
    await this._blankNow(false)
  }

  // Companion only calls this when a pincode map is registered. On unlock it
  // redraws the page; reset first so digits from the lock screen do not linger
  // on controls Companion does not redraw.
  showLockedStatus(locked) {
    this._pressed.clear()
    this._lockLabelShown = false
    if (!locked) this._resetPage(this._page)
  }

  async _blankNow(turnOff) {
    for (let box = 0; box < 24; box++) {
      await this._write(
        buttonPacket({
          index: box,
          lines: ['', '', '', ''],
          textOn: 0x0000,
          textOff: 0x0000,
          bkgOn: 0x0000,
          bkgOff: 0x0000,
          borderOn: 0x0000,
          borderOff: 0x0000,
        }),
      )
    }
    await this._write(
      lcdPacket({
        enable: !turnOff,
        brightness: turnOff ? 0 : this._brightness,
        page: this._page,
      }),
    )
  }

  async draw(signal, drawProps) {
    if (signal?.aborted || this._closed) return
    if (drawProps.pageNumber && drawProps.pageNumber !== this._page) {
      this._page = drawProps.pageNumber
      this._resetPage(this._page)
      this._enqueue('page', () =>
        this._write(lcdPacket({ enable: true, brightness: this._brightness, page: this._page })),
      )
    }

    const box = boxForControlId(drawProps.controlId)
    if (box === null) return // side key has no LCD; it is input-only

    const [rowS, colS] = String(drawProps.controlId).split('/')
    const color = drawProps.color || '#000000'
    const isBlank = !drawProps.text && /^#?0{6}$/i.test(color)
    let bg
    let fg
    let lines
    if (isBlank) {
      // Unassigned button: show Companion's page/row/column on black.
      const page = drawProps.pageNumber ?? this._page ?? 1
      bg = 0x0000
      fg = 0x8410
      lines = [`${page}/${rowS}/${colS}`, '', '', '']
    } else {
      // Assigned/edited button: keep the colour even if it has no text
      // (Companion often sends feedback colour changes with empty text).
      bg = hexTo565(color)
      fg = luma565(bg) > 140 ? 0x0000 : 0xffff
      lines = drawProps.text ? wrapText(drawProps.text, 8, 4) : ['', '', '', '']
    }
    this._lastDraw.set(drawProps.controlId, {
      box,
      lines,
      fg,
      bg,
      placeholder: isBlank,
      locked: this._context.isLocked,
      error: imageHasErrorIcon(drawProps.image),
    })

    // The lock screen leaves the top-right key of the left bank free, so use
    // it to show that the surface is locked. Queue it alongside the first
    // pincode draw, after Companion's blank() for the lock screen has run.
    if (this._context.isLocked && drawProps.text && !this._lockLabelShown) {
      this._lockLabelShown = true
      const labelId = '0/6'
      const labelBox = boxForControlId(labelId)
      if (labelBox !== null) {
        this._lastDraw.set(labelId, {
          box: labelBox,
          lines: ['LOCKED', '', '', ''],
          fg: 0xffff,
          bg: 0x0000,
          placeholder: false,
          locked: true,
          error: false,
        })
        this._enqueue(labelId, () => this._renderNow(labelId))
      }
    }

    this._enqueue(drawProps.controlId, () => this._renderNow(drawProps.controlId))
  }

  _renderNow(controlId) {
    const state = this._lastDraw.get(controlId)
    if (!state) return
    // Use a dark background for Companion's PIN digits.
    let fg = state.fg
    let bg = state.bg
    if (state.locked && !state.placeholder) {
      bg = LOCK_BACKGROUND
      fg = 0xffff
    }
    const border = this._pressed.has(controlId)
      ? 0xffe0 // yellow while held
      : state.error
        ? 0xf800 // Companion error state
        : bg
    return this._write(
      buttonPacket({
        index: state.box,
        lines: alignTextLines(state.lines),
        textOn: fg,
        textOff: fg,
        bkgOn: bg,
        bkgOff: bg,
        borderOn: border,
        borderOff: border,
      }),
    )
  }

  _resetPage(page) {
    // Companion may not redraw empty controls on a page change, so clear all
    // 24 centre keys to their page/row/column placeholder first.
    for (const id of Object.keys(LAYOUT.controls)) {
      const box = boxForControlId(id)
      if (box === null) continue
      this._lastDraw.set(id, {
        box,
        lines: [`${page}/${id}`, '', '', ''],
        fg: 0x8410,
        bg: 0x0000,
        placeholder: true,
        locked: false,
        error: false,
      })
      this._enqueue(id, () => this._renderNow(id))
    }
  }

  // ---------------------------------------------------------------- input
  _onData(data) {
    if (this._closed) return
    const d = normalizeInput(data)
    if (!d.length || d[0] !== CMD.EVENT || d.length < 8) return

    const map = d.readUInt32LE(4)
    const changed = (map ^ this._lastMap) >>> 0
    this._lastMap = map >>> 0
    if (!changed) return

    for (let bit = 0; bit < 32; bit++) {
      if (!(changed & (1 << bit))) continue
      const id = controlIdForBit(bit)
      const down = (map & (1 << bit)) !== 0

      if (boxForControlId(id) !== null) {
        if (down) this._pressed.add(id)
        else this._pressed.delete(id)
        this._enqueue(id, () => this._renderNow(id))
      }

      if (down) this._context.keyDownById(id)
      else this._context.keyUpById(id)
    }
  }

  // ---------------------------------------------------------------- wire
  async _write(payload) {
    if (!this._hid || this._closed) return
    try {
      this._hid.write(toUsbReport(payload))
    } catch (err) {
      console.error('Cloud9 button board write failed:', err)
      throw err
    }
  }

  _enqueue(key, fn) {
    this._pending.set(key, fn)
    if (!this._draining) {
      this._draining = true
      this._drain().catch(() => {
        this._draining = false
      })
    }
  }

  async _drain() {
    while (this._pending.size && !this._closed) {
      const [key, fn] = this._pending.entries().next().value
      this._pending.delete(key)
      try {
        await fn()
      } catch (err) {
        if (!this._closed) this._context.disconnect(err instanceof Error ? err : new Error(String(err)))
        break
      }
      // The board's HID parser is not fast; keep writes spaced out.
      await sleep(8)
    }
    this._draining = false
  }
}

const plugin = {
  async init() {},
  async destroy() {},

  checkSupportsHidDevice(device) {
    if (device.vendorId !== VID || device.productId !== PID) return null
    if (device.usagePage !== undefined && device.usagePage !== 0xff00) return null
    return {
      surfaceId: `cloud9-buttonboard:${device.serialNumber || device.path}`,
      surfaceIdIsNotUnique: false,
      description: device.product || 'Cloud9 Button Board (0301)',
      pluginInfo: {
        path: device.path,
        product: device.product,
        productId: device.productId,
      },
    }
  },

  async openSurface(surfaceId, pluginInfo, context) {
    return {
      surface: new Cloud9Surface(surfaceId, pluginInfo, context),
      registerProps: {
        brightness: true,
        surfaceLayout: LAYOUT,
        pincodeMap: PINCODE_MAP,
        configFields: null,
        location: null,
      },
    }
  },
}

export default plugin

// Validate the surface layout and manifest against the Companion 5.1 API.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { validateSurfaceLayout, validateSurfaceManifest } from '@companion-surface/base'
import plugin from './main.js'
import { boxForControlId, CMD, toUsbReport } from './protocol.js'

const events = []
const { surface, registerProps } = await plugin.openSurface('test', {}, {
  isLocked: false,
  keyDownById: (id) => events.push(['down', id]),
  keyUpById: (id) => events.push(['up', id]),
})
const layout = registerProps.surfaceLayout
validateSurfaceLayout(layout)
assert.equal(registerProps.configFields, null)
assert.equal(registerProps.transferVariables, undefined)
assert.equal(registerProps.canChangePage, undefined)

// The 32 bits in a HID report, in wire order.
const expectedIds = [
  '0/13', '1/13', '2/13', '3/13',
  '0/12', '0/6', '1/12', '1/6',
  '0/11', '0/5', '1/11', '1/5',
  '0/10', '0/4', '1/10', '1/4',
  '0/9', '0/3', '1/9', '1/3',
  '0/8', '0/2', '1/8', '1/2',
  '0/7', '0/1', '1/7', '1/1',
  '0/0', '1/0', '2/0', '3/0',
]
assert.deepEqual(new Set(Object.keys(layout.controls)), new Set(expectedIds))
for (const id of expectedIds) {
  const [row, column] = id.split('/').map(Number)
  const isSideKey = column === 0 || column === 13
  assert.deepEqual(layout.controls[id], isSideKey ? { row, column, stylePreset: 'inputOnly' } : { row, column })
  const expectedBox = isSideKey ? null : row * 6 + (column > 6 ? 12 : 0) + (column - 1) % 6
  assert.equal(boxForControlId(id), expectedBox, id)
}
assert.deepEqual(registerProps.pincodeMap, {
  type: 'single-page', pincode: '1/6',
  0: '1/5', 1: '0/1', 2: '0/2', 3: '0/3', 4: '0/4', 5: '0/5',
  6: '1/1', 7: '1/2', 8: '1/3', 9: '1/4',
})

const report = Buffer.alloc(8)
report[0] = CMD.EVENT
function sendKeys(bits) {
  report.writeUInt32LE(bits >>> 0, 4)
  surface._onData(toUsbReport(report))
}
sendKeys(0xffffffff)
sendKeys(0xffffffff)
sendKeys(0)
assert.deepEqual(events, [
  ...expectedIds.map((id) => ['down', id]),
  ...expectedIds.map((id) => ['up', id]),
])
await surface.close()
console.log('layout and HID events ok: 32 controls')

const manifest = JSON.parse(
  fs.readFileSync(new URL('./companion/manifest.json', import.meta.url), 'utf8'),
)
validateSurfaceManifest(manifest, true)
console.log('manifest ok:', manifest.id, 'api', manifest.runtime.apiVersion,
            'usbIds', JSON.stringify(manifest.usbIds))

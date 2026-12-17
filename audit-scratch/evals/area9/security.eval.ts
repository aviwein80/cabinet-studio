/**
 * Audit Area 9: the Electron bridge and the plugin file access, checked without running Electron.
 * - electron/pluginIo.ts is plain Node code: its grant check is exercised on a real temp folder.
 * - electron/main.ts imports 'electron', so its settings are read from the source text.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { grantedPath, nodePluginIO, pluginIpc } from '../../../electron/pluginIo'
import { hostAllowed, normPath } from '../../../src/cam/plugin/access'
import { PLUGIN_MEMORY_LIMIT, PLUGIN_TIME_LIMIT_MS, PLUGIN_WAIT_LIMIT_MS } from '../../../src/cam/plugin/host'
import { DEFAULT_FEATURES } from '../../../src/core/features'
import { defaultAppData } from '../../../src/core/defaults'

const root = path.resolve(import.meta.dirname, '..', '..', '..')
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8')

let tmp = ''
let granted = ''
let outside = ''
beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'audit-plugin-')))
  granted = path.join(tmp, 'granted')
  outside = path.join(tmp, 'outside')
  fs.mkdirSync(granted)
  fs.mkdirSync(outside)
  fs.mkdirSync(path.join(tmp, 'granted-evil'))
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret')
  fs.writeFileSync(path.join(granted, 'ok.txt'), 'ok')
  fs.symlinkSync(outside, path.join(granted, 'link-out'))
  fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(granted, 'link-file'))
})
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

describe('Area 9: plugin file access on the desktop (electron/pluginIo.ts)', () => {
  const g = () => ({ read: [granted], write: [granted], net: ['api.example.com'] })

  it('E9-02 reads inside the granted folder; refuses ".." climbs, a sibling folder with the same prefix, relative paths and NUL', () => {
    expect(nodePluginIO(g()).readText(path.join(granted, 'ok.txt'))).toBe('ok')
    for (const p of [path.join(granted, '..', 'outside', 'secret.txt'), path.join(tmp, 'granted-evil', 'x.txt'), 'ok.txt', `${granted}/ok.txt\0.png`, path.join(outside, 'secret.txt'), '/etc/passwd'])
      expect(() => grantedPath(g(), p, 'read'), p).toThrow(/not granted/)
  })

  it('E9-03 a link inside the granted folder cannot lead out of it (read, write through a linked folder, list)', () => {
    expect(() => nodePluginIO(g()).readText(path.join(granted, 'link-file'))).toThrow(/not granted/)
    expect(() => nodePluginIO(g()).readText(path.join(granted, 'link-out', 'secret.txt'))).toThrow(/not granted/)
    expect(() => nodePluginIO(g()).writeText(path.join(granted, 'link-out', 'new.txt'), 'x')).toThrow(/not granted/)
    expect(() => nodePluginIO(g()).list(path.join(granted, 'link-out'))).toThrow(/not granted/)
    expect(fs.existsSync(path.join(outside, 'new.txt'))).toBe(false)
  })

  it('E9-04 a read-only grant does not allow writing', () => {
    expect(() => grantedPath({ read: [granted] }, path.join(granted, 'a.txt'), 'write')).toThrow(/not granted/)
  })

  it('E9-05 network: https to the exact granted host only (no http, no user:password@, no other port, no look-alike host)', () => {
    const gr = g()
    expect(hostAllowed(gr, 'https://api.example.com/v1')).toBe(true)
    for (const u of ['http://api.example.com/', 'https://user:pw@api.example.com/', 'https://api.example.com:8443/', 'https://api.example.com.evil.test/', 'https://evil.test/?api.example.com', 'file:///etc/passwd', 'not a url']) expect(hostAllowed(gr, u), u).toBe(false)
    expect(normPath('C:\\Jobs\\..\\..\\Windows')).toBeNull()
    expect(normPath('//server/share/../../x')).toBeNull()
  })

  it('E9-06 the main process checks a plugin request against the grants the shop stored, not against grants sent with the request', async () => {
    // What a page that has been taken over could send through window.cabinetStudio.pluginWrite(path, text, grants):
    // the grants are an argument of the call, so it grants itself the folder. electron/main.ts passes them straight on.
    const target = path.join(outside, 'written-with-self-made-grants.txt')
    let wrote = false
    try {
      await pluginIpc.write(target, 'x', { write: [outside] })
      wrote = fs.existsSync(target)
    } catch {
      wrote = false
    }
    const main = read('electron/main.ts')
    const passesCallerGrants = /ipcMain\.handle\('plugin:write', \(_e, p: string, text: string, grants\) => pluginIpc\.write\(p, text, grants\)\)/.test(main)
    expect(wrote && passesCallerGrants, 'plugin:write accepted a folder the caller granted itself').toBe(false)
  })
})

describe('Area 9: Electron window and bridge settings (read from electron/main.ts, vite.config.ts)', () => {
  const main = read('electron/main.ts')
  const preload = read('electron/preload.ts')

  it('E9-07 the window is isolated: contextIsolation on, nodeIntegration off, sandbox on, new windows denied', () => {
    expect(main).toMatch(/contextIsolation:\s*true/)
    expect(main).toMatch(/nodeIntegration:\s*false/)
    expect(main).toMatch(/sandbox:\s*true/)
    expect(main).toMatch(/setWindowOpenHandler\([\s\S]*?action:\s*'deny'/)
    expect(main).not.toMatch(/webSecurity:\s*false|allowRunningInsecureContent:\s*true/)
    expect(preload).not.toMatch(/exposeInMainWorld\([^)]*ipcRenderer\s*[,)]/) // the raw ipcRenderer is not handed to the page
  })

  it('E9-08 the production page has a Content-Security-Policy without unsafe-eval or remote scripts', () => {
    const vite = read('vite.config.ts')
    const csp = /const CSP = "([^"]+)"/.exec(vite)?.[1] ?? ''
    expect(csp).toContain("default-src 'self'")
    expect(csp).toMatch(/script-src 'self' 'wasm-unsafe-eval'(;|$)/)
    expect(csp).not.toMatch(/script-src[^;]*('unsafe-inline'|'unsafe-eval'|https?:)/)
  })

  it('E9-09 the page cannot be sent to another address (a will-navigate guard) and shell.openPath takes only paths the app made', () => {
    expect(main, 'no will-navigate handler').toMatch(/will-navigate/)
    // shell:open hands any text from the page to the operating system's "open this" (which runs programs)
    expect(main, 'shell:open opens whatever path the page sends').not.toMatch(/ipcMain\.handle\('shell:open', \(_e, p: string\) => shell\.openPath\(p\)\)/)
  })

  it('E9-10 the window title is the product name (index.html still says "tmp-scaffold")', () => {
    expect(/<title>([^<]*)<\/title>/.exec(read('index.html'))?.[1]).toMatch(/Cabinet Studio/)
  })

  it('E9-11 fixed limits: plugin hard limit 90 s, sandbox 5 s / 64 MB / 60 s waits; every machine-output switch off by default', () => {
    expect(read('src/app/plugins.ts')).toMatch(/const HARD_LIMIT_MS = 90_000\b/)
    expect(PLUGIN_TIME_LIMIT_MS).toBe(5000)
    expect(PLUGIN_MEMORY_LIMIT).toBe(64 * 1024 * 1024)
    expect(PLUGIN_WAIT_LIMIT_MS).toBe(60_000)
    const off = ['camMprOutput', 'cam3dMprOutput', 'cam25dMprOutput', 'nestSharedOutput', 'nestBridgeOutput', 'nestFlipOutput', 'batchMachinesOutput', 'scriptPostOutput', 'editedProgramOutput', 'rotaryPostOutput', 'positionalPostOutput', 'multiAxisPostOutput'] as const
    for (const k of off) expect(DEFAULT_FEATURES[k], k).toBe(false)
    expect(defaultAppData().settings.features ?? {}).not.toMatchObject({ camMprOutput: true })
  })

  it('E9-12 API keys are not part of the shop data (so backups, exports and the library bundle never carry them)', () => {
    const d = defaultAppData()
    const text = JSON.stringify(d).toLowerCase()
    expect(text).not.toMatch(/"(api)?key"\s*:/)
    expect(read('electron/aiKeys.ts')).toMatch(/safeStorage\.encryptString/)
    expect(read('electron/aiKeys.ts')).toMatch(/'secrets'|"secrets"/) // a folder outside data/, which is what backups copy
  })
})

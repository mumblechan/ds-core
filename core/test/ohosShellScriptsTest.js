const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

function makeBaseDir (label) {
  const dir = path.join(os.tmpdir(), `ds-ohos-${label}-${Date.now()}-${Math.random().toString(16).slice(2)}`)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

describe('ohos shell scripts', () => {
  let baseDir
  let backupOhos
  let backupBase

  beforeEach(() => {
    backupOhos = process.env.DEV_SIDECAR_OHOS
    backupBase = process.env.DEV_SIDECAR_USER_BASE_PATH
    baseDir = makeBaseDir('scripts')
    process.env.DEV_SIDECAR_OHOS = '1'
    process.env.DEV_SIDECAR_USER_BASE_PATH = baseDir
  })

  afterEach(() => {
    if (backupOhos == null) {
      delete process.env.DEV_SIDECAR_OHOS
    } else {
      process.env.DEV_SIDECAR_OHOS = backupOhos
    }
    if (backupBase == null) {
      delete process.env.DEV_SIDECAR_USER_BASE_PATH
    } else {
      process.env.DEV_SIDECAR_USER_BASE_PATH = backupBase
    }
    fs.rmSync(baseDir, { recursive: true, force: true })
  })

  it('setSystemProxy ohos: writes proxy.env and reports manual config', async () => {
    const setSystemProxy = require('../src/shell/scripts/set-system-proxy/index.js')
    const ret = await setSystemProxy({ ip: '127.0.0.1', port: 31181, setEnv: true })
    assert.strictEqual(ret.manual, true)
    assert.strictEqual(ret.ip, '127.0.0.1')
    assert.strictEqual(ret.port, 31181)
    const envFile = path.join(baseDir, 'proxy.env')
    assert.strictEqual(fs.existsSync(envFile), true)
    const content = fs.readFileSync(envFile, 'utf8')
    assert.match(content, /export HTTPS_PROXY="http:\/\/127\.0\.0\.1:31181"/)

    const closed = await setSystemProxy({})
    assert.strictEqual(closed.manual, true)
    assert.strictEqual(closed.cleared, true)
    assert.strictEqual(fs.existsSync(envFile), false)
  })

  it('setupCa ohos: exports cert and throws when missing', async () => {
    const setupCa = require('../src/shell/scripts/setup-ca.js')
    const certSrc = path.join(baseDir, 'src-ca.crt')
    fs.writeFileSync(certSrc, '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n')
    const result = await setupCa({ certPath: certSrc })
    assert.strictEqual(result.method, 'ohos:export')
    assert.strictEqual(fs.existsSync(result.certPath), true)
    assert.strictEqual(fs.readFileSync(result.certPath, 'utf8'), fs.readFileSync(certSrc, 'utf8'))
    await assert.rejects(() => setupCa({ certPath: path.join(baseDir, 'missing.crt') }), /不存在/)
  })

  it('setupCa ohos: prefers user-visible download dir when available', async () => {
    const setupCa = require('../src/shell/scripts/setup-ca.js')
    const certSrc = path.join(baseDir, 'src-ca2.crt')
    fs.writeFileSync(certSrc, 'CERT-FOR-DOWNLOAD')
    const downloadDir = path.join(baseDir, 'Download')
    const backupDownload = process.env.DEV_SIDECAR_DOWNLOAD_DIR
    process.env.DEV_SIDECAR_DOWNLOAD_DIR = downloadDir
    try {
      const result = await setupCa({ certPath: certSrc })
      assert.strictEqual(result.certPath, path.join(downloadDir, 'dev-sidecar.ca.crt'))
      assert.strictEqual(fs.existsSync(result.certPath), true)
      assert.strictEqual(fs.readFileSync(result.certPath, 'utf8'), 'CERT-FOR-DOWNLOAD')
    } finally {
      if (backupDownload == null) delete process.env.DEV_SIDECAR_DOWNLOAD_DIR
      else process.env.DEV_SIDECAR_DOWNLOAD_DIR = backupDownload
    }
  })

  it('setSystemEnv ohos: writes ohos-env.sh and injects process env', async () => {
    const setSystemEnv = require('../src/shell/scripts/set-system-env.js')
    const prev = process.env.HTTP_PROXY
    try {
      const ret = await setSystemEnv({ list: [{ key: 'HTTP_PROXY', value: 'http://127.0.0.1:31181' }] })
      assert.strictEqual(ret.success, true)
      assert.strictEqual(ret.scope, 'ohos:env-file')
      const content = fs.readFileSync(path.join(baseDir, 'ohos-env.sh'), 'utf8')
      assert.match(content, /export HTTP_PROXY="http:\/\/127\.0\.0\.1:31181"/)
      assert.strictEqual(process.env.HTTP_PROXY, 'http://127.0.0.1:31181')
    } finally {
      if (prev == null) {
        delete process.env.HTTP_PROXY
      } else {
        process.env.HTTP_PROXY = prev
      }
    }
  })

  it('enableLoopback ohos: no-op without error', async () => {
    const enableLoopback = require('../src/shell/scripts/enable-loopback.js')
    await enableLoopback({ port: 31181 })
  })

  it('parseProcNetTcpForPort: extracts inodes of LISTEN sockets on the port', () => {
    const { parseProcNetTcpForPort } = require('../src/shell/scripts/kill-by-port.js')
    const sample = [
      '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode',
      '   0: 0100007F:79CD 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 123456 1 0000000000000000 100 0 0 10 0',
      '   1: 0100007F:79CD 00000000:0000 01 00000000:00000000 00:00000000 00000000  1000        0 999999 1 0000000000000000 100 0 0 10 0',
      '   2: 0100007F:1F90 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 777777 1 0000000000000000 100 0 0 10 0',
    ].join('\n')
    assert.deepStrictEqual(parseProcNetTcpForPort(sample, 31181), [123456])
    assert.deepStrictEqual(parseProcNetTcpForPort(sample, 8080), [777777])
    assert.deepStrictEqual(parseProcNetTcpForPort(sample, 30000), [])
  })
})

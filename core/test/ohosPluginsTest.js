const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

function makeContext () {
  const events = []
  const config = {
    server: { port: 31181, setting: { rootCaFile: { certPath: '/tmp/dev-sidecar.ca.crt', keyPath: '/tmp/dev-sidecar.ca.key' } } },
    plugin: {
      git: { enabled: true, setting: { sslVerify: true, noProxyUrls: null } },
      node: {
        enabled: true,
        setting: { command: 'npm', 'strict-ssl': true, cafile: false, NODE_EXTRA_CA_CERTS: false, NODE_TLS_REJECT_UNAUTHORIZED: false },
        variables: {},
        envVariables: { NPM_CONFIG_REGISTRY: 'https://registry.npmmirror.com' },
      },
      pip: {
        enabled: true,
        setting: { command: 'pip', registry: 'https://pypi.tuna.tsinghua.edu.cn/simple', trustedHost: 'pypi.tuna.tsinghua.edu.cn' },
      },
    },
  }
  const forbidden = (name) => () => {
    throw new Error(`shell.${name} should not be called on ohos`)
  }
  const shell = {
    execFile: forbidden('execFile'),
    exec: forbidden('exec'),
    setSystemEnv: forbidden('setSystemEnv'),
  }
  const log = { info () {}, warn () {}, error () {}, debug () {} }
  return {
    context: { config: { get: () => config }, shell, event: { fire: (name, payload) => events.push({ name, payload }) }, log },
    events,
  }
}

describe('core plugins on ohos (guidance only)', () => {
  let baseDir
  let backupOhos
  let backupBase

  beforeEach(() => {
    backupOhos = process.env.DEV_SIDECAR_OHOS
    backupBase = process.env.DEV_SIDECAR_USER_BASE_PATH
    baseDir = path.join(os.tmpdir(), `ds-ohos-plugins-${Date.now()}-${Math.random().toString(16).slice(2)}`)
    fs.mkdirSync(baseDir, { recursive: true })
    process.env.DEV_SIDECAR_OHOS = '1'
    process.env.DEV_SIDECAR_USER_BASE_PATH = baseDir
  })

  afterEach(() => {
    if (backupOhos == null) delete process.env.DEV_SIDECAR_OHOS
    else process.env.DEV_SIDECAR_OHOS = backupOhos
    if (backupBase == null) delete process.env.DEV_SIDECAR_USER_BASE_PATH
    else process.env.DEV_SIDECAR_USER_BASE_PATH = backupBase
    fs.rmSync(baseDir, { recursive: true, force: true })
  })

  it('git plugin writes guidance file instead of modifying git config', async () => {
    const { context, events } = makeContext()
    const api = require('../src/modules/plugin/git').plugin(context)
    const ret = await api.start()
    assert.strictEqual(ret.manual, true)
    const guide = path.join(baseDir, 'plugins', 'git.md')
    assert.strictEqual(fs.existsSync(guide), true)
    const content = fs.readFileSync(guide, 'utf8')
    assert.match(content, /git config --global http\.proxy http:\/\/127\.0\.0\.1:31181/)
    assert.ok(events.some(e => e.payload.key === 'plugin.git.enabled' && e.payload.value === true))
    await api.close()
    assert.strictEqual(fs.existsSync(guide), false)
    assert.ok(events.some(e => e.payload.key === 'plugin.git.enabled' && e.payload.value === false))
  })

  it('node plugin writes guidance file, skips npm and shell env writes', async () => {
    const { context, events } = makeContext()
    const api = require('../src/modules/plugin/node').plugin(context)
    const ret = await api.start()
    assert.strictEqual(ret.manual, true)
    const guide = path.join(baseDir, 'plugins', 'node.md')
    assert.strictEqual(fs.existsSync(guide), true)
    const content = fs.readFileSync(guide, 'utf8')
    assert.match(content, /npm config set proxy=http:\/\/127\.0\.0\.1:31181/)
    assert.ok(events.some(e => e.payload.key === 'plugin.node.enabled' && e.payload.value === true))
    assert.deepStrictEqual(await api.getNpmEnv(), {})
    await api.close()
    assert.strictEqual(fs.existsSync(guide), false)
  })

  it('pip plugin writes guidance file, getPipEnv does not execute pip', async () => {
    const { context, events } = makeContext()
    const api = require('../src/modules/plugin/pip').plugin(context)
    await api.start()
    const guide = path.join(baseDir, 'plugins', 'pip.md')
    assert.strictEqual(fs.existsSync(guide), true)
    const content = fs.readFileSync(guide, 'utf8')
    assert.match(content, /pip config set global\.index-url https:\/\/pypi\.tuna\.tsinghua\.edu\.cn\/simple/)
    assert.ok(events.some(e => e.payload.key === 'plugin.pip.enabled' && e.payload.value === true))
    assert.deepStrictEqual(await api.getPipEnv(), {})
    await api.close()
    assert.strictEqual(fs.existsSync(guide), false)
  })
})

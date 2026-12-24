const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { startInProcess } = require('../src/modules/server/launcher')

function writeRunningConfig () {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-launcher-'))
  const file = path.join(dir, 'running.json')
  fs.writeFileSync(file, JSON.stringify({
    server: { port: 31181 },
    setting: { userBasePath: dir },
    proxy: { proxyHttp: false },
  }))
  return { dir, file }
}

describe('ohos in-process server launcher', () => {
  it('in-process branch starts mitmproxy module with config and routes messages', async () => {
    const { dir, file } = writeRunningConfig()
    try {
      let startedConfig = null
      let closed = 0
      let speedEvent = null
      const fakeProcUtil = { sink: null, setMessageSink (fn) { this.sink = fn } }
      const fakeServer = {
        async start (config) { startedConfig = config },
        async close () { closed++ },
        speedTest: { action (ev) { speedEvent = ev } },
      }
      const received = []
      const handle = startInProcess({
        runningConfigPath: file,
        onMessage: m => received.push(m),
        loadServer: () => fakeServer,
        loadProcUtil: () => fakeProcUtil,
        log: { error () {}, warn () {} },
      })
      await handle.ready
      assert.strictEqual(startedConfig.setting.inProcess, true)
      assert.strictEqual(startedConfig.server.port, 31181)
      assert.strictEqual(typeof fakeProcUtil.sink, 'function')

      fakeProcUtil.sink({ type: 'status', event: true })
      assert.strictEqual(received.length, 1)
      assert.strictEqual(received[0].type, 'status')

      handle.send({ type: 'speed', event: { key: 'getList' } })
      assert.strictEqual(speedEvent.key, 'getList')

      handle.send({ type: 'action', event: { key: 'close' } })
      await new Promise(resolve => handle.once('exit', resolve))
      assert.strictEqual(closed, 1)
      assert.strictEqual(handle.exitCode, 0)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('start rejection surfaces as error message and exit', async () => {
    const { dir, file } = writeRunningConfig()
    try {
      const fakeProcUtil = { setMessageSink () {} }
      const fakeServer = {
        async start () { throw new Error('boom') },
        async close () {},
      }
      const received = []
      const handle = startInProcess({
        runningConfigPath: file,
        onMessage: m => received.push(m),
        loadServer: () => fakeServer,
        loadProcUtil: () => fakeProcUtil,
        log: { error () {}, warn () {} },
      })
      const exited = new Promise(resolve => handle.once('exit', resolve))
      await handle.ready
      await exited
      assert.ok(received.some(m => m.type === 'error' && /boom/.test(m.message)))
      assert.strictEqual(handle.exitCode, 1)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('applies env for in-process server and restores it on exit', async () => {
    const { dir, file } = writeRunningConfig()
    const backup = process.env.DS_CA_KEY_PEM
    delete process.env.DS_CA_KEY_PEM
    try {
      let seen = null
      const fakeProcUtil = { setMessageSink () {} }
      const fakeServer = {
        async start () { seen = process.env.DS_CA_KEY_PEM },
        async close () {},
      }
      const handle = startInProcess({
        runningConfigPath: file,
        env: { DS_CA_KEY_PEM: 'SECRET-KEY' },
        onMessage: () => {},
        loadServer: () => fakeServer,
        loadProcUtil: () => fakeProcUtil,
        log: { error () {}, warn () {} },
      })
      await handle.ready
      assert.strictEqual(seen, 'SECRET-KEY')
      assert.strictEqual(process.env.DS_CA_KEY_PEM, 'SECRET-KEY')
      handle.kill('SIGINT')
      await new Promise(resolve => handle.once('exit', resolve))
      assert.strictEqual(process.env.DS_CA_KEY_PEM, undefined)
    } finally {
      if (backup != null) {
        process.env.DS_CA_KEY_PEM = backup
      }
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('postMessage routes speed/traffic replies through sink in-process', () => {
    const procUtil = require('@blue-frontier/mitmproxy/src/utils/util.process')
    const received = []
    procUtil.setMessageSink(m => received.push(m))
    try {
      procUtil.postMessage({ type: 'speed', event: { key: 'getList', value: [] } })
    } finally {
      procUtil.setMessageSink(null)
    }
    assert.strictEqual(received.length, 1)
    assert.strictEqual(received[0].type, 'speed')
  })

  it('createFakeServerCenter throws instead of process.exit in in-process mode', () => {
    const procPath = path.resolve(__dirname, '../../mitmproxy/src/utils/util.process.js')
    const factoryPath = path.resolve(__dirname, '../../mitmproxy/src/lib/proxy/mitmproxy/createFakeServerCenter.js')
    const script = `
      const pu = require(${JSON.stringify(procPath)})
      pu.setMessageSink(() => {})
      try {
        require(${JSON.stringify(factoryPath)})({ maxLength: 1, caCertPath: '/nonexistent-cert', caKeyPath: '/nonexistent-key', requestHandler () {}, upgradeHandler () {} })
        console.log('NO_THROW')
      } catch (e) { console.log('THREW:' + e.message) }
    `
    const ret = spawnSync(process.execPath, ['-e', script], { encoding: 'utf8' })
    assert.match(ret.stdout || '', /THREW:/)
  })

  it('in-process mitmproxy registers error guards without IPC message listener', function () {
    this.timeout(15000)
    const indexPath = path.resolve(__dirname, '../../mitmproxy/src/index.js')
    const script = `
      const m = require(${JSON.stringify(indexPath)})
      m._registerProcessListener(true)
      console.log('COUNTS:' + JSON.stringify({ msg: process.listenerCount('message'), ue: process.listenerCount('uncaughtException'), ur: process.listenerCount('unhandledRejection') }))
    `
    const ret = spawnSync(process.execPath, ['-e', script], { encoding: 'utf8' })
    const line = (ret.stdout || '').split('\n').find(l => l.startsWith('COUNTS:'))
    assert.ok(line, `child failed: ${ret.stderr || ret.stdout}`)
    const counts = JSON.parse(line.slice('COUNTS:'.length))
    assert.strictEqual(counts.msg, 0)
    assert.ok(counts.ue >= 1)
    assert.ok(counts.ur >= 1)
  })
})

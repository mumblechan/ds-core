const fs = require('node:fs')
const path = require('node:path')
const { EventEmitter } = require('node:events')

function defaultLoadServer () {
  return require('@blue-frontier/mitmproxy')
}

function defaultLoadProcUtil () {
  return require('@blue-frontier/mitmproxy/src/utils/util.process')
}

/**
 * 鸿蒙（Electron 主进程）不支持 child_process.fork（Gate 0 实测 EACCES/ENOENT），
 * 改为在当前进程内加载并启动 mitmproxy，兼容 core 侧对子进程句柄的最小依赖。
 */
function startInProcess ({
  runningConfigPath,
  env = {},
  onMessage = () => {},
  loadServer = defaultLoadServer,
  loadProcUtil = defaultLoadProcUtil,
  log = console,
} = {}) {
  const envBackup = {}
  for (const [key, value] of Object.entries(env || {})) {
    if (value == null) {
      continue
    }
    envBackup[key] = Object.prototype.hasOwnProperty.call(process.env, key) ? process.env[key] : undefined
    process.env[key] = String(value)
  }
  const restoreEnv = () => {
    for (const [key, previous] of Object.entries(envBackup)) {
      if (previous === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = previous
      }
    }
  }
  const jsonApi = require('@blue-frontier/mitmproxy/src/json')
  const config = jsonApi.parse(fs.readFileSync(runningConfigPath).toString())
  if (!config.setting) {
    config.setting = {}
  }
  config.setting.inProcess = true
  const extraPath = process.env.DS_EXTRA_PATH
  if (extraPath) {
    config.setting.rootDir = path.dirname(extraPath)
  }

  const server = loadServer()
  const procUtil = loadProcUtil()
  const handle = new EventEmitter()
  handle.pid = process.pid
  handle.connected = true
  handle.exitCode = null
  handle.signalCode = null
  handle.inProcess = true

  const emitMessage = (msg) => {
    try {
      onMessage(msg)
    } catch (e) {
      if (typeof log.error === 'function') {
        log.error('in-process mitmproxy message handler error:', e)
      }
    }
  }

  if (typeof procUtil.setMessageSink === 'function') {
    procUtil.setMessageSink(emitMessage)
  }

  const finishExit = (code, signal) => {
    if (handle.exitCode != null || handle.signalCode != null) {
      return
    }
    if (code != null) {
      handle.exitCode = code
    } else {
      handle.signalCode = signal || 'SIGTERM'
    }
    if (typeof procUtil.setMessageSink === 'function') {
      procUtil.setMessageSink(null)
    }
    restoreEnv()
    handle.emit('exit', handle.exitCode, handle.signalCode)
  }

  handle.kill = (signal) => {
    if (handle.exitCode != null || handle.signalCode != null) {
      return false
    }
    Promise.resolve()
      .then(() => server.close())
      .catch((e) => {
        if (typeof log.warn === 'function') {
          log.warn('in-process mitmproxy close error:', e)
        }
      })
      .finally(() => finishExit(0, signal || null))
    return true
  }

  handle.send = (msg) => {
    if (!msg || typeof msg !== 'object') {
      return
    }
    if (msg.type === 'action') {
      const key = msg.event && msg.event.key
      if (key === 'close') {
        handle.kill('SIGINT')
      } else if (typeof server[key] === 'function') {
        Promise.resolve()
          .then(() => server[key](msg.event && msg.event.params))
          .catch((err) => {
            emitMessage({
              type: 'error',
              event: { key: 'server', error: err, message: err.message },
              message: err.message,
            })
          })
      }
    } else if (msg.type === 'speed') {
      if (server.speedTest && typeof server.speedTest.action === 'function') {
        server.speedTest.action(msg.event)
      }
    }
  }

  handle.ready = Promise.resolve()
    .then(() => server.start(config))
    .catch((err) => {
      emitMessage({
        type: 'error',
        event: { key: 'server', code: err && err.code, error: err, message: err && err.message },
        message: err && err.message,
      })
      finishExit(1, null)
    })

  return handle
}

module.exports = {
  startInProcess,
}

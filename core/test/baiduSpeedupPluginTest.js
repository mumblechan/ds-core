/* eslint-disable no-undef -- describe/it 来自 mocha 运行器 */
const assert = require('node:assert/strict')
const baiduSpeedupPlugin = require('../src/modules/plugin/baidu-speedup')

function createPlugin (pluginConfig) {
  const logs = []
  const events = []
  const plugin = baiduSpeedupPlugin.plugin({
    config: {
      get: () => ({ plugin: { baidu_speedup: pluginConfig } }),
    },
    event: {
      fire: (name, payload) => events.push({ name, payload }),
    },
    log: {
      info: (...args) => logs.push(args.join(' ')),
      warn: (...args) => logs.push(args.join(' ')),
      error: (...args) => logs.push(args.join(' ')),
    },
  })
  return { plugin, logs, events }
}

describe('baidu_speedup plugin', () => {
  it('启用时只注入 pan.baidu.com 的两个目标接口规则并带入时长', () => {
    const { plugin } = createPlugin({ enabled: true, setting: { duration: '600' } })
    const serverConfig = { intercepts: {} }
    plugin.overrideRunningConfig(serverConfig)

    const hostRules = serverConfig.intercepts['pan.baidu.com']
    assert.ok(hostRules)
    const entries = Object.values(hostRules)
    assert.equal(entries.length, 1)
    assert.deepEqual(entries[0].baiduSpeedup, { duration: 600 })
  })

  it('关闭时或关闭 MITM 拦截时不注入规则', () => {
    const disabled = createPlugin({ enabled: false, setting: { duration: 600 } }).plugin
    const disabledConfig = { intercepts: {} }
    disabled.overrideRunningConfig(disabledConfig)
    assert.deepEqual(disabledConfig.intercepts, {})

    const enabled = createPlugin({ enabled: true, setting: { duration: 600 } }).plugin
    const interceptedOff = { intercept: { enabled: false }, intercepts: {} }
    enabled.overrideRunningConfig(interceptedOff)
    assert.deepEqual(interceptedOff.intercepts, {})
  })

  it('保留用户已有的 pan.baidu.com 规则', () => {
    const { plugin } = createPlugin({ enabled: true, setting: {} })
    const serverConfig = {
      intercepts: {
        'pan.baidu.com': {
          '^/custom': { abort: true },
        },
      },
    }
    plugin.overrideRunningConfig(serverConfig)
    assert.deepEqual(serverConfig.intercepts['pan.baidu.com']['^/custom'], { abort: true })
    assert.equal(Object.keys(serverConfig.intercepts['pan.baidu.com']).length, 2)
  })
})

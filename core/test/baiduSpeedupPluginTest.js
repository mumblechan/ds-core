/* eslint-disable no-undef -- describe/it 来自 mocha 运行器 */
const assert = require('node:assert/strict')
const baiduSpeedupPlugin = require('../src/modules/plugin/baidu-speedup')
const { createRequestHandler } = require('../src/modules/plugin/baidu-speedup/handler')

function createPlugin (pluginConfig, serverPort = 31181) {
  const logs = []
  const events = []
  const plugin = baiduSpeedupPlugin.plugin({
    config: {
      get: () => ({
        server: { port: serverPort },
        plugin: { baidu_speedup: pluginConfig },
      }),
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

function createRes () {
  return {
    status: undefined,
    headers: {},
    body: undefined,
    writeHead (status, headers) {
      this.status = status
      this.headers = headers
    },
    end (body) {
      this.body = body
    },
  }
}

describe('baidu_speedup plugin', () => {
  it('启用时通过通用 proxy 规则转发到插件本地服务', () => {
    const { plugin } = createPlugin({ enabled: true, setting: { duration: 600 } })
    const serverConfig = { intercepts: {} }
    plugin.overrideRunningConfig(serverConfig)

    const hostRules = serverConfig.intercepts['pan.baidu.com']
    assert.ok(hostRules)
    const entries = Object.values(hostRules)
    assert.equal(entries.length, 1)
    assert.equal(entries[0].proxy, 'https://127.0.0.1:31183' + '$' + '{p[0]}')
    assert.equal(entries[0].sni, 'localhost')
    assert.equal(entries[0].unVerifySsl, true)
  })

  it('支持自定义本地端口，关闭插件或关闭 MITM 拦截时跳过注入', () => {
    const custom = createPlugin({ enabled: true, setting: { port: 32123 } }).plugin
    const customConfig = { intercepts: {} }
    custom.overrideRunningConfig(customConfig)
    assert.match(Object.values(customConfig.intercepts['pan.baidu.com'])[0].proxy, /^https:\/\/127\.0\.0\.1:32123/)

    const disabled = createPlugin({ enabled: false, setting: {} }).plugin
    const disabledConfig = { intercepts: {} }
    disabled.overrideRunningConfig(disabledConfig)
    assert.deepEqual(disabledConfig.intercepts, {})

    const enabled = createPlugin({ enabled: true, setting: {} }).plugin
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

  it('本地 handler 生成权益与消费响应，其他路径返回 404', () => {
    const log = { info () {} }
    const duration = { value: '600' }
    const handler = createRequestHandler({ getDuration: () => duration.value, log })

    const guideRes = createRes()
    handler({ url: '/rest/2.0/membership/product?method=strategyguideconfig&sid=22', resume () {} }, guideRes)
    assert.equal(guideRes.status, 200)
    const guide = JSON.parse(guideRes.body)
    assert.equal(guide.config.priviledge_info.priviledge_list.not_consume_priviledge_list[0].object_name, '极速下载券')

    const consumeRes = createRes()
    handler({ url: '/rest/2.0/membership/priviledge?method=consume&type=1', resume () {} }, consumeRes)
    assert.equal(consumeRes.status, 200)
    const consume = JSON.parse(consumeRes.body)
    assert.equal(consume.speed_ret.duration, 600)
    assert.match(consume.speed_ret.token, /^[a-f0-9]{64}$/)
    assert.ok(Math.abs(consume.speed_ret.timestamp - Math.floor(Date.now() / 1000)) < 5)

    const notFound = createRes()
    handler({ url: '/rest/2.0/membership/other', resume () {} }, notFound)
    assert.equal(notFound.status, 404)
  })
})

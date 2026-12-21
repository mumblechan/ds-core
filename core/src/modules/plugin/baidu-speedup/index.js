const { startLocalServer, closeLocalServer } = require('./local-server')

const RULE_PATH = '^/rest/2\\.0/membership/(?:product|privilege|priviledge)(?:\\?.*)?$'
const DEFAULT_PORT_OFFSET = 2

function getPluginConfig (allConfig) {
  return allConfig && allConfig.plugin && allConfig.plugin.baidu_speedup
}

function getLocalPort (allConfig) {
  const pluginConfig = getPluginConfig(allConfig)
  const configured = Number.parseInt(pluginConfig && pluginConfig.setting && pluginConfig.setting.port, 10)
  if (Number.isFinite(configured) && configured > 0 && configured <= 65535) {
    return configured
  }
  const serverPort = Number.parseInt(allConfig && allConfig.server && allConfig.server.port, 10)
  if (Number.isFinite(serverPort) && serverPort > 0 && serverPort < 65534) {
    return serverPort + DEFAULT_PORT_OFFSET
  }
  return 31183
}

const Plugin = function (context) {
  const { config, event, log } = context
  let localServer = null
  let localPort = null

  const getDuration = () => {
    const pluginConfig = getPluginConfig(config.get())
    return pluginConfig && pluginConfig.setting && pluginConfig.setting.duration
  }

  const api = {
    async start () {
      if (localServer) {
        event.fire('status', { key: 'plugin.baidu_speedup.enabled', value: true })
        return
      }
      const port = getLocalPort(config.get())
      const server = await startLocalServer({ port, getDuration, log })
      localServer = server
      localPort = port
      event.fire('status', { key: 'plugin.baidu_speedup.enabled', value: true })
      log.info(`开启【百度网盘提速】插件成功，本地服务 127.0.0.1:${port}`)
    },

    async close () {
      if (!localServer) {
        event.fire('status', { key: 'plugin.baidu_speedup.enabled', value: false })
        return
      }
      const server = localServer
      localServer = null
      localPort = null
      await closeLocalServer(server)
      event.fire('status', { key: 'plugin.baidu_speedup.enabled', value: false })
      log.info('关闭【百度网盘提速】插件成功')
    },

    async restart () {
      await api.close()
      await api.start()
    },

    isEnabled () {
      const pluginConfig = getPluginConfig(config.get())
      return !!(pluginConfig && pluginConfig.enabled)
    },

    getLocalPort () {
      return localPort || getLocalPort(config.get())
    },

    overrideRunningConfig (serverConfig) {
      const allConfig = config.get()
      const pluginConfig = getPluginConfig(allConfig)
      if (!pluginConfig || pluginConfig.enabled !== true) {
        return
      }
      if (serverConfig.intercept && serverConfig.intercept.enabled === false) {
        return
      }
      const port = getLocalPort(allConfig)
      const target = `https://127.0.0.1:${port}\${p[0]}`
      serverConfig.intercepts = serverConfig.intercepts || {}
      const hostRules = serverConfig.intercepts['pan.baidu.com'] || {}
      hostRules[RULE_PATH] = {
        ...(hostRules[RULE_PATH] || {}),
        proxy: target,
        sni: 'localhost',
        unVerifySsl: true,
        desc: '百度网盘提速：转发到插件本地 HTTPS 服务，由插件生成本地响应',
      }
      serverConfig.intercepts['pan.baidu.com'] = hostRules
      log.info(`已注入百度网盘提速规则，本地服务 https://127.0.0.1:${port}`)
    },
  }
  return api
}

module.exports = {
  key: 'baidu_speedup',
  config: require('./config'),
  status: {
    enabled: false,
  },
  plugin: Plugin,
  getLocalPort,
}

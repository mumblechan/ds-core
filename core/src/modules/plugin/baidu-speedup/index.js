const DEFAULT_DURATION = 300
const MAX_DURATION = 86400
const RULE_PATH = '^/rest/2\\.0/membership/(?:product|privilege|priviledge)(?:\\?.*)?$'

function normalizeDuration (value) {
  const seconds = Number.parseInt(value, 10)
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return DEFAULT_DURATION
  }
  return Math.min(seconds, MAX_DURATION)
}

const Plugin = function (context) {
  const { config, event, log } = context
  const api = {
    async start () {
      event.fire('status', { key: 'plugin.baidu_speedup.enabled', value: true })
      log.info('开启【百度网盘提速】插件成功')
    },

    async close () {
      event.fire('status', { key: 'plugin.baidu_speedup.enabled', value: false })
      log.info('关闭【百度网盘提速】插件成功')
    },

    async restart () {
      await api.close()
      await api.start()
    },

    isEnabled () {
      const pluginConfig = config.get().plugin && config.get().plugin.baidu_speedup
      return !!(pluginConfig && pluginConfig.enabled)
    },

    overrideRunningConfig (serverConfig) {
      const allConfig = config.get()
      const pluginConfig = allConfig.plugin && allConfig.plugin.baidu_speedup
      if (!pluginConfig || pluginConfig.enabled !== true) {
        return
      }
      if (serverConfig.intercept && serverConfig.intercept.enabled === false) {
        return
      }
      const duration = normalizeDuration(pluginConfig.setting && pluginConfig.setting.duration)
      serverConfig.intercepts = serverConfig.intercepts || {}
      const hostRules = serverConfig.intercepts['pan.baidu.com'] || {}
      hostRules[RULE_PATH] = {
        ...(hostRules[RULE_PATH] || {}),
        baiduSpeedup: { duration },
        desc: '百度网盘提速：本地伪造极速下载券权益与消费响应',
      }
      serverConfig.intercepts['pan.baidu.com'] = hostRules
      log.info(`已注入百度网盘提速拦截规则，duration=${duration}s`)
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
}

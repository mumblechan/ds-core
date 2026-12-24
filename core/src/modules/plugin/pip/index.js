const pipConfig = require('./config')
const { isOhos } = require('../../../utils/util.platform')
const { writePluginGuide, removePluginGuide } = require('../../../utils/util.plugin-ohos')

const PipPlugin = function (context) {
  const { config, shell, event, log } = context
  const api = {
    async start () {
      if (isOhos()) {
        const setting = config.get().plugin.pip.setting
        const guide = writePluginGuide('pip', 'Pip 镜像源', [
          '鸿蒙平台上本插件不直接修改 pip 配置，请在终端中按需执行：',
          '```sh',
          `pip config set global.index-url ${setting.registry}`,
          `pip config set global.trusted-host ${setting.trustedHost}`,
          '```',
        ])
        event.fire('status', { key: 'plugin.pip.enabled', value: true })
        log.info('鸿蒙平台已生成 Pip 指引文件:', guide)
        return { manual: true, filePath: guide }
      }
      await api.setRegistry({ registry: config.get().plugin.pip.setting.registry })
      await api.setTrustedHost(config.get().plugin.pip.setting.trustedHost)
      event.fire('status', { key: 'plugin.pip.enabled', value: true })
      log.info('开启【Pip】代理成功')
    },

    async close () {
      if (isOhos()) {
        const filePath = removePluginGuide('pip')
        event.fire('status', { key: 'plugin.pip.enabled', value: false })
        log.info('鸿蒙平台已移除 Pip 指引文件:', filePath)
        return { manual: true, filePath }
      }
      event.fire('status', { key: 'plugin.pip.enabled', value: false })
      log.info('关闭【Pip】代理成功')
    },

    async restart () {
      await api.close()
      await api.start()
    },

    async save (newConfig) {
    },

    async getPipEnv () {
      if (isOhos()) {
        return {}
      }
      const command = config.get().plugin.pip.setting.command
      let ret = await shell.exec([`${command} config list`], { type: 'cmd' })
      if (ret != null) {
        ret = ret.trim()
        const lines = ret.split('\n')
        const vars = {}
        for (const line of lines) {
          if (!line.startsWith('global')) {
            continue
          }
          const key = line.substring(0, line.indexOf('=')).trim()
          let value = line.substring(line.indexOf('=') + 1).trim()
          if (value.startsWith('\'')) {
            value = value.slice(1, -1)
          }
          vars[key] = value
        }
        return vars
      }
      return {}
    },

    async setPipEnv (list) {
      if (isOhos()) {
        return { manual: true }
      }
      const command = config.get().plugin.pip.setting.command
      const cmds = []
      for (const item of list) {
        if (item.value != null) {
          cmds.push(`${command} config set global.${item.key}  ${item.value}`)
        } else {
          cmds.push(`${command} config unset  global.${item.key}`)
        }
      }
      return await shell.exec(cmds, { type: 'cmd' })
    },

    async unsetPipEnv (list) {
      if (isOhos()) {
        return { manual: true }
      }
      const command = config.get().plugin.pip.setting.command
      const cmds = []
      for (const item of list) {
        cmds.push(`${command} config unset  global.${item} `)
      }
      return await shell.exec(cmds, { type: 'cmd' })
    },

    async setRegistry ({ registry }) {
      await api.setPipEnv([{ key: 'index-url', value: registry }])
      return true
    },

    async setTrustedHost (host) {
      await api.setPipEnv([{ key: 'trusted-host', value: host }])
      return true
    },

    async setProxy (ip, port) {
    },

    async unsetProxy () {
    },
  }
  return api
}

module.exports = {
  key: 'pip',
  config: pipConfig,
  status: {
    enabled: false,
  },
  plugin: PipPlugin,
}

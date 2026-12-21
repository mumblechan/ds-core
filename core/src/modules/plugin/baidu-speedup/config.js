module.exports = {
  name: '百度网盘提速',
  enabled: false,
  restartServer: true,
  tip: '拦截 pan.baidu.com 的加速券接口，启用前请确认百度网盘客户端流量经过本代理',
  setting: {
    duration: 300, // 秒，建议单次 300 秒内
    port: 0, // 插件本地服务端口，0=自动（代理端口 + 2）
  },
}

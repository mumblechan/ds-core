const PLATFORM_OHOS_VALUES = ['ohos', 'openharmony']

function isOhos () {
  return PLATFORM_OHOS_VALUES.includes(process.platform) || process.env.DEV_SIDECAR_OHOS === '1'
}

module.exports = {
  isOhos,
}

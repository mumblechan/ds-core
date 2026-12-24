const assert = require('node:assert')
const { isOhos } = require('../src/utils/util.platform')
const shell = require('../src/shell/shell')

describe('ohos platform detection', () => {
  const backup = process.env.DEV_SIDECAR_OHOS
  afterEach(() => {
    if (backup == null) {
      delete process.env.DEV_SIDECAR_OHOS
    } else {
      process.env.DEV_SIDECAR_OHOS = backup
    }
  })
  it('env flag marks ohos', () => {
    process.env.DEV_SIDECAR_OHOS = '1'
    assert.strictEqual(isOhos(), true)
    assert.strictEqual(shell.getSystemPlatform(), 'ohos')
    assert.strictEqual(shell.getSystemShell().name, 'OhosSystemShell')
  })
  it('unset keeps original platform mapping', () => {
    delete process.env.DEV_SIDECAR_OHOS
    assert.strictEqual(isOhos(), false)
    const expected = process.platform === 'win32' || process.platform === 'win64'
      ? 'windows'
      : process.platform === 'darwin' ? 'mac' : 'linux'
    assert.strictEqual(shell.getSystemPlatform(), expected)
  })
})

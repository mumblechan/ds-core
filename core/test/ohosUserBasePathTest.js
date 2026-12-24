const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

describe('getUserBasePath ohos override', () => {
  it('uses DEV_SIDECAR_USER_BASE_PATH first', () => {
    const dir = path.join(os.tmpdir(), `ds-base-${Date.now()}-${Math.random().toString(16).slice(2)}`)
    const backup = process.env.DEV_SIDECAR_USER_BASE_PATH
    process.env.DEV_SIDECAR_USER_BASE_PATH = dir
    try {
      delete require.cache[require.resolve('../src/config/local-config-loader.js')]
      const loader = require('../src/config/local-config-loader.js')
      assert.strictEqual(loader.getUserBasePath(), path.resolve(dir))
      assert.strictEqual(fs.existsSync(dir), true)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
      if (backup == null) {
        delete process.env.DEV_SIDECAR_USER_BASE_PATH
      } else {
        process.env.DEV_SIDECAR_USER_BASE_PATH = backup
      }
    }
  })
})

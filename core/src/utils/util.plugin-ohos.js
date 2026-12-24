const fs = require('node:fs')
const path = require('node:path')

function getPluginGuideDir () {
  const base = process.env.DEV_SIDECAR_USER_BASE_PATH
  const root = base ? path.resolve(base) : path.join(process.env.HOME || '/', '.dev-sidecar')
  return path.join(root, 'plugins')
}

function writePluginGuide (key, title, lines) {
  const dir = getPluginGuideDir()
  fs.mkdirSync(dir, { recursive: true })
  const filePath = path.join(dir, `${key}.md`)
  fs.writeFileSync(filePath, [`# ${title}（鸿蒙版手工应用指引）`, '', ...lines, ''].join('\n'))
  return filePath
}

function removePluginGuide (key) {
  const filePath = path.join(getPluginGuideDir(), `${key}.md`)
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath)
    }
  } catch {
    // 清理失败不影响关闭流程
  }
  return filePath
}

module.exports = {
  getPluginGuideDir,
  writePluginGuide,
  removePluginGuide,
}

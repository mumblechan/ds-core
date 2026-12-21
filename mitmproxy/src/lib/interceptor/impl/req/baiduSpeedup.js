const crypto = require('node:crypto')

const CLIENT_HOST = 'pan.baidu.com'
const DEFAULT_DURATION = 300
const MAX_DURATION = 86400
const TICKET_ID = '9000000001'
const TICKET_START_TIME = 1796000000
const TICKET_END_TIME = 1893456000

function normalizeDuration (value) {
  const seconds = Number.parseInt(value, 10)
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return DEFAULT_DURATION
  }
  return Math.min(seconds, MAX_DURATION)
}

function parsePath (rawPath) {
  try {
    const url = new URL(rawPath || '/', `https://${CLIENT_HOST}`)
    return { pathname: url.pathname, query: url.searchParams }
  } catch {
    return null
  }
}

function matchAction (rOptions) {
  if (!rOptions || String(rOptions.hostname || '').toLowerCase() !== CLIENT_HOST) {
    return null
  }
  const parsed = parsePath(rOptions.path)
  if (!parsed) {
    return null
  }
  const { pathname, query } = parsed
  if (pathname === '/rest/2.0/membership/product') {
    if (query.get('method') === 'strategyguideconfig' && query.get('sid') === '22') {
      return 'guide'
    }
    return null
  }
  if (pathname === '/rest/2.0/membership/privilege' || pathname === '/rest/2.0/membership/priviledge') {
    if (query.get('method') === 'consume' && query.get('type') === '1') {
      return 'consume'
    }
  }
  return null
}

function guideResponse () {
  return {
    error_code: 0,
    error_msg: '',
    request_id: 0,
    sub_code: 0,
    config: {
      content: '使用极速下载券可提升下载速度',
      sub_content: '剩余时间 x',
      show_content_list: false,
      content_list: [],
      content_list_action: [],
      button_list: [],
      show_scan_qr_button: false,
      pay_after_use: [],
      need_show_pay_after_use: 0,
      priviledge_info: {
        priviledge_list: {
          consume_priviledge_list: [],
          not_consume_priviledge_list: [
            {
              id: TICKET_ID,
              object_id: TICKET_ID,
              object_type: 1,
              object_name: '极速下载券',
              object_endtime: TICKET_END_TIME,
              object_starttime: TICKET_START_TIME,
              status: 0,
              count: 10,
            },
          ],
        },
        priviledge_num: 10,
      },
      tray_sub_tip: {
        free_sub_tip: {
          content: '你有极速下载券待使用',
          content_ext: '你有<em>极速下载券</em>待使用',
        },
        priviledge_sub_tip: {
          content: '你10有极速下载券待使用',
          content_ext: '你有10个<em>极速下载券</em>待使用（<em>2030-01-01 00:00之前有效</em>）',
        },
      },
    },
  }
}

function consumeResponse (duration) {
  return {
    error_code: 0,
    error_msg: '',
    request_id: 0,
    sub_code: 0,
    speed_ret: {
      timestamp: Math.floor(Date.now() / 1000),
      duration,
      token: crypto.randomBytes(32).toString('hex'),
    },
  }
}

module.exports = {
  name: 'baiduSpeedup',
  priority: 106,
  normalizeDuration,
  guideResponse,
  consumeResponse,
  requestIntercept (context, interceptOpt, req, res) {
    const { rOptions, log } = context
    const action = matchAction(rOptions)
    if (!action) {
      return
    }

    const config = interceptOpt && interceptOpt.baiduSpeedup
    const duration = normalizeDuration(config && typeof config === 'object' ? config.duration : undefined)
    const body = action === 'guide' ? guideResponse() : consumeResponse(duration)

    // 请求不会转发到上游，把请求体读掉，保持 keep-alive 连接上的字节流对齐。
    if (req && typeof req.resume === 'function') {
      req.resume()
    }

    res.statusCode = 200
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('DS-Interceptor', `baiduSpeedup: ${action}`)
    res.end(JSON.stringify(body))
    log.info(`baiduSpeedup intercept: ${action}${action === 'consume' ? `, duration=${duration}s` : ''}`)
    return true
  },
  is (interceptOpt) {
    return !!interceptOpt.baiduSpeedup
  },
}

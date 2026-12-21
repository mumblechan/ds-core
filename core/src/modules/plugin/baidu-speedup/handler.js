const crypto = require('node:crypto')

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

function matchAction (pathname, query) {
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

function sendJSON (res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

function createRequestHandler ({ getDuration, log }) {
  return (req, res) => {
    if (typeof req.resume === 'function') {
      req.resume()
    }
    let parsed
    try {
      parsed = new URL(req.url || '/', 'http://127.0.0.1')
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Bad Request')
      return
    }
    const action = matchAction(parsed.pathname, parsed.searchParams)
    if (!action) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Not Found')
      return
    }
    if (action === 'guide') {
      sendJSON(res, 200, guideResponse())
      log.info('baiduSpeedup local response: guide')
      return
    }
    const duration = normalizeDuration(typeof getDuration === 'function' ? getDuration() : undefined)
    sendJSON(res, 200, consumeResponse(duration))
    log.info(`baiduSpeedup local response: consume, duration=${duration}s`)
  }
}

module.exports = {
  normalizeDuration,
  matchAction,
  guideResponse,
  consumeResponse,
  createRequestHandler,
}

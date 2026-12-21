/* eslint-disable no-undef -- describe/it 来自 mocha 运行器 */
const assert = require('node:assert')
const baiduSpeedup = require('../src/lib/interceptor/impl/req/baiduSpeedup')

function createContext (rOptions) {
  const logs = []
  return {
    context: {
      rOptions,
      log: {
        info: (...args) => logs.push(args.join(' ')),
        warn: (...args) => logs.push(args.join(' ')),
        error: (...args) => logs.push(args.join(' ')),
      },
    },
    logs,
  }
}

function createRes () {
  const headers = new Map()
  return {
    statusCode: undefined,
    body: undefined,
    ended: false,
    setHeader (name, value) {
      headers.set(name.toLowerCase(), value)
    },
    getHeader (name) {
      return headers.get(name.toLowerCase())
    },
    end (chunk) {
      this.body = chunk
      this.ended = true
    },
  }
}

function run (rOptions, interceptOpt = { baiduSpeedup: true }) {
  const { context, logs } = createContext(rOptions)
  const res = createRes()
  let resumed = false
  const req = {
    resume () {
      resumed = true
    },
  }
  const handled = baiduSpeedup.requestIntercept(context, interceptOpt, req, res)
  return { handled, res, logs, resumed }
}

describe('baiduSpeedup interceptor', () => {
  it('伪造 strategyguideconfig 响应并返回一张极速下载券', () => {
    const { handled, res } = run({
      hostname: 'pan.baidu.com',
      path: '/rest/2.0/membership/product?sid=22&method=strategyguideconfig',
    })

    assert.strictEqual(handled, true)
    assert.strictEqual(res.statusCode, 200)
    assert.match(res.getHeader('Content-Type'), /^application\/json/)
    assert.strictEqual(res.getHeader('DS-Interceptor'), 'baiduSpeedup: guide')

    const body = JSON.parse(res.body)
    assert.strictEqual(body.error_code, 0)
    const tickets = body.config.priviledge_info.priviledge_list.not_consume_priviledge_list
    assert.strictEqual(tickets.length, 1)
    assert.strictEqual(tickets[0].object_name, '极速下载券')
    assert.strictEqual(tickets[0].object_type, 1)
  })

  it('伪造 consume 响应并写入配置的时长和随机 token', () => {
    for (const pathname of ['/rest/2.0/membership/privilege', '/rest/2.0/membership/priviledge']) {
      const { handled, res, resumed } = run({
        hostname: 'pan.baidu.com',
        path: `${pathname}?method=consume&type=1`,
      }, { baiduSpeedup: { duration: 600 } })

      assert.strictEqual(handled, true)
      assert.strictEqual(resumed, true)
      assert.strictEqual(res.getHeader('DS-Interceptor'), 'baiduSpeedup: consume')
      const body = JSON.parse(res.body)
      assert.strictEqual(body.error_code, 0)
      assert.strictEqual(body.speed_ret.duration, 600)
      assert.match(body.speed_ret.token, /^[a-f0-9]{64}$/)
      assert.ok(Math.abs(body.speed_ret.timestamp - Math.floor(Date.now() / 1000)) < 5)
    }
  })

  it('非法时长回退到默认值 300 秒并限制上限', () => {
    const fallback = JSON.parse(run({
      hostname: 'pan.baidu.com',
      path: '/rest/2.0/membership/privilege?method=consume&type=1',
    }, { baiduSpeedup: { duration: 'bad' } }).res.body)
    assert.strictEqual(fallback.speed_ret.duration, 300)

    const capped = JSON.parse(run({
      hostname: 'pan.baidu.com',
      path: '/rest/2.0/membership/privilege?method=consume&type=1',
    }, { baiduSpeedup: { duration: 999999 } }).res.body)
    assert.strictEqual(capped.speed_ret.duration, 86400)
  })

  it('不匹配 hosts、路径或参数时不拦截', () => {
    const cases = [
      { hostname: 'example.com', path: '/rest/2.0/membership/product?method=strategyguideconfig&sid=22' },
      { hostname: 'pan.baidu.com', path: '/rest/2.0/membership/product?method=strategyguideconfig&sid=21' },
      { hostname: 'pan.baidu.com', path: '/rest/2.0/membership/privilege?method=consume&type=2' },
      { hostname: 'pan.baidu.com', path: '/rest/2.0/membership/other?method=consume&type=1' },
    ]
    for (const rOptions of cases) {
      const { handled, res } = run(rOptions)
      assert.strictEqual(handled, undefined)
      assert.strictEqual(res.ended, false)
    }
  })
})

let inProcessSink = null

function setMessageSink (fn) {
  inProcessSink = typeof fn === 'function' ? fn : null
}

function dispatchToSink (msg) {
  if (!inProcessSink) {
    return false
  }
  try {
    inProcessSink(msg)
  } catch {
    // 接收方异常不影响代理进程
  }
  return true
}

function postMessage (msg) {
  if (dispatchToSink(msg)) {
    return true
  }
  if (process.send && process.connected && typeof process.send === 'function') {
    try {
      process.send(msg)
      return true
    } catch {
      return false
    }
  }
  return false
}

function isInProcessMode () {
  return inProcessSink != null
}

module.exports = {
  setMessageSink,
  postMessage,
  isInProcessMode,
  fireError (e) {
    if (dispatchToSink({ type: 'error', event: e, message: e && e.message })) {
      return
    }
    if (process.send) {
      // IPC 通道可能已关闭（父进程退出，CLI 场景常见）：直接 send 会抛 ERR_IPC_CHANNEL_CLOSED
      if (process.connected && typeof process.send === 'function') {
      process.send({ type: 'error', event: e, message: e.message })
      }
    }
  },
  fireStatus (status) {
    if (dispatchToSink({ type: 'status', event: status })) {
      return
    }
    if (process.send) {
      // IPC 通道可能已关闭（父进程退出，CLI 场景常见）：直接 send 会抛 ERR_IPC_CHANNEL_CLOSED
      if (process.connected && typeof process.send === 'function') {
      process.send({ type: 'status', event: status })
      }
    }
  },
}

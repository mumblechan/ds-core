const https = require('node:https')
const forge = require('node-forge')
const { createRequestHandler } = require('./handler')

function createLoopbackCertificate () {
  const keys = forge.pki.rsa.generateKeyPair(2048)
  const cert = forge.pki.createCertificate()
  cert.publicKey = keys.publicKey
  cert.serialNumber = `${Date.now()}`
  cert.validity.notBefore = new Date(Date.now() - 60 * 60 * 1000)
  cert.validity.notAfter = new Date()
  cert.validity.notAfter.setFullYear(cert.validity.notAfter.getFullYear() + 10)

  const attrs = [{ name: 'commonName', value: '127.0.0.1' }]
  cert.setSubject(attrs)
  cert.setIssuer(attrs)
  cert.setExtensions([
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
    { name: 'extKeyUsage', serverAuth: true },
    {
      name: 'subjectAltName',
      altNames: [
        { type: 7, ip: '127.0.0.1' },
        { type: 2, value: 'localhost' },
      ],
    },
  ])
  cert.sign(keys.privateKey, forge.md.sha256.create())

  return {
    key: forge.pki.privateKeyToPem(keys.privateKey),
    cert: forge.pki.certificateToPem(cert),
  }
}

async function startLocalServer ({ port, getDuration, log }) {
  const pem = createLoopbackCertificate()
  const server = https.createServer(pem, createRequestHandler({ getDuration, log }))
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', reject)
      resolve()
    })
  })
  return server
}

async function closeLocalServer (server) {
  if (!server) {
    return
  }
  await new Promise((resolve) => {
    server.close(() => resolve())
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections()
    }
  })
}

module.exports = {
  startLocalServer,
  closeLocalServer,
}

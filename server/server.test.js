import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import http from 'node:http'
import { test } from 'node:test'

test('gateway forwards JSON, PDF uploads, errors, and unavailable service', async (t) => {
  const received = []
  const python = http.createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    received.push({
      path: request.url,
      body,
      type: request.headers['content-type'],
    })
    response.writeHead(request.url === '/chat' ? 400 : 200, {
      'Content-Type': 'application/json',
    })
    response.end(
      JSON.stringify({
        detail: request.url === '/chat' ? 'Test validation message' : 'ok',
      }),
    )
  })
  python.listen(0, '127.0.0.1')
  await once(python, 'listening')
  t.after(() => python.close())
  const child = spawn(process.execPath, ['server.js'], {
    cwd: new URL('.', import.meta.url),
    env: {
      ...process.env,
      PORT: '0',
      PYTHON_PORT: String(python.address().port),
    },
  })
  t.after(() => child.kill())
  let output = ''
  const base = await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Gateway did not start')),
      10000,
    )
    child.on('error', reject)
    child.stdout.on('data', (chunk) => {
      output += chunk
      const match = output.match(/http:\/\/127\.0\.0\.1:(\d+)/)
      if (match) {
        clearTimeout(timer)
        resolve(match[0])
      }
    })
  })
  assert.equal((await fetch(`${base}/api/health`)).status, 200)
  const chat = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'Hello' }),
  })
  assert.equal(chat.status, 400)
  assert.equal((await chat.json()).detail, 'Test validation message')
  assert.equal(JSON.parse(received[1].body).question, 'Hello')
  const form = new FormData()
  form.append(
    'file',
    new Blob(['%PDF-demo'], { type: 'application/pdf' }),
    'demo.pdf',
  )
  assert.equal(
    (await fetch(`${base}/api/upload`, { method: 'POST', body: form })).status,
    200,
  )
  assert.match(received[2].body, /%PDF-demo/)
  assert.match(received[2].type, /multipart\/form-data; boundary=/)
  assert.equal((await fetch(`${base}/unknown`)).status, 404)
  await new Promise((resolve) => python.close(resolve))
  assert.equal((await fetch(`${base}/api/health`)).status, 502)
})

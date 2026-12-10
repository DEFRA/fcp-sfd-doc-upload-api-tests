import { test, afterEach, mock } from 'node:test'
import { strict as assert } from 'node:assert'
import { pollUntilComplete } from './uploader.js'

const world = {
  baseUrl: 'http://object-processor.test',
  statusUrl: '/status',
  token: 'token',
  traceId: 'qa-trace',
  uploadId: 'upload-1'
}

const options = { timeoutMs: 200, intervalMs: 10 }

// Stands in for real test identity values that must never be reported.
const IDENTITY = 'identity-value-must-not-appear'

const statusResponse = (uploadStatus, status = 200) =>
  new Response(
    JSON.stringify({
      data: { uploadStatus, stage: 'scan', metadata: { sbi: IDENTITY } }
    }),
    { status }
  )

const respondWith = (...responses) => {
  let call = 0
  return mock.method(globalThis, 'fetch', async () => {
    const response = responses[Math.min(call++, responses.length - 1)]
    return response()
  })
}

afterEach(() => mock.restoreAll())

test('returns the body once the upload is no longer pending', async () => {
  respondWith(
    () => statusResponse('pending'),
    () => statusResponse('ready')
  )

  const body = await pollUntilComplete(world, options)

  assert.equal(body.data.uploadStatus, 'ready')
})

test('retries a 5xx response', async () => {
  respondWith(
    () => statusResponse('pending', 503),
    () => statusResponse('ready')
  )

  const body = await pollUntilComplete(world, options)

  assert.equal(body.data.uploadStatus, 'ready')
})

test('fails straight away on a 4xx without printing the body', async () => {
  const fetchMock = respondWith(() => statusResponse('pending', 404))

  await assert.rejects(pollUntilComplete(world, options), (error) => {
    assert.match(error.message, /HTTP 404/)
    assert.match(error.message, /trace\.id: qa-trace/)
    assert.ok(!error.message.includes(IDENTITY))
    return true
  })
  assert.equal(fetchMock.mock.callCount(), 1)
})

test('times out while pending and reports only safe fields', async () => {
  respondWith(() => statusResponse('pending'))

  await assert.rejects(pollUntilComplete(world, options), (error) => {
    assert.match(error.message, /did not complete within 0\.2s/)
    assert.match(error.message, /uploadStatus: pending, stage: scan/)
    assert.match(error.message, /uploadId: upload-1, trace\.id: qa-trace/)
    assert.ok(!error.message.includes(IDENTITY))
    return true
  })
})

test('a slow response cannot run past the polling time', async () => {
  mock.method(
    globalThis,
    'fetch',
    (url, { signal }) =>
      new Promise((resolve, reject) => {
        const keepAlive = setTimeout(resolve, 5000)
        signal.addEventListener('abort', () => {
          clearTimeout(keepAlive)
          reject(signal.reason)
        })
      })
  )
  const start = Date.now()

  await assert.rejects(
    pollUntilComplete(world, { timeoutMs: 100, intervalMs: 10 }),
    /did not complete within 0\.1s/
  )
  assert.ok(Date.now() - start < 1000)
})

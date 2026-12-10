import { test, beforeEach, afterEach, mock } from 'node:test'
import { strict as assert } from 'node:assert'

process.env.COGNITO_TOKEN_URL = 'https://cognito.test/token'
process.env.COGNITO_CLIENT_ID = 'client'
process.env.COGNITO_CLIENT_SECRET = 'secret'

let importCount = 0

// A fresh import gives a fresh token cache.
const freshAuth = () => import(`./auth.js?run=${importCount++}`)

const tokenResponse = (token, expiresIn = 3600) =>
  new Response(JSON.stringify({ access_token: token, expires_in: expiresIn }))

beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: 0 })
})

afterEach(() => {
  mock.timers.reset()
  mock.restoreAll()
})

test('reuses the token while it is valid', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () =>
    tokenResponse('token-1')
  )
  const { getAuthToken } = await freshAuth()

  assert.equal(await getAuthToken(), 'token-1')
  assert.equal(await getAuthToken(), 'token-1')
  assert.equal(fetchMock.mock.callCount(), 1)
})

test('concurrent callers share one token request', async () => {
  const fetchMock = mock.method(globalThis, 'fetch', async () =>
    tokenResponse('token-1')
  )
  const { getAuthToken } = await freshAuth()

  const tokens = await Promise.all([getAuthToken(), getAuthToken()])

  assert.deepEqual(tokens, ['token-1', 'token-1'])
  assert.equal(fetchMock.mock.callCount(), 1)
})

test('does not reuse a token for a different Cognito client', async () => {
  let count = 0
  const fetchMock = mock.method(globalThis, 'fetch', async () =>
    tokenResponse(`token-${++count}`)
  )
  const { getAuthToken } = await freshAuth()

  assert.equal(await getAuthToken(), 'token-1')
  assert.equal(await getAuthToken('other-client', 'other-secret'), 'token-2')
  assert.equal(await getAuthToken(), 'token-1')
  assert.equal(fetchMock.mock.callCount(), 2)
})

test('gets a new token once it is within 60 seconds of expiring', async () => {
  let count = 0
  const fetchMock = mock.method(globalThis, 'fetch', async () =>
    tokenResponse(`token-${++count}`, 120)
  )
  const { getAuthToken } = await freshAuth()

  assert.equal(await getAuthToken(), 'token-1')

  mock.timers.tick(59 * 1000)
  assert.equal(await getAuthToken(), 'token-1')

  mock.timers.tick(2 * 1000)
  assert.equal(await getAuthToken(), 'token-2')
  assert.equal(fetchMock.mock.callCount(), 2)
})

test('recovers after a rejected token request', async () => {
  let count = 0
  mock.method(globalThis, 'fetch', async () =>
    ++count === 1
      ? new Response('denied', { status: 500 })
      : tokenResponse('token-2')
  )
  const { getAuthToken } = await freshAuth()

  await assert.rejects(getAuthToken(), /Failed to get Cognito token: 500/)
  assert.equal(await getAuthToken(), 'token-2')
})

import { Given, When, Then } from '@cucumber/cucumber'
import { strict as assert } from 'assert'
import { getAuthToken } from '../../fixtures/auth.js'
import {
  apiRequest,
  unauthenticatedRequest
} from '../../fixtures/api-client.js'

// Replaces ${NAME} in a path with the environment variable of that name, so features
// can use shared test data such as ${TEST_USER_SBI} without hard-coding it.
const resolveEnvPlaceholders = (path) =>
  path.replace(/\$\{(\w+)\}/g, (_match, name) => {
    const value = process.env[name]
    if (!value) {
      throw new Error(`${name} is required for the path ${path}`)
    }
    return value
  })

Given('I have a token for a client not on the allowlist', async function () {
  const clientId = process.env.COGNITO_NON_ALLOWLISTED_CLIENT_ID
  const clientSecret = process.env.COGNITO_NON_ALLOWLISTED_CLIENT_SECRET

  if (!clientId || !clientSecret) {
    throw new Error(
      'COGNITO_NON_ALLOWLISTED_CLIENT_ID and COGNITO_NON_ALLOWLISTED_CLIENT_SECRET are required'
    )
  }

  this.token = await getAuthToken(clientId, clientSecret)
})

Given('I use {string} authentication', function (authentication) {
  if (authentication === 'no token') {
    this.token = null
    return
  }

  if (authentication !== 'token') {
    throw new Error(`Unsupported authentication type: ${authentication}`)
  }
})

Given(
  'I set the x-cdp-request-id header to {int} characters',
  function (length) {
    this.cdpRequestId = 'a'.repeat(length)
  }
)

When('I request the {string} route', async function (route) {
  const headers = {}
  if (this.cdpRequestId) {
    headers['x-cdp-request-id'] = this.cdpRequestId
  }

  let path
  if (route === 'blob') {
    path = `/api/v1/blob/${this.fileId || '00000000-0000-0000-0000-000000000000'}`
  } else if (route === 'metadata') {
    const sbi = process.env.TEST_USER_SBI
    if (!sbi) {
      throw new Error('TEST_USER_SBI is required to request metadata')
    }
    path = `/api/v1/metadata/sbi/${sbi}`
  } else {
    throw new Error(`Unsupported route: ${route}`)
  }

  this.response = this.token
    ? await apiRequest(this, path, { headers })
    : await unauthenticatedRequest(this, path, { headers })
  this.responseBody = await this.response.json().catch(() => null)
})

When('I send a GET request to {string}', async function (path) {
  const headers = {}
  if (this.cdpRequestId) {
    headers['x-cdp-request-id'] = this.cdpRequestId
  }

  const resolvedPath = resolveEnvPlaceholders(path)
  this.response = this.token
    ? await apiRequest(this, resolvedPath, { headers })
    : await unauthenticatedRequest(this, resolvedPath, { headers })
  this.responseBody = await this.response.json().catch(() => null)
})

When(
  'I send a GET request to {string} without an auth token',
  async function (path) {
    const headers = {}
    if (this.cdpRequestId) {
      headers['x-cdp-request-id'] = this.cdpRequestId
    }

    this.response = await unauthenticatedRequest(
      this,
      resolveEnvPlaceholders(path),
      { headers }
    )
    this.responseBody = await this.response.json().catch(() => null)
  }
)

When('I request the next metadata page', async function () {
  const { page } = this.responseBody
  assert.ok(
    page.hasMore && page.nextCursor,
    `Expected a further page to request. Page: ${JSON.stringify(page)}`
  )

  const url = new URL(this.response.url)
  url.searchParams.set('after', page.nextCursor)
  this.previousResponseBody = this.responseBody
  this.response = await apiRequest(this, `${url.pathname}${url.search}`)
  this.responseBody = await this.response.json().catch(() => null)
})

Then('the response status should be {int}', function (expectedStatus) {
  assert.equal(
    this.response.status,
    expectedStatus,
    `Expected ${expectedStatus}, got ${this.response.status}. Body: ${JSON.stringify(this.responseBody)}`
  )
})

Then(
  'the response should be a {int} {string} error with message {string}',
  function (statusCode, error, message) {
    const body = this.responseBody ?? {}
    assert.deepEqual(
      { statusCode: body.statusCode, error: body.error, message: body.message },
      { statusCode, error, message }
    )
  }
)

Then(
  'the response header {string} should be {string}',
  function (name, expectedValue) {
    assert.equal(this.response.headers.get(name), expectedValue)
  }
)

Then(
  'the response should be a metadata page of size {int}',
  function (pageSize) {
    const { data, page } = this.responseBody
    assert.ok(Array.isArray(data), 'Expected data to be an array')
    assert.ok(data.length > 0, 'Expected at least one record')
    assert.ok(
      data.length <= pageSize,
      `Expected at most ${pageSize} records, got ${data.length}`
    )
    assert.equal(page.pageSize, pageSize)
    assert.equal(page.count, data.length)

    if (page.hasMore) {
      assert.equal(
        data.length,
        pageSize,
        'Expected a full page when hasMore is true'
      )
      assert.equal(
        page.nextCursor,
        data.at(-1)._id,
        'Expected nextCursor to be the _id of the last record'
      )
    } else {
      assert.equal(page.nextCursor, null)
    }
  }
)

Then(
  'the response should be an empty metadata page of size {int}',
  function (pageSize) {
    assert.deepEqual(this.responseBody, {
      data: [],
      page: { pageSize, count: 0, hasMore: false, nextCursor: null }
    })
  }
)

Then(
  'each metadata record should have exactly the keys {string}',
  function (keys) {
    const expectedKeys = keys
      .split(',')
      .map((key) => key.trim())
      .sort()
    for (const record of this.responseBody.data) {
      assert.deepEqual(Object.keys(record).sort(), expectedKeys)
    }
  }
)

Then('each metadata record should be for the requested SBI', function () {
  const sbi = Number(new URL(this.response.url).pathname.split('/').at(-1))
  // The SBI is a real test identity, so a mismatch is reported without its value.
  for (const record of this.responseBody.data) {
    assert.ok(
      record.metadata.sbi === sbi,
      'Expected every record to be for the requested SBI'
    )
  }
})

// _id is a MongoDB ObjectId as fixed-length lowercase hex, so string order is _id order.
Then('the metadata records should be ordered newest first', function () {
  const ids = this.responseBody.data.map((record) => record._id)
  ids.slice(1).forEach((id, index) => {
    assert.ok(
      ids[index] > id,
      `Expected records in descending _id order, got ${ids.join(', ')}`
    )
  })
})

Then(
  'every metadata record should be older than the previous page',
  function () {
    const cursor = this.previousResponseBody.page.nextCursor
    for (const { _id: id } of this.responseBody.data) {
      assert.ok(
        id < cursor,
        `Expected ${id} to be older than the cursor ${cursor}`
      )
    }
  }
)

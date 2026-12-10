import { Given, When, Then } from '@cucumber/cucumber'
import { strict as assert } from 'assert'
import { getAuthToken } from '../../fixtures/auth.js'
import {
  apiRequest,
  unauthenticatedRequest
} from '../../fixtures/api-client.js'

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

  this.response = this.token
    ? await apiRequest(this, path, { headers })
    : await unauthenticatedRequest(this, path, { headers })
  this.responseBody = await this.response.json().catch(() => null)
})

When(
  'I send a GET request to {string} without an auth token',
  async function (path) {
    const headers = {}
    if (this.cdpRequestId) {
      headers['x-cdp-request-id'] = this.cdpRequestId
    }

    this.response = await unauthenticatedRequest(this, path, { headers })
    this.responseBody = await this.response.json().catch(() => null)
  }
)

Then('the response status should be {int}', function (expectedStatus) {
  assert.equal(
    this.response.status,
    expectedStatus,
    `Expected ${expectedStatus}, got ${this.response.status}. Body: ${JSON.stringify(this.responseBody)}`
  )
})

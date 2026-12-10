import { Given, When, Then } from '@cucumber/cucumber'
import { strict as assert } from 'assert'
import { buildInitiatePayload } from '../../fixtures/initiate-payload.js'
import { bearer, unauthenticatedRequest } from '../../fixtures/api-client.js'
import {
  decodeClaims,
  signWithLocalKey,
  tamperSignature
} from '../../fixtures/jwt.js'

const MALFORMED_ID = '00000000-0000-0000-0000-000000000000'

const authHeaders = (world) =>
  world.authTestToken ? bearer(world.authTestToken) : {}

Given('I have no auth token', function () {
  this.authTestToken = null
})

Given('I have an invalid auth token', function () {
  this.authTestToken = 'this-is-not-a-real-token'
})

Given('I have an auth token with a tampered signature', function () {
  this.authTestToken = tamperSignature(this.token)
})

Given(
  'I have an auth token from another Cognito user pool signed with an untrusted key',
  function () {
    const { iss } = decodeClaims(this.token)
    this.authTestToken = signWithLocalKey(this.token, {
      iss: `${iss.slice(0, iss.lastIndexOf('_'))}_UntrustedPool`
    })
  }
)

When('I attempt to initiate an upload session', async function () {
  this.authResponse = await unauthenticatedRequest(
    this,
    '/api/v1/uploader/initiate',
    {
      method: 'POST',
      headers: authHeaders(this),
      json: buildInitiatePayload()
    }
  )
})

When('I attempt to check the status of a fake upload', async function () {
  this.authResponse = await unauthenticatedRequest(
    this,
    `/api/v1/uploader/status/${MALFORMED_ID}`,
    { headers: authHeaders(this) }
  )
})

When('I attempt to retrieve a blob for a fake file id', async function () {
  this.authResponse = await unauthenticatedRequest(
    this,
    `/api/v1/blob/${MALFORMED_ID}`,
    { headers: authHeaders(this) }
  )
})

const readAuthResponse = async (world) => {
  const response = world.authResponse ?? world.response
  const body = world.authResponse
    ? await world.authResponse.json().catch(() => null)
    : world.responseBody
  return {
    response,
    body,
    details: `Got ${response.status}: ${JSON.stringify(body)}`
  }
}

// Passes whether the public API gateway or the service rejected the request. The
// gateway runs its own Cognito authoriser on some routes and answers before the
// service is reached, so this does not prove the reason for the rejection.
Then('the auth response should be a 401 rejection', async function () {
  const { response, body, details } = await readAuthResponse(this)

  assert.equal(response.status, 401, details)

  if (response.headers.get('x-amzn-errortype') === 'UnauthorizedException') {
    assert.deepEqual(body, { message: 'Unauthorized' }, details)
    return
  }

  assert.equal(body?.statusCode, 401, details)
  assert.equal(body.error, 'Unauthorized', details)
})

// The service must have answered, so the message is its own. This needs the internal
// URL: the public gateway can reject the request first with a generic message.
Then(
  'the auth response should be a 401 Unauthorized error with message {string}',
  async function (expectedMessage) {
    const { response, body, details } = await readAuthResponse(this)

    assert.equal(response.status, 401, details)
    assert.notEqual(
      response.headers.get('x-amzn-errortype'),
      'UnauthorizedException',
      `The gateway rejected the request before the service was reached. ${details}`
    )
    assert.equal(body?.statusCode, 401, details)
    assert.equal(body.error, 'Unauthorized', details)
    assert.equal(body.message, expectedMessage, details)
  }
)

import { Given, When, Then } from '@cucumber/cucumber'
import { strict as assert } from 'assert'
import { randomUUID } from 'crypto'
import {
  buildCallbackPayload,
  testSbi
} from '../../fixtures/callback-payload.js'
import { setPath, deletePath } from '../../fixtures/object-path.js'
import { getMetadataRecords } from '../../fixtures/metadata-by-sbi.js'
import {
  apiRequest,
  unauthenticatedRequest
} from '../../fixtures/api-client.js'

// Sends a raw body so malformed and oversized requests can be tested. The body is
// read as text first because anything in front of the service may not answer in JSON.
const postRawCallback = async (world, body) => {
  const response = await fetch(`${world.baseUrl}/api/v1/callback`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${world.token}`
    },
    body
  })
  const text = await response.text()
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    parsed = { rawText: text.slice(0, 500) }
  }
  world.callbackResponse = response
  world.callbackResponseBody = parsed
}

// A record written by the test is among the newest for the shared test SBI, so the
// first page (100 records by default) is enough to show whether it was stored.
const getNewestTestSbiRecords = (world) =>
  getMetadataRecords({
    baseUrl: world.baseUrl,
    token: world.token,
    sbi: testSbi(),
    maxPages: 1
  })

const fileIdsIn = (form) =>
  Object.values(form ?? {})
    .flat()
    .filter((value) => value && typeof value === 'object' && value.fileId)
    .map((value) => value.fileId)

Given('a valid callback payload with a single complete file', function () {
  this.callbackPayload = buildCallbackPayload()
})

Given('a callback payload with the sbi field missing', function () {
  const payload = buildCallbackPayload()
  delete payload.metadata.sbi
  this.callbackPayload = payload
})

Given('a valid callback payload with an unexpected field added', function () {
  const payload = buildCallbackPayload()
  payload.unexpectedField = 'should not be here'
  this.callbackPayload = payload
})

When(
  'the callback payload is posted to the object processor',
  async function () {
    this.callbackResponse = await apiRequest(this, '/api/v1/callback', {
      method: 'POST',
      json: this.callbackPayload
    })
    this.callbackResponseBody = await this.callbackResponse.json()
  }
)

When('the same callback payload is posted again', async function () {
  this.secondCallbackResponse = await apiRequest(this, '/api/v1/callback', {
    method: 'POST',
    json: this.callbackPayload
  })
  this.secondCallbackResponseBody = await this.secondCallbackResponse.json()
})

Then('the callback response status should be {int}', function (expectedStatus) {
  assert.equal(
    this.callbackResponse.status,
    expectedStatus,
    `Expected ${expectedStatus}, got ${this.callbackResponse.status}. Body: ${JSON.stringify(this.callbackResponseBody)}`
  )
})

Then('the callback response should confirm metadata was created', function () {
  assert.equal(this.callbackResponseBody.message, 'Metadata created')
  assert.ok(
    this.callbackResponseBody.count >= 1,
    'Expected count to be at least 1'
  )
  assert.ok(
    Array.isArray(this.callbackResponseBody.ids),
    'Expected ids to be an array'
  )
})

Then(
  'the second callback response status should be {int}',
  function (expectedStatus) {
    assert.equal(
      this.secondCallbackResponse.status,
      expectedStatus,
      `Expected ${expectedStatus}, got ${this.secondCallbackResponse.status}`
    )
  }
)

Then(
  'the second callback response should confirm the duplicate was ignored',
  function () {
    assert.equal(
      this.secondCallbackResponseBody.message,
      'Duplicate callback ignored'
    )
  }
)

Then(
  'only one record should exist in MongoDB for that fileId',
  async function () {
    const sbi = this.callbackPayload.metadata.sbi
    const fileId = this.callbackPayload.form['file-upload-1'].fileId

    const isUploadedFile = (record) => record.file.fileId === fileId
    const records = await getMetadataRecords({
      baseUrl: this.baseUrl,
      token: this.token,
      traceId: this.traceId,
      sbi,
      until: isUploadedFile
    })
    const matchingRecords = records.filter(isUploadedFile)

    assert.equal(
      matchingRecords.length,
      1,
      `Expected exactly 1 record for fileId ${fileId}, got ${matchingRecords.length}`
    )
  }
)

Then(
  'the callback response body should indicate validation failure',
  function () {
    assert.equal(
      this.callbackResponseBody.message,
      'Validation failure persisted',
      `Expected 'Validation failure persisted', got '${this.callbackResponseBody.message}'`
    )
  }
)

Given(
  'a valid callback payload with {string} set to JSON {string}',
  function (path, rawValue) {
    this.callbackPayload = setPath(
      buildCallbackPayload(),
      path,
      JSON.parse(rawValue)
    )
  }
)

Given('a valid callback payload without {string}', function (path) {
  this.callbackPayload = deletePath(buildCallbackPayload(), path)
})

Given(
  'a valid callback payload with two files under the same field name',
  function () {
    const payload = buildCallbackPayload()
    const firstFile = payload.form['file-upload-1']
    const secondFileId = randomUUID()

    payload.form['file-upload-1'] = [
      firstFile,
      {
        ...firstFile,
        fileId: secondFileId,
        filename: 'evidence-2.pdf',
        s3Key: `scanned/folder/${secondFileId}`
      }
    ]
    this.callbackPayload = payload
  }
)

When(
  'the callback payload is posted to the object processor without an auth token',
  async function () {
    this.callbackResponse = await unauthenticatedRequest(
      this,
      '/api/v1/callback',
      { method: 'POST', json: this.callbackPayload }
    )
    this.callbackResponseBody = await this.callbackResponse.json()
  }
)

Then(
  'the callback response should report {int} records created',
  function (expectedCount) {
    assert.equal(this.callbackResponseBody.message, 'Metadata created')
    assert.equal(
      this.callbackResponseBody.count,
      expectedCount,
      `Expected count ${expectedCount}, got ${this.callbackResponseBody.count}`
    )
    assert.equal(this.callbackResponseBody.ids.length, expectedCount)
  }
)

Then(
  'the stored metadata for that file should not contain a journeyId',
  async function () {
    const sbi = this.callbackPayload.metadata.sbi
    const fileId = this.callbackPayload.form['file-upload-1'].fileId

    const isUploadedFile = (item) => item.file.fileId === fileId
    const records = await getMetadataRecords({
      baseUrl: this.baseUrl,
      token: this.token,
      traceId: this.traceId,
      sbi,
      until: isUploadedFile
    })
    const record = records.find(isUploadedFile)

    assert.ok(record, `Expected to find persisted record for fileId ${fileId}`)
    assert.ok(
      !('journeyId' in record.metadata),
      `Expected no journeyId in stored metadata, got: ${JSON.stringify(record.metadata)}`
    )
  }
)

When(
  'the same callback payload is posted again with a new file added',
  async function () {
    const newFileId = randomUUID()
    this.newFileId = newFileId
    const payload = structuredClone(this.callbackPayload)
    payload.form['file-upload-2'] = {
      ...payload.form['file-upload-1'],
      fileId: newFileId,
      filename: 'evidence-2.pdf',
      s3Key: `scanned/folder/${newFileId}`
    }

    this.secondCallbackResponse = await fetch(
      `${this.baseUrl}/api/v1/callback`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.token}`
        },
        body: JSON.stringify(payload)
      }
    )
    this.secondCallbackResponseBody = await this.secondCallbackResponse.json()
  }
)

// Current behaviour: the duplicate key on the known file aborts the whole transaction,
// so the new file in the same callback is dropped. Whether that is right is an open
// product question on FLS1-272.
Then(
  'the new file from the second callback should not be stored',
  async function () {
    const records = await getNewestTestSbiRecords(this)
    const matches = records.filter(
      (record) => record.file.fileId === this.newFileId
    )

    assert.equal(
      matches.length,
      0,
      `Expected no record for the new fileId ${this.newFileId}, got ${matches.length}`
    )
  }
)

Then('no metadata should be stored for that callback', async function () {
  const { submissionId } = this.callbackPayload.metadata
  const fileIds = fileIdsIn(this.callbackPayload.form)
  const records = await getNewestTestSbiRecords(this)
  const matches = records.filter(
    (record) =>
      record.metadata.submissionId === submissionId ||
      fileIds.includes(record.file.fileId)
  )

  assert.equal(
    matches.length,
    0,
    `Expected no stored metadata for submissionId ${submissionId}, got ${matches.length}`
  )
})

Given(
  'a valid callback payload with a filename of {int} characters',
  function (length) {
    const extension = '.pdf'
    this.callbackPayload = setPath(
      buildCallbackPayload(),
      'form.file-upload-1.filename',
      'a'.repeat(length - extension.length) + extension
    )
  }
)

When(
  'a malformed JSON body is posted to the callback endpoint',
  async function () {
    const validBody = JSON.stringify(buildCallbackPayload())
    await postRawCallback(this, validBody.slice(0, -1))
  }
)

When(
  'a callback body larger than 1 MB is posted to the callback endpoint',
  async function () {
    const oneMegabyte = 1024 * 1024
    const payload = buildCallbackPayload()
    payload.metadata.reference = 'x'.repeat(oneMegabyte)
    await postRawCallback(this, JSON.stringify(payload))
  }
)

Then(
  'the callback response should be a {int} {string} error with message {string}',
  function (statusCode, error, message) {
    assert.deepEqual(this.callbackResponseBody, { statusCode, error, message })
  }
)

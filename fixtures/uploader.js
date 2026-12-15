import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { strict as assert } from 'node:assert'
import { apiRequest, request } from './api-client.js'
import { buildInitiatePayload } from './initiate-payload.js'

export const DEFAULT_FIELD = 'file-upload-1'

const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS) || 500
const POLL_TIMEOUT_MS = Number(process.env.POLL_TIMEOUT_MS) || 20 * 1000

const fixtureCache = new Map()

export const readFixture = (filename) => {
  if (!fixtureCache.has(filename)) {
    fixtureCache.set(filename, fs.readFileSync(`fixtures/files/${filename}`))
  }
  return fixtureCache.get(filename)
}

// The fixture PDF padded with spaces to the requested size, built in memory.
export const buildPaddedFile = (sizeInBytes) => {
  const pdf = readFixture('test-document.pdf')
  const buffer = Buffer.alloc(sizeInBytes, 0x20)
  pdf.copy(buffer, 0)
  return buffer
}

export const buildLargeFile = (sizeInMB) =>
  buildPaddedFile(sizeInMB * 1024 * 1024)

// Starts an upload session and stores its URLs on the world. The payload can be
// adjusted first, for example to set a unique reference.
export const initiateUpload = async (world, adjustPayload) => {
  const payload = buildInitiatePayload()
  adjustPayload?.(payload)

  const response = await apiRequest(world, '/api/v1/uploader/initiate', {
    method: 'POST',
    json: payload
  })
  const text = await response.text()
  assert.equal(
    response.status,
    200,
    `Initiate failed: ${response.status} ${text}`
  )

  const { data } = JSON.parse(text)
  world.uploadId = data.uploadId
  world.uploadUrl = data.uploadUrl
  world.statusUrl = data.statusUrl
  return payload
}

// files: [{ filename, content, type, field }]. Without a field, files are named
// file-upload-1, file-upload-2 and so on. The body is built by hand because
// Blob/FormData lower-case the part Content-Type, and CDP Uploader matches the
// declared type case-sensitively (e.g. application/vnd.ms-excel.sheet.macroEnabled.12).
export const postFiles = (world, files, { timeoutMs } = {}) => {
  const boundary = `----fls-test-${randomUUID()}`
  const parts = files.flatMap(({ field, filename, content, type }, index) => [
    Buffer.from(
      `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="${field ?? `file-upload-${index + 1}`}"; filename="${filename}"\r\n` +
        `Content-Type: ${type}\r\n\r\n`
    ),
    Buffer.from(content),
    Buffer.from('\r\n')
  ])

  return request(world.uploadUrl, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
    body: Buffer.concat([...parts, Buffer.from(`--${boundary}--\r\n`)]),
    redirect: 'manual',
    timeoutMs
  })
}

export const expectRedirect = (response) =>
  assert.equal(response.status, 302, `Expected 302, got ${response.status}`)

export const listFiles = (form) => Object.values(form).flat()

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Only these fields are reported, never the response body. The body holds the
// test SBI, CRN and FRN, which would end up in the console and in Allure.
const describeStatus = (world, response, text) => {
  let data
  try {
    data = JSON.parse(text).data
  } catch {
    data = undefined
  }

  return [
    `HTTP ${response.status}`,
    `uploadStatus: ${data?.uploadStatus ?? 'n/a'}`,
    `stage: ${data?.stage ?? 'n/a'}`,
    `uploadId: ${world.uploadId}`,
    `trace.id: ${world.traceId}`
  ].join(', ')
}

// Polls the status endpoint until the upload leaves "pending". A 4xx fails
// immediately, since waiting will not fix it. A 5xx is retried. Each request and
// each wait is capped to the time left, so the whole poll stays within timeoutMs.
export const pollUntilComplete = async (
  world,
  { timeoutMs = POLL_TIMEOUT_MS, intervalMs = POLL_INTERVAL_MS } = {}
) => {
  const deadline = Date.now() + timeoutMs
  let last = 'no response'

  while (deadline - Date.now() > 0) {
    let response
    let text
    try {
      response = await apiRequest(world, world.statusUrl, {
        timeoutMs: deadline - Date.now()
      })
      text = await response.text()
    } catch (error) {
      if (error.name === 'TimeoutError') {
        break
      }
      throw error
    }

    last = describeStatus(world, response, text)

    if (response.status >= 400 && response.status < 500) {
      throw new Error(`Status endpoint returned ${last}`)
    }

    if (response.ok) {
      const body = JSON.parse(text)
      if (body.data && body.data.uploadStatus !== 'pending') {
        return body
      }
    }

    const remaining = deadline - Date.now()
    if (remaining > 0) {
      await sleep(Math.min(intervalMs, remaining))
    }
  }

  throw new Error(
    `Upload did not complete within ${timeoutMs / 1000}s. Last status: ${last}`
  )
}

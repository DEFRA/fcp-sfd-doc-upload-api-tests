import 'dotenv/config'
import { World, setWorldConstructor } from '@cucumber/cucumber'

class UploadWorld extends World {
  constructor(options) {
    super(options)
    this.baseUrl = process.env.OBJECT_PROCESSOR_URL
    this.token = null
    this.traceId = null
    this.uploadId = null
    this.uploadUrl = null
    this.statusUrl = null
    this.fileId = null
    this.statusResponse = null
    this.statusBody = null
    this.uploadedFilenames = null
    this.presignedUrl = null
    this.callbackPayload = null
    this.callbackResponse = null
    this.callbackResponseBody = null
    this.secondCallbackResponse = null
    this.secondCallbackResponseBody = null
    this.authTestToken = null
    this.authResponse = null
    this.uploadResponse = null
    this.invalidInitiatePayload = null
    this.initiateResponse = null
    this.blobResponse = null
    this.specialReference = null
    this.crmReference = null
    this.crmCase = null
    this.crmOnlineSubmissionId = null
    this.initiateResponseBody = null
    this.response = null
    this.responseBody = null
  }
}

setWorldConstructor(UploadWorld)

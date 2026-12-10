import 'dotenv/config'

const EXPIRY_MARGIN_MS = 60 * 1000
const DEFAULT_TOKEN_LIFETIME_SECONDS = 3600
const TOKEN_REQUEST_TIMEOUT_MS = 15 * 1000

const cachedTokens = new Map()
const tokenRequests = new Map()

const requestToken = async (clientId, clientSecret) => {
  const params = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret
  })

  if (process.env.COGNITO_SCOPE) {
    params.append('scope', process.env.COGNITO_SCOPE)
  }

  const response = await fetch(process.env.COGNITO_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params,
    signal: AbortSignal.timeout(TOKEN_REQUEST_TIMEOUT_MS)
  })

  if (!response.ok) {
    const text = await response.text()
    throw new Error(`Failed to get Cognito token: ${response.status} - ${text}`)
  }

  const data = await response.json()
  const lifetimeSeconds = data.expires_in ?? DEFAULT_TOKEN_LIFETIME_SECONDS

  return {
    value: data.access_token,
    expiresAt: Date.now() + lifetimeSeconds * 1000 - EXPIRY_MARGIN_MS
  }
}

// Cache separately for each Cognito client so auth scenarios cannot reuse the
// main test client's token for the non-allowlisted client.
export const getAuthToken = async (
  clientId = process.env.COGNITO_CLIENT_ID,
  clientSecret = process.env.COGNITO_CLIENT_SECRET
) => {
  const cacheKey = JSON.stringify([clientId, clientSecret])
  const cachedToken = cachedTokens.get(cacheKey)

  if (cachedToken && Date.now() < cachedToken.expiresAt) {
    return cachedToken.value
  }

  let tokenRequest = tokenRequests.get(cacheKey)
  if (!tokenRequest) {
    tokenRequest = requestToken(clientId, clientSecret)
      .then((token) => {
        cachedTokens.set(cacheKey, token)
        return token
      })
      .finally(() => {
        tokenRequests.delete(cacheKey)
      })
    tokenRequests.set(cacheKey, tokenRequest)
  }

  return (await tokenRequest).value
}

import { createSign, generateKeyPairSync, randomUUID } from 'node:crypto'

const TOKEN_LIFETIME_SECONDS = 3600

const decodeSegment = (segment) =>
  JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'))

const encodeSegment = (value) =>
  Buffer.from(JSON.stringify(value)).toString('base64url')

export const decodeClaims = (token) => decodeSegment(token.split('.')[1])

// Keeps the header and claims exactly as issued and changes one byte of the signature.
export const tamperSignature = (token) => {
  const [header, payload, signature] = token.split('.')
  const signatureBytes = Buffer.from(signature, 'base64url')
  signatureBytes[0] ^= 0xff
  return `${header}.${payload}.${signatureBytes.toString('base64url')}`
}

// Copies the header and claims of a real token, overrides some claims and signs it
// with a new RS256 key that is not in any trusted JWKS. The real `kid` is kept so
// the service finds a key and goes on to check the claims, not just the key id.
export const signWithLocalKey = (token, claimOverrides = {}) => {
  const [header, payload] = token.split('.', 2).map(decodeSegment)
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const now = Math.floor(Date.now() / 1000)

  const signingInput = [
    encodeSegment({ ...header, alg: 'RS256' }),
    encodeSegment({
      ...payload,
      iat: now,
      exp: now + TOKEN_LIFETIME_SECONDS,
      jti: randomUUID(),
      ...claimOverrides
    })
  ].join('.')

  const signature = createSign('RSA-SHA256')
    .update(signingInput)
    .sign(privateKey)
    .toString('base64url')

  return `${signingInput}.${signature}`
}

// Microsoft identity: device-code sign-in and refresh-token redemption, both against the public
// client Microsoft Graph Command Line Tools. No client secret, no app registration on our side.
import type { DeviceLogin } from './protocol'

/** Microsoft Graph Command Line Tools: a public client authorized for Graph delegated scopes. */
export const DEFAULT_CLIENT_ID = '14d82eec-204b-4c2f-b7e8-296a70dab67e'

const SCOPES = [
  'offline_access',
  'openid',
  'profile',
  'https://graph.microsoft.com/Mail.Read',
  'https://graph.microsoft.com/Chat.Read'
].join(' ')

export type GraphAuth = { tenant: string; clientId: string }

export type TokenSet = { accessToken: string; refreshToken: string; expiresAt: number }

function authority(auth: GraphAuth): string {
  const tenant = auth.tenant.trim() || 'organizations'
  return `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0`
}

async function postForm(url: string, form: Record<string, string>): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
    signal: AbortSignal.timeout(20_000)
  })
  const payload = (await response.json()) as Record<string, unknown>
  if (!response.ok) {
    const code = String(payload.error ?? response.status)
    const description = String(payload.error_description ?? '').split('\n')[0]
    throw new Error(`${code}: ${description}`)
  }
  return payload
}

function toTokenSet(payload: Record<string, unknown>, previousRefreshToken: string): TokenSet {
  const accessToken = String(payload.access_token ?? '')
  const refreshToken = String(payload.refresh_token ?? '') || previousRefreshToken
  const expiresIn = Number(payload.expires_in ?? 3600)
  return { accessToken, refreshToken, expiresAt: Date.now() + expiresIn * 1000 }
}

/** Starts the device-code flow: the person opens the URL and types the code. */
export async function beginDeviceLogin(auth: GraphAuth): Promise<DeviceLogin & { deviceCode: string }> {
  const payload = await postForm(`${authority(auth)}/devicecode`, {
    client_id: auth.clientId,
    scope: SCOPES
  })
  const expiresIn = Number(payload.expires_in ?? 900)
  return {
    userCode: String(payload.user_code ?? ''),
    verificationUri: String(payload.verification_uri ?? 'https://microsoft.com/devicelogin'),
    expiresAt: Date.now() + expiresIn * 1000,
    intervalSeconds: Number(payload.interval ?? 5),
    message: String(payload.message ?? ''),
    deviceCode: String(payload.device_code ?? '')
  }
}

export type PollErrorCode = 'expired' | 'declined' | 'invalid' | 'failed'

export type PollOutcome =
  | { status: 'pending' }
  | { status: 'error'; code: PollErrorCode; detail: string }
  | { status: 'done'; tokens: TokenSet }

/** One poll of the token endpoint for a device code the person is approving. */
export async function pollDeviceLogin(
  auth: GraphAuth,
  deviceCode: string
): Promise<PollOutcome> {
  try {
    const payload = await postForm(`${authority(auth)}/token`, {
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      client_id: auth.clientId,
      device_code: deviceCode
    })
    return { status: 'done', tokens: toTokenSet(payload, '') }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (message.startsWith('authorization_pending') || message.startsWith('slow_down')) {
      return { status: 'pending' }
    }
    if (message.startsWith('expired_token')) {
      return { status: 'error', code: 'expired', detail: message }
    }
    if (message.startsWith('authorization_declined')) {
      return { status: 'error', code: 'declined', detail: message }
    }
    if (message.startsWith('invalid_grant')) {
      return { status: 'error', code: 'invalid', detail: message }
    }
    return { status: 'error', code: 'failed', detail: message }
  }
}

/** App-only token: the registration's own identity, for the application permissions it holds. */
export async function clientCredentialsToken(auth: GraphAuth, clientSecret: string): Promise<TokenSet> {
  const payload = await postForm(`${authority(auth)}/token`, {
    grant_type: 'client_credentials',
    client_id: auth.clientId,
    client_secret: clientSecret,
    scope: 'https://graph.microsoft.com/.default'
  })
  return toTokenSet(payload, '')
}

/** The application permissions an app-only token carries; empty means none were granted. */
export function tokenRoles(accessToken: string): string[] {
  try {
    const payload = accessToken.split('.')[1]
    if (!payload) return []
    const padded = payload + '='.repeat((4 - (payload.length % 4)) % 4)
    const claims = JSON.parse(atob(padded.replace(/-/g, '+').replace(/_/g, '/'))) as {
      roles?: unknown
    }
    return Array.isArray(claims.roles) ? claims.roles.map(String) : []
  } catch {
    return []
  }
}

/** Trades a stored refresh token for a fresh access token (and a rotated refresh token). */
export async function refreshAccessToken(auth: GraphAuth, refreshToken: string): Promise<TokenSet> {
  const payload = await postForm(`${authority(auth)}/token`, {
    grant_type: 'refresh_token',
    client_id: auth.clientId,
    refresh_token: refreshToken,
    scope: SCOPES
  })
  return toTokenSet(payload, refreshToken)
}

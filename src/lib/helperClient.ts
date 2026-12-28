export const HELPER_DEFAULT_PORT = 48912
export const HELPER_BASE_URL = `http://127.0.0.1:${HELPER_DEFAULT_PORT}`
export const HELPER_APK_DOWNLOAD_URL = ''
export const HELPER_DEEP_LINK = ''

export interface HelperHealthState {
  connected: boolean
  checking: boolean
  version?: string
  port: number
  capabilities: string[]
  tokenCached?: boolean
  requests?: number
  lanUrl?: string | null
  baseUrl?: string
}

const DISCONNECTED_STATE: HelperHealthState = {
  connected: false,
  checking: false,
  port: HELPER_DEFAULT_PORT,
  capabilities: [],
}

export function getCustomHelperUrl(): string | null {
  return null
}

export function setCustomHelperUrl(_raw: string | null): string | null {
  return null
}

export function isHelperApkActive(): boolean {
  return false
}

export function getHelperBaseUrl(): string {
  return HELPER_BASE_URL
}

export function isLocalHelperUrl(_url: string | undefined | null): boolean {
  return false
}

export function getHelperState(): HelperHealthState {
  return DISCONNECTED_STATE
}

export function helperHas(_cap: string): boolean {
  return false
}

export async function probeHelperApk(_force = false): Promise<boolean> {
  return false
}

export function ensureHelperProbeLoop(): void {}

export function useHelperApk(): HelperHealthState {
  return DISCONNECTED_STATE
}

export function helperProxyUrl(
  targetUrl: string,
  _referer?: string,
  _download = false,
  _filename?: string
): string {
  return targetUrl
}

export function helperFetchUrl(targetUrl: string, _opts?: string | { referer?: string; origin?: string; headers?: Record<string, string> }): string {
  return targetUrl
}

export function launchHelperApp(): void {}

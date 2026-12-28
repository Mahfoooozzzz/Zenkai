export const LATEST_EXTENSION_VERSION = '1.3.0'

export type CompanionMode = 'apk' | 'extension' | null

export interface CompanionInfo {
  installed: boolean
  mode: CompanionMode
  apkConnected: boolean
  apkVersion?: string
  extensionInstalled: boolean
  helperUrl?: string
  lanUrl?: string | null
  version?: string
  isOutdated: boolean
  capabilities?: string[]
}

export function isVersionOlder(_current?: string, _latest: string = LATEST_EXTENSION_VERSION): boolean {
  return false
}

export function isExtensionActive(): boolean {
  return false
}

export function extensionHas(_cap: string): boolean {
  return false
}

export function companionHas(_cap: string): boolean {
  return false
}

export function isCompanionActive(): boolean {
  return false
}

const DISCONNECTED: CompanionInfo = {
  installed: false,
  mode: null,
  apkConnected: false,
  extensionInstalled: false,
  isOutdated: false,
  capabilities: [],
}

export function useCompanion(): CompanionInfo {
  return DISCONNECTED
}

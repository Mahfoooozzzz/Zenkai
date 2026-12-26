import React, { useMemo } from 'react'
import {
  FONT_STYLES,
  NAME_COLORS,
} from '../../lib/ascension/types'
import { cn } from '../../lib/utils'
import { ZenkaiCoinText, isCoinEffect } from './ZenkaiCoinText'
import { isLevel, isStandard, styleKey } from './zenkaiEffects'

export interface TextEffectRendererProps {
  text: string
  effectId?: string | null
  fontId?: string | null
  colorId?: string | null
  className?: string
  fallbackClass?: string
}

// ============================================================================
// MAIN COMPONENT: TextEffectRenderer
// ============================================================================
export const TextEffectRenderer: React.FC<TextEffectRendererProps> = ({
  text,
  effectId = 'none',
  fontId = 'default',
  colorId = 'default',
  className = '',
  fallbackClass = '',
}) => {
  const font = useMemo(() => FONT_STYLES.find((f) => f.id === fontId), [fontId])
  const nameColor = useMemo(() => NAME_COLORS.find((c) => c.id === colorId), [colorId])

  const colorClass = nameColor?.cssClass || ''
  const fontFamily = font?.fontFamily || "'Outfit', sans-serif"
  const letterSpacing = font?.letterSpacing || 'normal'

  if (effectId && (isCoinEffect(effectId) || isLevel(effectId) || isStandard(effectId))) {
    const tints: Record<string, string> = { crimson: '#ef4444', cyan: '#00f0ff', emerald: '#10b981', amber: '#f59e0b', purple: '#a855f7', rose: '#f43f5e', glacial: '#38bdf8' }
    const fontStyle = styleKey(effectId) === 'synthwave' ? 'italic' : undefined
    return <ZenkaiCoinText text={text} effectId={effectId} tint={tints[colorId ?? '']} className={className} style={{ fontFamily, letterSpacing, fontStyle }} />
  }

  return <span className={cn('inline-block select-none', colorClass || fallbackClass, className)} style={{ fontFamily, letterSpacing }}>{text}</span>
}

export default TextEffectRenderer

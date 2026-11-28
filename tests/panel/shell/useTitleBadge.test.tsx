import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { I18nProvider } from '../../../src/i18n/I18nContext'
import { useTitleBadge } from '../../../src/panel/shell/useTitleBadge'

const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>

afterEach(() => {
  document.title = ''
  localStorage.clear()
})

describe('useTitleBadge', () => {
  it('pone la cantidad entre paréntesis delante del título de la estación (RF41)', () => {
    renderHook(() => useTitleBadge(3, 'kitchen'), { wrapper })
    expect(document.title).toBe('(3) Cocina · Fogón')
  })

  it('con 0 no lleva número y usa el nombre de la otra estación (triangulación)', () => {
    renderHook(() => useTitleBadge(0, 'floor'), { wrapper })
    expect(document.title).toBe('Salón · Fogón')
  })

  it('actualiza al cambiar la cantidad y restaura el título original al desmontar', () => {
    document.title = 'Original'
    const { rerender, unmount } = renderHook(({ n }) => useTitleBadge(n, 'kitchen'), { wrapper, initialProps: { n: 1 } })
    expect(document.title).toBe('(1) Cocina · Fogón')
    rerender({ n: 0 })
    expect(document.title).toBe('Cocina · Fogón')
    unmount()
    expect(document.title).toBe('Original')
  })
})

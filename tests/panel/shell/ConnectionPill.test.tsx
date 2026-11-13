import { act, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ConnectionPill } from '../../../src/panel/shell/ConnectionPill'
import { formatTime } from '../../../src/i18n/format'
import { createFakeRealtimeStatus } from '../../fixtures/fakeRealtimeStatus'
import { expectNoA11yViolations, renderPanelAuth } from '../../panelUtils'

const UPDATED = Date.parse('2026-10-11T21:04:00.000Z')

describe('ConnectionPill (RF50)', () => {
  it('muestra "En vivo" solo con la conexión en vivo, sin hora de actualización', () => {
    renderPanelAuth(<ConnectionPill updatedAt={UPDATED} />, { realtime: createFakeRealtimeStatus('live') })
    const pill = screen.getByRole('status')
    expect(pill).toHaveTextContent('En vivo')
    expect(pill).not.toHaveTextContent('Actualizado')
  })

  it('reconectando: "Reconectando…" con "Actualizado {hora}"', () => {
    renderPanelAuth(<ConnectionPill updatedAt={UPDATED} />, { realtime: createFakeRealtimeStatus('connecting') })
    const pill = screen.getByRole('status')
    expect(pill).toHaveTextContent('Reconectando…')
    expect(pill).toHaveTextContent(`Actualizado ${formatTime(new Date(UPDATED).toISOString(), 'es')}`)
    expect(pill).not.toHaveTextContent('En vivo')
  })

  it('sin conexión: "Sin conexión" con la hora, y vuelve a "En vivo" al reconectar', () => {
    const realtime = createFakeRealtimeStatus('offline')
    renderPanelAuth(<ConnectionPill updatedAt={UPDATED} />, { realtime })
    expect(screen.getByRole('status')).toHaveTextContent('Sin conexión')
    expect(screen.getByRole('status')).toHaveTextContent('Actualizado')

    act(() => realtime.setStatus('live'))
    expect(screen.getByRole('status')).toHaveTextContent('En vivo')
    expect(screen.getByRole('status')).not.toHaveTextContent('Sin conexión')
  })

  it('si todavía no hubo ninguna carga no inventa una hora', () => {
    renderPanelAuth(<ConnectionPill updatedAt={null} />, { realtime: createFakeRealtimeStatus('offline') })
    expect(screen.getByRole('status')).toHaveTextContent('Sin conexión')
    expect(screen.getByRole('status')).not.toHaveTextContent('Actualizado')
  })

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = renderPanelAuth(<ConnectionPill updatedAt={UPDATED} />, { realtime: createFakeRealtimeStatus('offline') })
    await expectNoA11yViolations(container)
  })
})

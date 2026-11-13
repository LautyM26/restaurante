import { screen } from '@testing-library/react'
import { PanelApp } from '../../src/panel/PanelApp'
import { expectNoA11yViolations, renderPanel } from '../panelUtils'

describe('PanelApp (entrada provisoria)', () => {
  it('renderiza un main con el título del panel', () => {
    renderPanel(<PanelApp />)
    const main = screen.getByRole('main')
    expect(main.querySelector('h1')?.textContent).toBe('Panel · Fogón')
    expect(screen.getAllByRole('main')).toHaveLength(1)
  })

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = renderPanel(<PanelApp />)
    await expectNoA11yViolations(container)
  })
})

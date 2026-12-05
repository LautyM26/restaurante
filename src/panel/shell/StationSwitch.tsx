// Cambio de estación desde la barra (RF11): un SegmentedControl de la 001. Solo cambia el valor del contexto, así
// que nada se desmonta ni se recarga.
import type { Station } from '../../domain/board'
import { useI18n } from '../../i18n/I18nContext'
import { SegmentedControl } from '../../ui/SegmentedControl'
import { useStation } from '../station/StationContext'

export function StationSwitch() {
  const { t } = useI18n()
  const { station, setStation } = useStation()
  const options: { value: Station; label: string }[] = [
    { value: 'kitchen', label: t('panel.station.kitchen') },
    { value: 'floor', label: t('panel.station.floor') },
  ]
  // Sin estación (no ocurre bajo StationGate) el grupo queda sin selección.
  return <SegmentedControl label={t('panel.station.label')} value={station ?? ('' as Station)} options={options} onChange={setStation} />
}

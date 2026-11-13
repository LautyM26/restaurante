// Constantes de la aplicación. Un solo lugar para los valores de negocio.
export const RESTAURANT = { name: 'Fogón', currency: 'ARS' } as const

/** Cantidad máxima por línea del pedido. */
export const MAX_QTY = 20
/** Largo máximo (en caracteres visibles) de la nota de un plato. */
export const NOTE_MAX = 140
/** Largo máximo (en caracteres visibles) de la nota general del pedido. */
export const ORDER_NOTE_MAX = 200
/** Ventana, en horas, de los pedidos que el dispositivo recuerda en "Mis pedidos". */
export const MY_ORDERS_WINDOW_H = 12
/** Ventana, en horas, dentro de la cual el código corto de un pedido no se repite. */
export const CODE_UNIQUE_WINDOW_H = 24
/** Duración del aviso (Toast), en milisegundos. */
export const TOAST_MS = 4000
/** Espera máxima, en milisegundos, de una respuesta al enviar un pedido; vencida, el resultado es desconocido (plan §7.3, regla 7). */
export const SUBMIT_TIMEOUT_MS = 15000
/** Cuánto se ve el resaltado de la CartBar al agregar cuando hay movimiento reducido, en milisegundos. */
export const CART_HIGHLIGHT_MS = 1500

// --- Panel de cocina y salón (Spec 002, plan §2.1) ---
/** Duración de una alerta alta, en milisegundos. */
export const ALERT_HIGH_MS = 10000
/** Duración de una alerta informativa, en milisegundos (igual que el aviso de la carta). */
export const ALERT_INFO_MS = 4000
/** Alertas altas e informativas visibles a la vez; el resto se agrupa. */
export const MAX_VISIBLE_ALERTS = 3
/** Ventana de la ráfaga de pedidos nuevos, en milisegundos (RF37). */
export const BURST_WINDOW_MS = 3000
/** Pedidos nuevos dentro de la ventana a partir de los cuales se agrupan (RF37). */
export const BURST_MIN = 3
/** Separación mínima entre sonidos, en milisegundos (RF43). */
export const SOUND_MIN_GAP_MS = 1000
/** Cada cuánto se repite el sonido de una alerta crítica, en milisegundos (RF44). */
export const CRITICAL_REPEAT_MS = 30000
/** Cuántas veces se repite el sonido de una alerta crítica (RF44). */
export const CRITICAL_REPEAT_MAX = 5
/** Sin conexión durante este tiempo, el aviso se vuelve persistente, en milisegundos (RF51). */
export const OFFLINE_ESCALATE_MS = 30000
/** Cuánto dura "Deshacer" tras avanzar una comanda, en milisegundos [P9]. */
export const UNDO_MS = 5000
/** Cada cuánto se actualiza el reloj del tablero (tiempos y demora), en milisegundos. */
export const NOW_TICK_MS = 15000
/** Margen de `since` al resincronizar, en milisegundos. */
export const RESYNC_OVERLAP_MS = 5000
/** Cuánto se recuerda un movimiento propio para no alertar su eco, en milisegundos. */
export const SELF_ECHO_TTL_MS = 10000
/** El token se renueva con este margen antes de vencer, en milisegundos. */
export const SESSION_REFRESH_LEAD_MS = 60000
/** Vida del token en el mock de ingreso: 15 minutos, en milisegundos. */
export const MOCK_TOKEN_TTL_MS = 15 * 60_000
/** Duración del turno en el mock de ingreso: 12 horas, en milisegundos. */
export const MOCK_SHIFT_MS = 12 * 60 * 60_000
/** Enfriamiento de "Llamar al mozo", en milisegundos [P12]. */
export const CALL_COOLDOWN_MS = 60000

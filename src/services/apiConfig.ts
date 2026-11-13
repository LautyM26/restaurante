// Configuración del servicio compartida por los adaptadores (plan §7.5 C6, K3). El slug del restaurante vive
// SOLO aquí: ninguna pantalla lo importa (el usuario trae su restaurante en la sesión).
export const API_CONFIG = {
  restaurantSlug: 'fogon',
} as const

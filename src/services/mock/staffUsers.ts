// Cuentas del personal de la demostración (plan §7.3). Solo las usa el mock de ingreso; el backend real
// valida contra Supabase Auth. El restaurante es siempre el de `API_CONFIG` (K3): el mock no lo valida.
import { API_CONFIG } from '../apiConfig'
import type { StaffUser } from '../contracts'

export interface MockStaffAccount {
  user: StaffUser
  password: string
}

export const MOCK_STAFF_ACCOUNTS: readonly MockStaffAccount[] = [
  {
    user: {
      id: 'staff-demo',
      name: 'Demo',
      email: 'demo@fogon.test',
      restaurant: { slug: API_CONFIG.restaurantSlug, name: 'Fogón' },
    },
    password: 'fogon',
  },
]

# Verificación final de la spec 002 (T10)

- **Fecha:** 2026-12-01 · **Rama:** `feature/panel-personal`
- **Estado:** cerrada (2026-12-01). Lo automatizable está en verde. **Revisión del usuario en navegador (2026-12-01):** aprobó el panel y la carta en celular y escritorio, el sonido, las alertas críticas y "Llamar al mozo", y los tres puntos abiertos de la T9. No se registraron puntajes de Lighthouse ni mediciones de INP con 60 comandas; quedan como verificación recomendada antes del uso real.

## Resumen

| Punto | Estado |
|---|---|
| Flujo de integración (`tests/panel/flow.test.tsx`) | VERIFICADO (3 tests en verde; mutaciones comprobadas) |
| `npm test` completo y `npm run build` con las dos entradas (`dist/index.html`, `dist/panel.html`) | VERIFICADO (ver reporte del commit) |
| 1. Validación visual por tamaños y movimiento reducido | PENDIENTE: requiere navegador |
| 2. RNF3: Lighthouse y recorrido con teclado | PENDIENTE: requiere navegador |
| 3. RNF4: INP y tareas largas | PENDIENTE: requiere navegador |
| 4. Contrato para el backend (Uriel) | LISTO para revisar |
| 5. Paso manual del usuario (spec §8.7) | LISTA entregada, PENDIENTE de ejecutar |

Qué cubre el flujo de integración: la carta (mesa 12) envía un pedido → Cocina ve la tarjeta y la alerta "Pedido nuevo" → Confirmar, Empezar, Listo (la carta muestra Confirmado, En preparación, Listo para servir) → el Salón recibe "Pedido … listo" → Entregar → la carta muestra "Entregado" y el pedido sale de ambos tableros. Segundo caso: cancelación en preparación desde otro dispositivo → `alertdialog` crítico en Cocina con "Entendido". Tercero [P12]: la carta llama al mozo ("Avisamos al mozo", botón apagado) → el Salón ve la llamada → "Atendida" la quita. Usa tres instancias de servicios simulados reales (cliente, Cocina, Salón) con el mismo storage y un canal falso compartido, sin latencia. No corre axe dentro del flujo: tres apps en un mismo documento duplican landmarks; cada pantalla ya lo cubre en su test.

---

## 1. Validación visual (PENDIENTE: requiere navegador)

Abrir `npm run dev`; el panel en `http://localhost:5173/panel.html` (demo: `demo@fogon.test` / `fogon`) y la carta en otra pestaña (`/?mesa=12`). Repetir **cada tamaño con y sin** `prefers-reduced-motion` (DevTools → Rendering → Emulate CSS prefers-reduced-motion).

**Tamaños:** 375 × 812, 320 × 640 (solo carta y barra), 768 × 1024, 1024 × 768, 1280 × 800 y 1920 × 1080 (control).

**Pantallas:** ingreso, elección de estación, tablero de Cocina, tablero de Salón, modal crítico (cancelar en preparación con `__demo.setStatus`), pila de avisos (varios pedidos seguidos), franja de llamadas (Salón), carta con "Llamar al mozo".

**Qué mirar:**
- [ ] Sin desplazamiento horizontal de la página en ningún tamaño (`document.documentElement.scrollWidth <= innerWidth`). El único desplazamiento horizontal admitido es el interno de `ColumnTabs`, el tablero en 768-1023 px y la franja de llamadas.
- [ ] En tablet (768 y 1024), código y mesa de cada tarjeta a ≥ 28 px (ver hallazgo A1: la mesa de Cocina mide 24 px).
- [ ] Acciones principales de 56 px de alto; la secundaria "Cancelar" mide 48 px.
- [ ] 375 y 320 px: `CallWaiterButton` junto a "Mesa 12" sin romper la línea ni recortar el texto; con "Avisamos al mozo" tampoco.
- [ ] 375 px: ancho de la `SoundPill` ("Activar sonido" tiene 56 px de alto y dos líneas si está bloqueado) dentro de la barra superior, junto a la conexión y la cuenta; la marca puede truncarse pero nada se superpone.
- [ ] 1024 × 768: cuatro columnas de Cocina sin recorte; el alto del tablero llena la pantalla sin scroll de la página.
- [ ] Con movimiento reducido: las tarjetas cambian de columna sin deslizar (solo opacidad) y el modal crítico y la pila de avisos aparecen sin movimiento.
- [ ] Contraste del texto secundario (`text-ash-300/500`) sobre `coal` en tablet; sello de cancelada legible; demorada visible sin depender solo del color.
- [ ] `prefers-reduced-transparency`: las píldoras `glass` siguen legibles.

### Verificado por código (no reemplaza lo anterior)
- Acción principal: `src/ui/PillAction.tsx:28` fija `h-14` (56 px). "Cancelar": `src/panel/board/OrderTicket.tsx:118` usa `min-h-12` (48 px).
- Código del pedido: `OrderTicket.tsx:50` `text-[1.75rem]` (28 px). Mesa: `OrderTicket.tsx:45` `text-[2rem]` (32 px) en Salón y `text-2xl` (24 px) en Cocina.
- `CallWaiterButton`: `src/features/layout/CallWaiterButton.tsx:26` `min-h-11` (44 px); el texto usa `truncate` (el nombre accesible no se recorta).
- `SoundPill`: `src/panel/sound/SoundPill.tsx:25` `h-14 px-5` en "Activar sonido"; `:43` `size-12` con sonido activo.
- Layout: `KanbanBoard.tsx:116` scroll horizontal propio con `snap-x` hasta `lg`, `lg:overflow-visible`; `ColumnTabs.tsx:45` y `CallsStrip.tsx:27` con `overflow-x-auto` interno.
- Movimiento reducido: `PanelApp.tsx:45` `MotionConfig reducedMotion="user"`; `src/styles/index.css:301` y `:501` tienen `@media (prefers-reduced-motion: reduce)`.

---

## 2. RNF3 (PENDIENTE: Lighthouse y teclado)

**Lighthouse (Accesibilidad ≥ 95):** en Chrome DevTools → Lighthouse → Navigation, categoría Accessibility, en tres estados del panel: (a) ingreso (`/panel.html` sin sesión), (b) elección de estación (sesión nueva sin estación recordada: borrar `localStorage['…station…']`), (c) tablero de Cocina con algunas comandas. Anotar los tres puntajes.

**Recorrido con teclado (solo Tab / Shift+Tab / Enter / Espacio / flechas / Escape):**
1. Ingreso: Tab al correo y a la contraseña, "Mostrar contraseña", "Ingresar" con Enter; error genérico anunciado.
2. Elegir estación con flechas/Tab y Enter.
3. Recorrer las columnas (en celular, `ColumnTabs` con flechas; en tablet, Tab por tarjetas).
4. Mover una comanda con su acción principal; ver el aviso con "Deshacer" y usarlo.
5. Cancelar una comanda: diálogo "Cancelar pedido": comprobar dónde queda el foco inicial, que Escape lo cierra y que el foco vuelve a la tarjeta.
6. Confirmar una cancelación crítica: el `alertdialog` toma el foco en "Entendido", Escape no lo cierra, y al cerrarlo el foco vuelve al tablero.
7. Abrir "Ver" en un aviso y verificar que el foco llega a la tarjeta.
8. Menú de cuenta → cambiar idioma → "Cerrar sesión"; vuelve al ingreso.
Comprobar anillo de foco visible en cada paso y ningún atrapamiento de foco.

**Cobertura automática con axe (de los tests):** 58 de 124 archivos de test llaman a `expectNoA11yViolations` (`grep -rl expectNoA11yViolations tests`). Cubre todas las pantallas y modales del panel (ingreso, estación, tablero, tarjetas, alertas, franja de llamadas, píldoras) y de la carta. Limitación: jsdom no calcula `color-contrast` (desactivada en `tests/utils.tsx`), por eso el contraste se confirma con Lighthouse y la tabla de plan §9.2.

---

## 3. RNF4 (PENDIENTE: INP y tareas largas)

**No existe un helper para sembrar comandas en masa.** `src/services/mock/demoHelpers.ts` ofrece solo `list`, `setStatus`, `advance`, `setPrice`, `setAvailable`, `reset`, `expireToken`, `revokeSession`, `setConnection`, `cancelAsCustomer` y `callWaiter`; ninguno crea pedidos, y tasks.md no pide agregarlo. No se agregó. Alternativas para sembrar 60 comandas:

1. **Con la carta (sin código nuevo):** en la pestaña de la carta, enviar pedidos repetidos desde la carta; es lento a mano.
2. **Desde la consola de la pestaña del panel** (mismo origen, mismo `localStorage`): pegar un script que escriba 60 pedidos en la clave `ORDERS_KEY` de `src/services/mock/mockOrderService.ts` con la forma de `Order` y recargar el panel. Hay que leer primero el formato real con `await __demo.list()` (con al menos un pedido enviado) y copiar su estructura variando `id`, `code`, `tableId` y `status`.
3. Si el usuario prefiere un helper `__demo.seed(n)` (solo DEV), hay que pedirlo como tarea aparte.

**Medición** (Chrome DevTools → Performance, CPU throttling 4× slowdown):
- **INP:** con 60 comandas, grabar el clic en "Confirmar/Empezar/Listo" (acción principal) y leer la interacción en el carril Interactions; objetivo < 200 ms. También con el panel de Chrome "Web Vitals" (extensión) si se prefiere.
- **Ráfaga de 10 pedidos:** `for (let i = 0; i < 10; i++) …` enviando 10 pedidos desde la carta en otra pestaña (o varias pestañas) en menos de 3 s con el panel grabando; revisar que no haya tareas largas > 50 ms (Main → Long tasks, marcadas en rojo). Con `__demo.setStatus('CODIGO', 'pending')` sobre pedidos existentes se simula movimiento sin crear nuevos.
- Anotar INP, la tarea más larga y los FPS al mover una tarjeta entre columnas.

**Mitigación si `layout` de Motion falla (plan §14):** hoy `src/panel/board/KanbanBoard.tsx:92` usa `layout="position"` **y** `layoutId` en cada `<li>` (el `layoutId` permite animar el cambio de columna; por eso cada tarjeta participa del seguimiento de layout). Si las mediciones fallan, el plan manda **quitar la animación entre columnas**: eliminar `layoutId`/`layout` y dejar solo el fundido de entrada y salida. Escalón intermedio: conservar `layout` solo en la tarjeta que cambia (hoy lo llevan las 60).

---

## 4. Contrato para el backend (Uriel): resumen para revisar

Fuente: plan §7.5-§7.6, spec §10 y revisión de seguridad de T3/T9. El frontend funciona con el mock; nada de esto bloquea la 002.

### 4.1 Endpoints nuevos (plan §7.5)
| Id | Qué | Detalle |
|---|---|---|
| C1 | `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me` | Login `{ email, password }` → 200 `{ accessToken, expiresAt, user }` + cookie de renovación; 401 `INVALID_CREDENTIALS` (mismo mensaje para correo o contraseña); 429 `RATE_LIMITED` con `details.retryAfterSec` y `Retry-After`; 400 `VALIDATION`. Refresh rota la cookie. Logout 204 revoca y borra. Envuelven Supabase Auth; el front no usa su SDK (P2). |
| C2 | Rutas que exigen token del personal | `PATCH /api/orders/{id}/status`; `GET /api/orders` sin `ids`/`tableId`/`clientRequestId`; WS `/ws/orders?scope=staff`; `GET /api/auth/me`; [P12] `GET /api/tables/calls` y `POST /api/tables/calls/{callId}/resolve`. Públicas: menú, `GET /api/tables/{id}`, `POST /api/orders`, `GET /api/orders` con filtros del cliente, WS por mesa y `POST /api/tables/{tableId}/calls`. |
| C3 | Códigos de error | `UNAUTHORIZED` (401), `INVALID_CREDENTIALS` (401, solo login), `RATE_LIMITED` (429). |
| C4 | WebSocket | Cierres nuevos 4401 (no autorizado) y 4403 (otro restaurante). |
| C5 | `statusHistory[].by?: 'staff' \| 'customer'` | Aditivo y opcional; habilita "Cancelado por el cliente". El front tolera que falte. |
| C6 | `restaurant=<slug>` | En GET, WebSocket y cuerpos de `POST /api/orders` y `POST /api/tables/{tableId}/calls`; el backend verifica que coincida con el restaurante del token en rutas del personal. |
| C7 | Hora del servidor | `ts` de `system.welcome` en UTC y cabecera `Date`. |
| C8 | Llamadas de mesa | `POST /api/tables/{tableId}/calls` (201/200 `WaiterCall`, una abierta por mesa, 429 si repite antes de 60 s, 404 mesa inexistente); WS `table.waiter_called` y `table.call_resolved` `{ callId, tableId, at }`; `GET /api/tables/calls?status=open`; `POST /api/tables/calls/{callId}/resolve`. |
| C10 | Mesa inválida | `POST /api/orders` responde 404 `INVALID_TABLE`. |

### 4.2 Protocolo del WebSocket del personal (plan §7.6)
Abrir `wss://<host>/ws/orders?scope=staff&restaurant=fogon`; el primer mensaje, dentro de 5 s, es `system.auth { token }` (cualquier otro antes → cierre 4401). Después `system.welcome { connectionId, heartbeatSec, subscription, tokenExpiresAt }`. 60 s antes del vencimiento el cliente envía otro `system.auth` y recibe `system.auth_ok { tokenExpiresAt }`, sin reconectar. Token vencido sin renovar → 4401; token de otro restaurante → 4403. El token nunca va en la URL. (Alternativa P4-B: `POST /api/ws-ticket`.)

### 4.3 Puntos de spec §10 (K1-K12)
| # | Estado | Acción |
|---|---|---|
| K1 | Resuelto | Node.js + Express + Supabase. |
| K2 | Pendiente (Uriel) | Rutas de C1-C3 y cookie `httpOnly` de renovación. |
| K3 | Resuelto en el front | El slug sale de `src/services/apiConfig.ts`; el backend lo exige y valida. |
| K4 | Resuelto | Retroceso queda como respaldo de la API; la interfaz solo lo usa en el "Deshacer" de 5 s. |
| K5 | Pendiente (Uriel) | `statusHistory[].by` y definir la ruta de cancelación del cliente (R6). |
| K6 | Pendiente (Uriel) | Implementar `system.auth` y los cierres 4401/4403 (§7.6). |
| K7 | Pendiente (Uriel) | 404 `INVALID_TABLE` en `POST /api/orders`. |
| K8 | Pendiente (Uriel) | Implementar C8 (hoy `table.call_waiter` responde `NOT_IMPLEMENTED`). |
| K9 | Pendiente (decidir) | Límite de 50 líneas por pedido: sumar la validación a la 001 o subir el límite. |
| K10 | Pendiente (Uriel) | Desactivar o subir muchísimo el límite de 20 pedidos/min por IP (el wifi del local comparte IP); proponer límite de intentos de login. |
| K11 | Pendiente | Mover front a `frontend/` y specs a `specs/frontend/` (D-039/D-040). |
| K12 | Compatible | Sin acción. |

### 4.4 Requisitos de seguridad (de la revisión de T3 y de T9)
1. **Cookie de renovación:** `HttpOnly; Secure; SameSite=Strict; Path=/api/auth; Max-Age ≤ 12 h`. El mock la simula con `sessionStorage` solo para la demo.
2. **Token de acceso (JWT 15 min, claims `sub`, `restaurant`, `exp`) únicamente en memoria** del cliente: nunca en `localStorage`, URL, logs ni DOM.
3. **Protección CSRF en `POST /api/auth/refresh`** (y `logout`): `SameSite=Strict` no basta si front y API no comparten sitio. Exigir cabecera personalizada (p. ej. `X-Requested-With`) o token CSRF, validar `Origin`/`Referer`, y servir panel y API bajo el mismo sitio (proxy `/api`); si no, `SameSite=None` + CORS con credenciales + token CSRF (plan §14).
4. **Rotación del refresh** en cada uso, revocación en logout y límite de intentos en login (429 con `Retry-After`).
5. **T9, punto abierto:** `GET /api/tables/calls` (`listOpenCalls`) y `POST /api/tables/calls/{callId}/resolve` (`resolveCall`) **deben exigir autenticación del personal en el backend real**. El mock (`createMockTableService`) NO lo exige: `createPanelServices()` pasa `raw.tableService` sin `withStaffAuth`, así que hoy cualquiera con la consola puede resolver llamadas. El decorador no envuelve `tableService` (solo `orderService`); al implementar el adaptador HTTP hay que decidir si se extiende `withStaffAuth` o se resuelve solo en el servidor. La defensa real es del servidor.
6. CSP recomendada en producción (el token en memoria queda expuesto a XSS) y `noindex` ya presente en `panel.html`.

---

## 5. Paso manual del usuario (spec §8.7) (PENDIENTE)

**Preparación:** `npm run dev -- --host` (o servir `dist/` con HTTPS; el Wake Lock exige HTTPS o `localhost`). Abrir `https://<ip>:5173/panel.html` en la tablet y `/?mesa=12` en otro dispositivo.

**Tablet real de 10" (horizontal, Cocina):**
- [ ] Ingresar y elegir Cocina; el botón "Activar sonido" aparece si el navegador bloquea el audio y, al tocarlo, suenan los cues (pedido nuevo, listo, cancelado, demora, llamada, conexión).
- [ ] Con la tablet bloqueada o la pestaña en segundo plano, comprobar que (en iOS) vuelve "Activar sonido" y que las alertas visuales siguen apareciendo (RF46).
- [ ] Lectura a 1,5 m: código y mesa legibles, estado de cada columna claro y sellos de cancelada/demorada identificables.
- [ ] Acciones con el dedo: botones de 56 px cómodos, sin toques accidentales en "Cancelar"; "Deshacer" de 5 s alcanzable.
- [ ] Pantalla encendida [P18]: con HTTPS, dejar la tablet 5 minutos sin tocar y verificar que no se apaga; sin HTTPS debe degradar sin errores.
- [ ] Cortar el wifi: banda "sin conexión", y al volver, resumen "Tablero actualizado" y cancelaciones críticas una por una.
- [ ] Rotar la tablet y probar en vertical (768 × 1024).

**Celular del mozo (Salón):**
- [ ] Ingresar, elegir Salón; "Listas para servir" seleccionada por defecto; entregar con el pulgar.
- [ ] Franja de llamadas: pedir "Llamar al mozo" desde la carta de otro celular; llega la alerta con sonido, "Atendida" la quita en todos los dispositivos, y el botón de la carta queda en "Avisamos al mozo" durante 60 s.
- [ ] Vibración/sonido con el celular en el bolsillo (limitado por el sistema operativo; anotar qué pasa).

---

## 6. Auditoría de código (skills: web-design-guidelines, impeccable, break-ui, ui-ux-pro-max, systematic-debugging)

Revisión **solo por lectura de código y por el flujo de integración**; no hubo navegador. Sin correcciones en esta tarea: no apareció ningún defecto de bajo riesgo que justificara tocar código de producción, y el flujo (3 casos) pasó sin encontrar errores de producto.

| # | Hallazgo | Ubicación | Severidad | ¿Corregido? |
|---|---|---|---|---|
| A1 | En Cocina la mesa mide 24 px (`text-2xl`) y el criterio de T10 pide código y mesa ≥ 28 px en tablet. En Salón mide 32 px. Es decisión de jerarquía (el código manda en Cocina); subirla es un cambio de una clase, pero cambia el diseño y no hay forma útil de testearla en jsdom. | `src/panel/board/OrderTicket.tsx:45` | Baja | No. Decidir tras la revisión visual. |
| A2 | `layoutId` + `layout="position"` en cada tarjeta: con 60 comandas todas entran en el seguimiento de layout de Motion. Riesgo de rendimiento (RNF4), no medido. | `src/panel/board/KanbanBoard.tsx:92` | Media (a medir) | No. Medir en el punto 3; mitigación de plan §14. |
| A3 | "Cancelar" mide 48 px frente a los 56 px de la acción principal; cumple el mínimo táctil (44 px) pero puede quedar justo con guantes o prisa. | `src/panel/board/OrderTicket.tsx:118` | Baja | No. Confirmar en la tablet real. |
| A4 | La barra superior en 375 px junta marca, conexión, sonido ("Activar sonido" de 56 px de alto con `px-5`) y cuenta; solo la marca puede truncarse. Posible apretón en 320-375 px. | `src/panel/sound/SoundPill.tsx:25`, `src/panel/shell/PanelTopBar.tsx:23-39` | Media (a verificar) | No. Verificar en 375 y 320 px. |
| A5 | `tableService` del panel no pasa por `withStaffAuth`: en el mock, `resolveCall` y `listOpenCalls` no exigen sesión (punto abierto de T9). Es una simulación, pero el adaptador real debe exigir token. | `src/services/index.ts` (`createPanelServices`, `tableService: raw.tableService`) | Alta para el backend real, nula en la demo | No. Anotado en §4.4. |
| A6 | El texto secundario usa 13-15 px (`text-[0.8125rem]`, `text-[0.9375rem]`) en tarjetas; legible de cerca pero justo a 1,5 m. | `src/panel/board/OrderTicket.tsx:77,80,82,92` | Baja | No. Evaluar en el paso a 1,5 m. |
| A7 | Peor caso (break-ui): `OrderTicket` usa `break-words` en el código y `min-w-0` en los contenedores; el nombre de plato largo y las notas se contienen. Sin hallazgos rotos por lectura. | `src/panel/board/OrderTicket.tsx:50,62-64` | Informativo | n/a |
| A8 | Accesibilidad por código: nombres de acciones con el código del pedido (`Confirmar K7F2`), `alertdialog` sin Escape, región viva para el aviso de la llamada y `CallWaiterButton` con `role="status"` propio. Sin hallazgos. | varios | Informativo | n/a |

## 7. Cierre

La tarea **queda abierta** (`[ ]`, "parcial") hasta que el usuario complete los puntos PENDIENTES de las secciones 1, 2, 3 y 5 y los registre aquí. El coordinador actualiza `opencode/memory.md` solo al cerrar la tarea.

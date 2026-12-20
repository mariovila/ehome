# IoThink e-Home · diseño y prototipo

Prototipo navegable y sistema de diseño de **IoThink e-Home**: monitorización no invasiva del hogar para personas mayores con deterioro cognitivo que viven solas.

```bash
npm install
npm run dev        # http://127.0.0.1:5173/
npm run build      # genera iconos, comprueba tipos y compila en dist/
```

> Todas las personas, direcciones y la empresa (Coidar) son ficticias. No hay backend: el estado vive en un store local y se guarda en `localStorage`. El botón ↺ de la barra superior reinicia la demo.

## Qué hay

| Ruta | Qué es |
|---|---|
| `#/` | Portada: el storyboard recorrido en pantallas y las cuatro experiencias |
| `#/cuidador/…` | App del cuidador (iPhone) · 7 pantallas |
| `#/familiar/…` | App de familiares (iPhone) · 5 pantallas |
| `#/tecnico/…` | App del técnico instalador (Android) · 5 pantallas |
| `#/panel/…` | Panel web de la empresa · 8 vistas |
| `#/coche/…` | Pantalla del coche (Android Auto / CarPlay) · 3 pantallas |
| `#/medico/…` | Informes para el médico: mis pacientes, informe mensual y a fecha de hoy |
| `#/jornada` | **Jornada completa** (simulación): turno de mañana con varias personas, indicadores y recorrido guiado |
| `#/tablero/:app` | Todas las pantallas de una experiencia a la vez (para capturas y el PDF) |
| `#/historias` | Matriz de trazabilidad (historia → pantallas) y criterios de aceptación con enlaces de demo |
| `#/sistema` | Sistema de diseño vivo |

Cada pantalla móvil se ve dentro de un teléfono, con la lista del flujo a la izquierda y, a la derecha, qué resuelve y qué historias de usuario cubre.

## La historia que cuenta

Es la del storyboard: mañana del **domingo 6 de diciembre de 2026**, con la hora congelada a las **10:32** (`BASE` en `src/lib/clock.ts`).

1. Carmen Domínguez (82) pasa una noche inquieta: entre las 03:15 y las 03:41 va y viene por la casa y después vuelve al dormitorio. A las 10:30 no se ha levantado, no ha abierto la nevera y no ha salido de casa. Suele levantarse hacia las 08:10.
2. La IA detecta la falta de actividad matinal y lanza una alerta media (AL-3107) a **Rubén Otero**, el coordinador SAD de turno. **Marta**, la hija, recibe un aviso informativo.
3. Rubén la llama desde el panel. Como no contesta, escala la alerta a la cuidadora más cercana, **Laura Varela**.
4. Laura acepta la visita (también desde el modo coche), revisa el contexto de las últimas 12 h y la cierra en dos toques.
5. Marta ve que Laura va de camino y, al terminar la visita, recibe la confirmación de que su madre está bien. Días después, el **Dr. Gómez** revisa el informe clínico mensual.

El técnico (**Iván Comesaña**) trabaja el lunes por la mañana: instala el sistema en casa de Pilar Rey, nueva usuaria.


## Flujos que funcionan

- Atender, «Es normal» (con comentario), escalar y resolver (con nota) una alerta. Se propaga a la app del cuidador, a la familia y al panel.
- Reasignar una alerta desde coordinación. En la simulación, una alerta crítica sin atender se envía sola al cuidador a los 2 min, y si el cuidador no responde en 3 min vuelve a coordinación.
- Historial con filtros (estancias, episodios, alertas, notas), vista de 7 días y notas de visita.
- Modo privacidad con caducidad, desde la app del cuidador o la de familiares.
- Alta, asignación de cuidadores y baja de personas usuarias. Consentimiento obligatorio.
- Sensibilidad por tipo de alerta, restauración de versiones del modelo y matriz de permisos. Todo queda registrado.
- Instalación por estancias: escanear, asignar, verificar dispositivos y SMS, y cerrar (empieza el aprendizaje de 14 días).

## Simulación en vivo

Además del storyboard con la hora congelada (10:32), el prototipo tiene un **motor de simulación**: el reloj avanza, los sensores generan eventos, una IA simulada (reglas sobre la rutina aprendida) decide cuándo hay una anomalía y los temporizadores de escalado funcionan de verdad.

| Ruta | Qué es |
|---|---|
| `#/jornada` | **Jornada completa** (08:00–15:00): las 11 personas a la vez y varias incidencias (Carmen no se levanta, Amparo en el baño, salida de Luisa que era normal, sensor de Xosé Lois sin datos, pasarela de Antonio sin Internet). Indicadores del turno en directo, fichas de cada persona y **recorrido guiado por rol** (coordinador, cuidadora, familiar, técnico, médico): al elegir un papel, ese actor deja de ser automático y los pasos se marcan solos. El técnico termina la instalación de Pilar (empieza su calibración) y repara la pasarela. |
| `#/sala` | **Sala de control**: panel, móvil (o coche, si conduce) del cuidador y móvil de la familia o del técnico a la vez, con la casa, los eventos de sensores y el registro de la alerta. «Seguir la acción» mueve cada pantalla al paso que toca. |
| `#/casa` | **Casa simulada** de la protagonista: pulsa una estancia para moverla, sácala de casa, abre la nevera, silencia sensores o déjalos sin batería. Muestra qué espera la IA y con qué umbrales. |

**Escenarios** (selector en la barra negra): Jornada completa · Carmen no se levanta (el del storyboard) · Sale de casa de madrugada · Demasiado tiempo en el baño (Amparo) · Falsa alarma: va a misa · Un sensor deja de funcionar · Casa libre.

**Controles:** reproducir/pausa, velocidad ×1/×10/×60/×300, saltos de +1 min, +10 min y +1 h, y **actores automáticos** (coordinador y cuidador actúan solos según el guion; desactívalo para hacerlo tú desde las apps). «Salir» vuelve al storyboard.

**Reglas de la IA** (`src/sim/rules.ts`), con umbrales que dependen de la sensibilidad por tipo de alerta y de la tolerancia de la persona (#5):
- Sin levantarse: hora habitual + (60 + 20 × nivel) min → media. Carmen: 08:10 + 140 min = 10:30.
- Baño: (30 − 4 × nivel) min seguidos → crítica.
- Salida fuera de su hora: (25 − 3 × nivel) min fuera → media. De madrugada: 2 min → crítica (regla fija, también en calibración).
- Idas y venidas de noche: 6 cambios de estancia en 20 min → baja (sin notificar).
- Sensor sin datos 30 min o batería < 20 % → aviso técnico.
- Crítica sin atender 2 min → se envía sola al cuidador libre más cercano (#9). Cuidador sin responder 3 min → vuelve a coordinación (#15).

**Coche:** entre visitas, la visita urgente llega a la pantalla del coche; se acepta con el botón o diciendo «Aceptar» (reconocimiento de voz del navegador, si lo hay). De camino, la llegada estimada baja con el reloj y «Escuchar el contexto» lo lee en voz alta (síntesis de voz).

**Médico:** solo ve a quien le ha autorizado. El informe «a fecha de hoy» añade lo medido hoy en la simulación (media móvil de 7 días) y las incidencias son las alertas reales; si la cuidadora cierra con «Avisar a su médico», le llega a «Avisos del equipo de cuidados».

**Varias pestañas:** cada app puede abrirse en su pestaña y todas se sincronizan (localStorage). Una sola pestaña hace avanzar el mundo (Web Locks).

**Enlaces directos** para demos: `?escenario=no-se-levanta&saltar=160&velocidad=60&reproducir=1#/sala` (`auto=0` desactiva los actores automáticos). La lista completa, criterio a criterio, está en `#/historias`.

Código: `src/sim/` (motor, reglas, escenarios, mundo) y `src/apps/site/{control-view,house-view,sim-bar}.ts`.

## Sistema visual

- **Neutro y cálido.** El color se reserva para la gravedad (crítica, aviso, informativa) y el estado (sin atender, en atención, resuelta, es normal). Nunca solo color: siempre icono y texto.
- **Paleta de estancias.** Es la seña de identidad: la *cinta de ritmo* compara las últimas 24 h con la rutina habitual, y el *plano* muestra dónde está la persona (no qué hace).
- **Inter** para todo, con cifras tabulares.
- Cada experiencia tiene su tono: el cuidador, iOS nativo y directo; la familia, más cálido, más grande y con menos detalle; el técnico, Android con Material; el panel, denso y sobrio.

Los tokens están en `src/styles/base.css`.

## Estructura

```
src/
├── main.ts · app-root.ts        Arranque y enrutado por hash
├── data/
│   ├── types.ts                 Modelo de dominio
│   ├── seed.ts                  Datos de la demo (personas, ritmos, alertas, dispositivos…)
│   └── stories.ts               Backlog (US-01…US-31) y registro de pantallas ↔ historias
├── state/store.ts               Store único, acciones y persistencia
├── lib/                         Reloj, router, iconos, etiquetas, toast, base de vistas
├── ui/viz.ts                    Cinta de ritmo, plano, mapa, gráficos, avatar
├── apps/
│   ├── shell.ts                 Barra del prototipo, marco de teléfono, escenario
│   ├── caregiver/ family/ technician/ panel/
│   └── site/                    Portada, tablero, historias, sistema
└── styles/                      base · mobile · family · panel · site
scripts/build-icons.mjs          Genera public/icons.js con los iconos de Lucide que se usan
```

### Añadir una pantalla

1. Añade el caso en el `render()` de la app correspondiente (`apps/<app>/<app>-app.ts`).
2. Regístrala en `screens` (`data/stories.ts`) con su ruta, descripción e historias. Así aparece en el flujo, en el tablero y en la matriz.
3. Si usas iconos nuevos de [Lucide](https://lucide.dev/icons), ejecuta `npm run icons`.

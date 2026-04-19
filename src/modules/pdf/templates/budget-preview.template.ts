/**
 * Plantilla HTML del preview del presupuesto que se renderiza con Puppeteer.
 *
 * OBJETIVO: matchear visualmente 1:1 al componente
 * `marta-presupuestos/src/components/presupuestos/PresupuestoPreview.tsx`:
 *   - Header gradient 3 colores (indigo → violeta → rosa)
 *   - Kitten logo en bg-white rounded-2xl
 *   - Tabla con thead slate-900 y filas divide-slate-100
 *   - Totales box slate-900 text-white
 *   - Línea decorativa rose-500 → indigo-500 antes de notas
 *
 * ¡ZERO CDN!
 * ───────────
 * Todo el CSS vive inline en este archivo. No dependemos de `cdn.tailwindcss.com`
 * (bloqueado por firewalls corporativos / DNS fails) ni de Google Fonts — caemos
 * de forma elegante a la system font stack si `Inter` no está disponible.
 *
 * Las clases Tailwind utilizadas en el markup se mapean 1:1 a reglas CSS nativas
 * en `BASE_CSS`. Si se agregan clases nuevas al markup, DEBEN agregarse también
 * al CSS — no hay compilador Tailwind en runtime.
 *
 * Política colores: todas las constantes de color se definen como CSS custom
 * properties en `:root`. Las referencias en el markup usan `var(--color-*)`.
 */

export interface BudgetPreviewItem {
  id: string;
  productId: string;
  productName: string;
  units: number;
  /** PVP total por item (ya incluye extras). Se multiplica por units en el
   *  importe, siguiendo la semántica de `calcItem().pvp` del front. */
  pvp: number;
}

export interface BudgetPreviewData {
  clientName: string;
  createdAtISO: string;
  items: BudgetPreviewItem[];
  pvpDiseno: number;
  pvpManoObra: number;
  discountPercent: number;
  pvpBruto: number;
  pvpConDescuento: number;
  adminNotes: string;
}

/**
 * SVG del kitten logo (copia 1:1 de marta-presupuestos/public/kitten-logo.svg).
 * Los colores del logo se referencian via `var(--kitten-*)` definidas en el :root.
 */
const KITTEN_LOGO_SVG = `<svg width="64" height="64" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="cat-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="var(--kitten-gold)" />
      <stop offset="50%" stop-color="var(--kitten-cream)" />
      <stop offset="100%" stop-color="var(--kitten-bronze)" />
    </linearGradient>
  </defs>
  <g fill="url(#cat-grad)">
    <path d="M25 40 L10 5 L35 30 Z" />
    <path d="M75 40 L90 5 L65 30 Z" />
    <path d="M20 45 Q50 30 80 45 Q95 70 50 90 Q5 70 20 45 Z" />
    <circle cx="35" cy="55" r="5" fill="var(--kitten-ink)" />
    <circle cx="65" cy="55" r="5" fill="var(--kitten-ink)" />
    <path d="M45 65 Q50 70 55 65" fill="none" stroke="var(--kitten-ink)" stroke-width="2" stroke-linecap="round" />
  </g>
</svg>`;

/** `Intl.NumberFormat` con 2 decimales exactos (formato alemán: . miles, , decimal). */
const moneyFormatter = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatMoney(value: number): string {
  return moneyFormatter.format(value);
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return new Date().toLocaleDateString('es-ES');
  }
  return date.toLocaleDateString('es-ES');
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * CSS completo del template — zero dependencias externas.
 *
 * Estructura:
 *   1. `:root` con paleta brand + variables Tailwind slate/white con alpha
 *   2. Reset + `@page` + body font stack
 *   3. Utility classes Tailwind usadas en el markup, expandidas a CSS nativo
 *   4. Helpers custom del template (brand-canvas, brand-header, brand-accent-line)
 *
 * Si vas a agregar una clase Tailwind nueva al markup, AGREGALA ACÁ también.
 */
const BASE_CSS = `
:root {
  /* Brand */
  --color-brand-indigo: rgb(99 102 241);
  --color-brand-violet: rgb(139 92 246);
  --color-brand-pink: rgb(236 72 153);
  --color-brand-rose: rgb(244 63 94);
  --color-accent-rose-alpha: rgba(244, 63, 94, 0.15);
  --color-accent-violet-alpha: rgba(139, 92, 246, 0.15);
  --kitten-gold: rgb(212 175 55);
  --kitten-cream: rgb(245 230 190);
  --kitten-bronze: rgb(160 82 45);
  --kitten-ink: rgb(45 27 14);

  /* Tailwind slate scale (lo que usa el template) */
  --slate-50: rgb(248 250 252);
  --slate-100: rgb(241 245 249);
  --slate-200: rgb(226 232 240);
  --slate-300: rgb(203 213 225);
  --slate-400: rgb(148 163 184);
  --slate-500: rgb(100 116 139);
  --slate-600: rgb(71 85 105);
  --slate-700: rgb(51 65 85);
  --slate-800: rgb(30 41 59);
  --slate-900: rgb(15 23 42);

  /* Neutrales con alpha */
  --white: rgb(255 255 255);
  --white-10: rgba(255, 255, 255, 0.10);
  --white-20: rgba(255, 255, 255, 0.20);
  --white-30: rgba(255, 255, 255, 0.30);
  --white-50: rgba(255, 255, 255, 0.50);
  --white-60: rgba(255, 255, 255, 0.60);
  --white-70: rgba(255, 255, 255, 0.70);
  --white-80: rgba(255, 255, 255, 0.80);
  --rose-300: rgb(253 164 175);

  /* Shadows */
  --shadow-sm: 0 1px 2px 0 rgba(0, 0, 0, 0.05);
  --shadow-lg: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1);
  --shadow-xl: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1);
  --shadow-2xl: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
}

/* ─── Reset + page ───────────────────────────────────────────────────── */
@page { size: A4; margin: 0; }
*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
  color: var(--slate-800);
}
body { background-color: var(--white); }
table { border-collapse: collapse; border-spacing: 0; }

/* ─── Layout / Display ───────────────────────────────────────────────── */
.flex { display: flex; }
.flex-col { flex-direction: column; }
.flex-1 { flex: 1 1 0%; }
.items-center { align-items: center; }
.items-end { align-items: flex-end; }
.justify-between { justify-content: space-between; }
.justify-end { justify-content: flex-end; }
.inline-block { display: inline-block; }
.relative { position: relative; }
.absolute { position: absolute; }
.overflow-hidden { overflow: hidden; }
.z-10 { z-index: 10; }
.mx-auto { margin-left: auto; margin-right: auto; }
.mt-auto { margin-top: auto; }

/* ─── Spacing ────────────────────────────────────────────────────────── */
.gap-3 { gap: 0.75rem; }
.gap-6 { gap: 1.5rem; }
.p-3 { padding: 0.75rem; }
.p-6 { padding: 1.5rem; }
.p-8 { padding: 2rem; }
.p-12 { padding: 3rem; }
.px-3 { padding-left: 0.75rem; padding-right: 0.75rem; }
.px-4 { padding-left: 1rem; padding-right: 1rem; }
.px-6 { padding-left: 1.5rem; padding-right: 1.5rem; }
.py-1 { padding-top: 0.25rem; padding-bottom: 0.25rem; }
.py-2 { padding-top: 0.5rem; padding-bottom: 0.5rem; }
.py-4 { padding-top: 1rem; padding-bottom: 1rem; }
.py-5 { padding-top: 1.25rem; padding-bottom: 1.25rem; }
.mb-4 { margin-bottom: 1rem; }
.mb-6 { margin-bottom: 1.5rem; }
.mb-10 { margin-bottom: 2.5rem; }
.mb-12 { margin-bottom: 3rem; }
.mt-2 { margin-top: 0.5rem; }
.mt-8 { margin-top: 2rem; }
.ml-1 { margin-left: 0.25rem; }
.-mr-32 { margin-right: -8rem; }
.-mt-32 { margin-top: -8rem; }

/* ─── Sizing ─────────────────────────────────────────────────────────── */
.w-full { width: 100%; }
.w-8 { width: 2rem; }
.w-64 { width: 16rem; }
.w-80 { width: 20rem; }
.h-1 { height: 0.25rem; }
.h-64 { height: 16rem; }
.h-px { height: 1px; }
.max-w-\\[800px\\] { max-width: 800px; }
.min-h-\\[120px\\] { min-height: 120px; }
.min-h-\\[1100px\\] { min-height: 1100px; }

/* ─── Colors (text / bg / border) ────────────────────────────────────── */
.bg-white { background-color: var(--white); }
.bg-slate-100 { background-color: var(--slate-100); }
.bg-slate-900 { background-color: var(--slate-900); }
.bg-white\\/10 { background-color: var(--white-10); }
.bg-white\\/20 { background-color: var(--white-20); }
.text-white { color: var(--white); }
.text-white\\/50 { color: var(--white-50); }
.text-white\\/60 { color: var(--white-60); }
.text-white\\/70 { color: var(--white-70); }
.text-white\\/80 { color: var(--white-80); }
.text-slate-300 { color: var(--slate-300); }
.text-slate-400 { color: var(--slate-400); }
.text-slate-500 { color: var(--slate-500); }
.text-slate-600 { color: var(--slate-600); }
.text-slate-700 { color: var(--slate-700); }
.text-slate-800 { color: var(--slate-800); }
.text-slate-900 { color: var(--slate-900); }
.text-rose-300 { color: var(--rose-300); }
.border { border: 1px solid var(--slate-200); }
.border-slate-100 { border-color: var(--slate-100); }
.border-slate-200 { border-color: var(--slate-200); }
.border-white\\/30 { border-color: var(--white-30); }

/* ─── Borders / Radius ───────────────────────────────────────────────── */
.rounded-full { border-radius: 9999px; }
.rounded-xl { border-radius: 0.75rem; }
.rounded-2xl { border-radius: 1rem; }
.rounded-3xl { border-radius: 1.5rem; }

/* ─── Typography ─────────────────────────────────────────────────────── */
.text-left { text-align: left; }
.text-right { text-align: right; }
.text-center { text-align: center; }
.uppercase { text-transform: uppercase; }
.italic { font-style: italic; }
.leading-none { line-height: 1; }
.leading-relaxed { line-height: 1.625; }
.font-medium { font-weight: 500; }
.font-semibold { font-weight: 600; }
.font-bold { font-weight: 700; }
.font-black { font-weight: 900; }
.font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace; }
.text-\\[10px\\] { font-size: 10px; }
.text-xs { font-size: 0.75rem; line-height: 1rem; }
.text-sm { font-size: 0.875rem; line-height: 1.25rem; }
.text-base { font-size: 1rem; line-height: 1.5rem; }
.text-3xl { font-size: 1.875rem; line-height: 2.25rem; }
.text-4xl { font-size: 2.25rem; line-height: 2.5rem; }
.tracking-tight { letter-spacing: -0.025em; }
.tracking-tighter { letter-spacing: -0.05em; }
.tracking-wider { letter-spacing: 0.05em; }
.tracking-widest { letter-spacing: 0.1em; }
.tracking-\\[0\\.2em\\] { letter-spacing: 0.2em; }
.tracking-\\[0\\.3em\\] { letter-spacing: 0.3em; }
.tracking-\\[0\\.5em\\] { letter-spacing: 0.5em; }

/* ─── Shadows / Effects ──────────────────────────────────────────────── */
.shadow-sm { box-shadow: var(--shadow-sm); }
.shadow-lg { box-shadow: var(--shadow-lg); }
.shadow-xl { box-shadow: var(--shadow-xl); }
.shadow-2xl { box-shadow: var(--shadow-2xl); }
.shadow-xl.shadow-slate-200 {
  box-shadow:
    0 20px 25px -5px rgba(226, 232, 240, 0.6),
    0 8px 10px -6px rgba(226, 232, 240, 0.6);
}
.blur-3xl { filter: blur(64px); }
.backdrop-blur-md { backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); }
.transition { transition-property: color, background-color, border-color, text-decoration-color, fill, stroke, opacity, box-shadow, transform, filter, backdrop-filter; transition-timing-function: cubic-bezier(0.4, 0, 0.2, 1); transition-duration: 150ms; }

/* ─── Position helpers ───────────────────────────────────────────────── */
.top-0 { top: 0; }
.right-0 { right: 0; }

/* ─── Divider helper (Tailwind \`divide-y\`) ───────────────────────────── */
.divide-y > * + * {
  border-top-width: 1px;
  border-top-style: solid;
  border-top-color: var(--slate-100);
}
.divide-y.divide-slate-100 > * + * { border-top-color: var(--slate-100); }

/* Una h-px con bg-white/10 se usa como separador horizontal en el box totales */
.h-px.bg-white\\/10 { background-color: var(--white-10); }

/* ─── Brand helpers (custom del template) ────────────────────────────── */
.brand-header {
  background-image: linear-gradient(
    to bottom right,
    var(--color-brand-indigo),
    var(--color-brand-violet),
    var(--color-brand-pink)
  );
}
.brand-accent-line {
  background-image: linear-gradient(
    to right,
    var(--color-brand-rose),
    var(--color-brand-indigo)
  );
}
.brand-canvas {
  background-image: linear-gradient(
    135deg,
    var(--color-accent-rose-alpha),
    var(--color-accent-violet-alpha),
    var(--color-accent-rose-alpha)
  );
  background-color: var(--white);
}
`;

/**
 * Renderiza el HTML del presupuesto listo para Puppeteer.
 * El markup replica la estructura de `PresupuestoPreview.tsx` (JSX Tailwind 4).
 */
export function renderBudgetPreviewHtml(data: BudgetPreviewData): string {
  const safeClientName = escapeHtml(data.clientName?.trim() || 'Sin nombre');
  const dateLabel = formatDate(data.createdAtISO);

  const productRows = data.items
    .map((item) => {
      const name = escapeHtml(item.productName || 'Producto personalizado');
      const itemTotal = item.pvp * item.units;
      return `
        <tr class="transition">
          <td class="py-5 px-6 font-semibold text-slate-800">${name}</td>
          <td class="py-5 px-6 text-center">
            <span class="bg-slate-100 px-3 py-1 rounded-full text-sm font-bold text-slate-600 border border-slate-200">
              ${item.units}
            </span>
          </td>
          <td class="py-5 px-6 text-right font-mono font-bold text-slate-900">
            ${formatMoney(itemTotal)} EUR
          </td>
        </tr>`;
    })
    .join('');

  const designRow =
    data.pvpDiseno > 0
      ? `
        <tr style="background: var(--color-accent-rose-alpha);" class="italic">
          <td class="py-4 px-6 text-slate-600">Diseño / Edición Gráfica</td>
          <td class="py-4 px-6 text-center text-slate-400">&mdash;</td>
          <td class="py-4 px-6 text-right font-bold">${formatMoney(data.pvpDiseno)} EUR</td>
        </tr>`
      : '';

  const laborRow =
    data.pvpManoObra > 0
      ? `
        <tr style="background: var(--color-accent-violet-alpha);" class="italic">
          <td class="py-4 px-6 text-slate-600">Mano de Obra Dedicada</td>
          <td class="py-4 px-6 text-center text-slate-400">&mdash;</td>
          <td class="py-4 px-6 text-right font-bold">${formatMoney(data.pvpManoObra)} EUR</td>
        </tr>`
      : '';

  const discountRow =
    data.discountPercent > 0
      ? `
        <div class="flex justify-between items-center mb-6 text-rose-300">
          <span class="text-sm font-medium uppercase tracking-tight">Descuento</span>
          <span class="font-bold">-${data.discountPercent}%</span>
        </div>`
      : '';

  const notesHtml = data.adminNotes?.trim()
    ? escapeHtml(data.adminNotes).replace(/\n/g, '<br/>')
    : '';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Presupuesto - ${safeClientName}</title>
  <style>${BASE_CSS}</style>
</head>
<body class="bg-white">
  <div class="brand-canvas w-full max-w-[800px] min-h-[1100px] mx-auto shadow-2xl text-slate-800 rounded-3xl overflow-hidden flex flex-col">
    <!-- Header gradient 3 colores (via var()) -->
    <div class="brand-header p-12 text-white relative overflow-hidden">
      <div class="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -mr-32 -mt-32 blur-3xl"></div>
      <div class="relative z-10 flex justify-between items-center">
        <div class="flex items-center gap-6">
          <div class="bg-white p-3 rounded-2xl shadow-lg">
            ${KITTEN_LOGO_SVG}
          </div>
          <div>
            <h1 class="text-4xl font-black tracking-tight leading-none">Marta Subliarte</h1>
            <p class="text-white/80 font-medium mt-2 text-base">Regalos Personalizados y Diseño</p>
            <p class="text-white/60 text-sm">martasubliarte.com</p>
          </div>
        </div>
        <div class="text-right">
          <div class="bg-white/20 backdrop-blur-md px-4 py-2 rounded-xl border border-white/30 inline-block mb-4">
            <h2 class="text-sm font-bold tracking-widest uppercase">PRESUPUESTO</h2>
          </div>
          <p class="text-white font-semibold">Cliente: ${safeClientName}</p>
          <p class="text-white/70 text-sm">Fecha: ${dateLabel}</p>
        </div>
      </div>
    </div>

    <!-- Contenido -->
    <div class="p-12 flex-1">
      <!-- Tabla de productos -->
      <div class="overflow-hidden rounded-2xl border border-slate-200 bg-white mb-10 shadow-sm">
        <table class="w-full text-left">
          <thead>
            <tr class="bg-slate-900 text-white">
              <th class="py-4 px-6 font-bold uppercase text-xs tracking-wider">Descripción</th>
              <th class="py-4 px-6 text-center font-bold uppercase text-xs tracking-wider">Unidades</th>
              <th class="py-4 px-6 text-right font-bold uppercase text-xs tracking-wider">Importe</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${productRows}
            ${designRow}
            ${laborRow}
          </tbody>
        </table>
      </div>

      <!-- Totales -->
      <div class="flex justify-end mb-12">
        <div class="w-80 bg-slate-900 rounded-3xl p-8 text-white shadow-xl shadow-slate-200">
          <div class="flex justify-between items-center mb-4 text-white/70">
            <span class="text-sm font-medium uppercase tracking-tight">Subtotal</span>
            <span class="font-mono">${formatMoney(data.pvpBruto)} EUR</span>
          </div>
          ${discountRow}
          <div class="h-px bg-white/10 mb-6"></div>
          <div class="flex justify-between items-end">
            <span class="text-xs font-bold text-white/50 uppercase tracking-[0.2em]">Total Final</span>
            <div class="text-right">
              <div class="text-3xl font-black tracking-tighter text-white leading-none">
                ${formatMoney(data.pvpConDescuento)}<span class="text-sm ml-1 text-white/70 font-bold">EUR</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Notas -->
      <div class="mt-auto">
        <div class="flex items-center gap-3 mb-4">
          <div class="brand-accent-line w-8 h-1 rounded-full"></div>
          <h3 class="font-black text-xs uppercase tracking-[0.3em] text-slate-400">
            Notas y Condiciones
          </h3>
        </div>
        <div class="bg-white p-6 rounded-2xl border border-slate-200 text-slate-700 shadow-sm">
          <div class="w-full min-h-[120px] text-sm leading-relaxed">${notesHtml || '<span class="text-slate-400">—</span>'}</div>
        </div>
        <p class="mt-8 text-center text-slate-300 text-[10px] uppercase font-bold tracking-[0.5em]">
          Gracias por confiar en Marta Subliarte
        </p>
      </div>
    </div>
  </div>
</body>
</html>`;
}

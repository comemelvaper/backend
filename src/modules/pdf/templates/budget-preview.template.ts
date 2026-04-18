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
 * Política colores: todas las constantes de color se definen como CSS custom
 * properties en `:root`. Las referencias en el markup usan `var(--color-*)`.
 * Tailwind Play CDN queda para spacing/tipografía/layout — los colores brand
 * se inyectan por `var()` dentro de `style="..."` cuando hace falta.
 *
 * Tailwind: Puppeteer corre Chromium real → soporta oklch, color-mix y
 * backdrop-filter. Kitten logo: SVG inline para no depender de assets externos.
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
 * Bloque `:root` único con TODA la paleta brand. Cualquier cambio de color
 * vive acá — nunca en el markup.
 */
const BRAND_THEME_CSS = `
:root {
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
        <tr class="hover:bg-slate-50/50 transition">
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
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet" />
  <style>
    ${BRAND_THEME_CSS}
    @page {
      size: A4;
      margin: 0;
    }
    html, body {
      margin: 0;
      padding: 0;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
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
      background-color: white;
    }
  </style>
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
      <div class="overflow-hidden rounded-2xl border border-slate-200 bg-white/40 backdrop-blur-sm mb-10 shadow-sm">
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
        <div class="bg-white/60 p-6 rounded-2xl border border-slate-200 text-slate-700 shadow-sm backdrop-blur-sm">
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

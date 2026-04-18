const BRAND_COLOR = '#0f172a';
const ACCENT_COLOR = '#6366f1';
// Gradiente de 3 colores (índigo -> púrpura -> magenta) alineado con el preview
// del presupuesto en frontend. Reemplaza el antiguo de 2 colores.
const ACCENT_GRADIENT = 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #ec4899 100%)';
const BG_COLOR = '#f8f7f4';
const SITE_URL = process.env['FRONTEND_URL'] ?? 'https://martasubliarte.com';
const WHATSAPP_NUMBER = process.env['WHATSAPP_BUSINESS_NUMBER'] ?? '34676791445';
const KITTEN_LOGO_URL = process.env['MARTA_KITTEN_LOGO_URL'] ?? `${SITE_URL}/kitten-logo.svg`;

/**
 * Subject exacto usado en el envío del presupuesto finalizado (`sendBudgetFinalized`).
 * Exportado para que el servicio de presupuestos pueda loggearlo en `budget_email_log`
 * sin duplicar el string — fuente única de verdad.
 */
export function budgetReadySubject(title: string): string {
  return `Tu presupuesto para "${title}" está listo`;
}

function baseTemplate(content: string, headerSubtitle?: string, customSignature?: string): string {
  const signatureSection = customSignature
    ? `<div style="border-top:1px solid #e8ecf0;padding-top:20px;">${customSignature}</div>`
    : `<div style="border-top:1px solid #e8ecf0;padding-top:20px;">
        <p style="margin:0;font-size:14px;color:#64748b;font-style:italic;">Con cariño,</p>
        <p style="margin:5px 0 0;font-size:17px;font-weight:800;color:${BRAND_COLOR};">Marta</p>
        <p style="margin:4px 0 0;font-size:12px;color:#94a3b8;">marta@martasubliarte.com · +34 676 791 445</p>
      </div>`;

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Marta Subliarte</title>
</head>
<body style="margin:0;padding:0;background-color:${BG_COLOR};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${BG_COLOR};padding:40px 20px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 8px 40px rgba(0,0,0,0.10);">

          <!-- Header gradient (3-color brand gradient + kitten logo left, text right) -->
          <tr>
            <td style="background:${ACCENT_GRADIENT};padding:36px 40px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="96" valign="middle" style="padding-right:18px;">
                    <img src="${KITTEN_LOGO_URL}" alt="Marta Subliarte"
                         width="80" height="80"
                         style="display:block;width:80px;height:80px;border-radius:16px;background:#ffffff;padding:8px;box-sizing:border-box;">
                  </td>
                  <td valign="middle">
                    <h1 style="color:#ffffff;margin:0;font-size:26px;font-weight:900;letter-spacing:-0.5px;line-height:1.15;">Marta Subliarte</h1>
                    <p style="color:rgba(255,255,255,0.92);margin:4px 0 0;font-size:13px;font-weight:600;letter-spacing:0.3px;">Regalos Personalizados y Diseño</p>
                    <p style="color:rgba(255,255,255,0.78);margin:8px 0 0;font-size:12px;letter-spacing:0.4px;">${headerSubtitle ?? 'Regalos personalizados con amor'}</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding:40px 40px 24px;">
              ${content}
            </td>
          </tr>

          <!-- Signature -->
          <tr>
            <td style="padding:0 40px 28px;">
              ${signatureSection}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background:${BG_COLOR};padding:24px 40px;text-align:center;border-top:1px solid #eee;">
              <div style="margin-bottom:16px;">
                <a href="https://wa.me/${WHATSAPP_NUMBER}?text=Hola%20Marta,%20vengo%20de%20un%20email"
                   style="display:inline-block;padding:11px 22px;background:#25D366;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:13px;">
                  Escribirme por WhatsApp
                </a>
              </div>
              <p style="margin:0;font-size:12px;color:#94a3b8;">¿Tienes alguna pregunta? Escríbenos a <a href="mailto:marta@martasubliarte.com" style="color:${ACCENT_COLOR};text-decoration:none;">marta@martasubliarte.com</a></p>
              <p style="margin:6px 0 0;font-size:11px;color:#cbd5e1;">© 2026 Marta Subliarte. Todos los derechos reservados.</p>
              <p style="margin:4px 0 0;font-size:11px;color:#cbd5e1;">Si no esperabas este mensaje, puedes ignorarlo tranquilamente.</p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Builds the final HTML for a newsletter campaign.
 * Wraps body content in the brand template with optional custom signature.
 * If the admin provides a full HTML document, it is sent as-is.
 */
export function buildCampaignEmail(htmlContent: string, customSignature?: string | null): string {
  const trimmed = htmlContent.trim().toLowerCase();
  if (trimmed.startsWith('<!doctype') || trimmed.startsWith('<html')) {
    return htmlContent;
  }
  return baseTemplate(htmlContent, 'Novedades de Marta Subliarte', customSignature ?? undefined);
}

function ctaButton(text: string, url: string, bg = ACCENT_GRADIENT): string {
  return `<a href="${url}" style="display:inline-block;padding:15px 34px;background:${bg};color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:15px;margin:8px 0;letter-spacing:0.2px;">${text}</a>`;
}

function accentButton(text: string, url: string, bg = '#22c55e'): string {
  return `<a href="${url}" style="display:inline-block;padding:14px 28px;background:${bg};color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:14px;margin:4px;">${text}</a>`;
}

function infoBox(content: string): string {
  return `<div style="background:#f0f4ff;border-radius:12px;padding:20px 22px;margin:20px 0;">
    ${content}
  </div>`;
}

function sectionTitle(text: string): string {
  return `<h2 style="color:${BRAND_COLOR};font-size:22px;font-weight:800;margin:0 0 16px;line-height:1.3;">${text}</h2>`;
}

function bodyText(text: string): string {
  return `<p style="color:#4a4a6a;font-size:15px;line-height:1.75;margin:0 0 16px;">${text}</p>`;
}

export const EmailTemplates = {
  welcomeRegistration(name: string): { subject: string; html: string } {
    return {
      subject: `¡Bienvenido/a a la familia, ${name}!`,
      html: baseTemplate(
        `
        ${sectionTitle(`¡Hola ${name}, bienvenido/a!`)}
        ${bodyText('Nos alegra mucho que estés aquí. Cada pieza que creamos tiene algo especial: <strong>tu historia</strong>.')}
        ${bodyText('Echa un vistazo al catálogo y si ves algo que te guste o tienes una idea propia, no dudes en escribirnos. Siempre podemos crear algo único contigo.')}
        <div style="text-align:center;margin:32px 0;">
          ${ctaButton('Explorar el catálogo', SITE_URL)}
        </div>
      `,
        'Bienvenido/a a la familia',
      ),
    };
  },

  verificationEmail(name: string, link: string): { subject: string; html: string } {
    return {
      subject: 'Confirma tu cuenta en Marta Subliarte',
      html: baseTemplate(
        `
        ${sectionTitle(`¡Ya casi está, ${name}!`)}
        ${bodyText('Gracias por registrarte. Solo falta un paso: confirma tu correo electrónico haciendo clic en el botón de abajo y ya estarás dentro.')}
        <div style="text-align:center;margin:32px 0;">
          ${ctaButton('Confirmar mi cuenta', link)}
        </div>
        <p style="font-size:12px;color:#94a3b8;text-align:center;margin-top:16px;">Si el botón no funciona, copia y pega este enlace en tu navegador:</p>
        <p style="font-size:11px;color:${ACCENT_COLOR};text-align:center;word-break:break-all;margin:4px 0 0;">${link}</p>
      `,
        'Verificación de cuenta',
      ),
    };
  },

  budgetRequested(name: string, title: string): { subject: string; html: string } {
    return {
      subject: `Hemos recibido tu solicitud: "${title}"`,
      html: baseTemplate(
        `
        ${sectionTitle(`¡Hola ${name}!`)}
        ${bodyText(`Hemos recibido tu solicitud de presupuesto para <strong>"${title}"</strong> y ya la estamos revisando con mucho cariño.`)}
        ${infoBox(`<p style="margin:0;font-size:14px;color:#4a4a6a;"><strong>Tiempo de respuesta estimado</strong><br>Entre <strong>24 y 48 horas hábiles</strong>. Si tu proyecto es más complejo, te avisaremos antes.</p>`)}
        ${bodyText('Si mientras tanto se te ocurre algo más o quieres añadir algún detalle, escríbenos sin compromiso. Estamos a tu disposición.')}
        <div style="text-align:center;margin:32px 0;">
          ${ctaButton('Ver mi perfil', SITE_URL + '/profile')}
        </div>
      `,
        'Solicitud recibida',
      ),
    };
  },

  budgetReady(
    name: string,
    title: string,
    pdfUrl: string,
    acceptUrl?: string,
    rejectUrl?: string,
    respondUrl?: string,
  ): { subject: string; html: string } {
    // Preferencia: `respondUrl` (nuevo flujo DB-token, página única accept/reject),
    // fallback a acceptUrl/rejectUrl (legacy HMAC).
    const actionButtons = respondUrl
      ? `
        <p style="font-size:14px;font-weight:600;color:#1a1a2e;margin:28px 0 12px;text-align:center;">Haz clic aquí para aceptar o rechazar este presupuesto:</p>
        <div style="text-align:center;margin-bottom:28px;">
          ${ctaButton('Revisar mi presupuesto', respondUrl)}
        </div>
        <p style="font-size:12px;color:#94a3b8;text-align:center;">El enlace es personal y caduca pronto. Si prefieres hablarlo antes, escríbenos por WhatsApp.</p>`
      : acceptUrl && rejectUrl
        ? `
        <p style="font-size:14px;font-weight:600;color:#1a1a2e;margin:28px 0 12px;text-align:center;">¿Qué te parece? Puedes responder directamente desde aquí:</p>
        <div style="text-align:center;margin-bottom:28px;">
          ${accentButton('Aceptar el presupuesto', acceptUrl, '#22c55e')}
          <a href="${rejectUrl}" style="display:inline-block;background:#ffffff;color:#dc2626;padding:13px 26px;border-radius:999px;text-decoration:none;font-weight:700;font-size:14px;border:2px solid #dc2626;margin:4px;">No, gracias</a>
        </div>
        <p style="font-size:12px;color:#94a3b8;text-align:center;">Si prefieres hablarlo antes de decidir, escríbenos por WhatsApp o responde a este correo.</p>`
        : `${bodyText('Puedes aceptar o rechazar esta propuesta directamente desde tu perfil.')}`;

    return {
      subject: budgetReadySubject(title),
      html: baseTemplate(
        `
        ${sectionTitle(`¡Hola ${name}! Tenemos buenas noticias`)}
        ${bodyText(`Te enviamos con mucho cariño tu presupuesto para <strong>"${title}"</strong>. Lo tienes adjunto a este correo en formato PDF.`)}
        ${bodyText('También puedes descargarlo pulsando el botón de abajo. Dentro encontrarás todos los detalles: precios, plazos y condiciones.')}
        ${infoBox(`<p style="margin:0;font-size:14px;color:#4a4a6a;"><strong>Presupuesto</strong><br>${title}</p>`)}
        <div style="text-align:center;margin:28px 0;">
          ${ctaButton('Descargar presupuesto en PDF', pdfUrl)}
        </div>
        ${actionButtons}
      `,
        'Tu presupuesto está listo',
      ),
    };
  },

  budgetCreatedClient(
    name: string,
    title: string,
    budgetRef: string,
  ): { subject: string; html: string } {
    return {
      subject: `Hemos recibido tu solicitud de presupuesto "${title}"`,
      html: baseTemplate(
        `
        ${sectionTitle(`¡Hola ${name}! Hemos recibido tu solicitud`)}
        ${bodyText(`Se ha registrado correctamente tu solicitud de presupuesto para <strong>"${title}"</strong>. Adjunto a este correo encontrarás el PDF con el resumen.`)}
        ${infoBox(`<p style="margin:0;font-size:14px;color:#4a4a6a;"><strong>Referencia</strong><br><span style="font-size:15px;font-weight:700;color:#0f172a;">#${budgetRef}</span></p><p style="margin:10px 0 0;font-size:13px;color:#4a4a6a;">Te avisaremos en cuanto lo revisemos, normalmente entre <strong>24 y 48 horas hábiles</strong>.</p>`)}
        ${bodyText('Si mientras tanto se te ocurre algún detalle que quieras añadir, escríbenos sin compromiso. Estamos a tu disposición.')}
        <div style="text-align:center;margin:32px 0;">
          ${ctaButton('Ver mi perfil', SITE_URL + '/profile')}
        </div>
      `,
        'Solicitud recibida',
      ),
    };
  },

  budgetCreatedAdmin(
    clientName: string,
    title: string,
    budgetRef: string,
    clientEmail: string,
    clientPhone?: string | null,
  ): { subject: string; html: string } {
    const phoneRow = clientPhone
      ? `<p style="margin:10px 0 0;font-size:14px;color:#4a4a6a;"><strong>Teléfono</strong><br><span style="font-weight:700;color:#0f172a;">${clientPhone}</span></p>`
      : '';
    return {
      subject: `Nuevo presupuesto de ${clientName}`,
      html: baseTemplate(
        `
        ${sectionTitle('¡Nuevo presupuesto!')}
        ${infoBox(`
          <p style="margin:0;font-size:14px;color:#4a4a6a;"><strong>Cliente</strong><br><span style="font-size:16px;font-weight:700;color:#0f172a;">${clientName}</span></p>
          <p style="margin:10px 0 0;font-size:14px;color:#4a4a6a;"><strong>Email</strong><br><span style="font-weight:700;color:#0f172a;">${clientEmail}</span></p>
          ${phoneRow}
          <p style="margin:10px 0 0;font-size:14px;color:#4a4a6a;"><strong>Proyecto</strong><br><span style="font-weight:700;color:#0f172a;">${title}</span></p>
          <p style="margin:10px 0 0;font-size:14px;color:#4a4a6a;"><strong>Referencia</strong><br><span style="font-weight:700;color:#0f172a;">#${budgetRef}</span></p>
        `)}
        <div style="text-align:center;margin:28px 0;">
          ${ctaButton('Gestionar en el panel', SITE_URL + '/admin')}
        </div>
      `,
        'Panel de Administración',
      ),
    };
  },

  budgetReviewingClient(
    name: string,
    title: string,
    budgetRef: string,
  ): { subject: string; html: string } {
    return {
      subject: `Estamos revisando tu presupuesto "${title}"`,
      html: baseTemplate(
        `
        ${sectionTitle(`¡Hola ${name}! Ya nos hemos puesto con ello`)}
        ${bodyText(`Hemos empezado a revisar tu presupuesto para <strong>"${title}"</strong> y lo estamos preparando con mucho cariño.`)}
        ${infoBox(`<p style="margin:0;font-size:14px;color:#4a4a6a;"><strong>Referencia</strong><br><span style="font-size:15px;font-weight:700;color:#0f172a;">#${budgetRef}</span></p><p style="margin:10px 0 0;font-size:13px;color:#4a4a6a;">Te avisaremos en cuanto esté listo. Si necesitamos algún dato adicional, nos pondremos en contacto contigo.</p>`)}
        ${bodyText('Gracias por confiar en nosotros para este proyecto.')}
        <div style="text-align:center;margin:32px 0;">
          ${ctaButton('Ver mi perfil', SITE_URL + '/profile')}
        </div>
      `,
        'Presupuesto en proceso',
      ),
    };
  },

  budgetAcceptedClient(
    name: string,
    title: string,
    budgetRef: string,
  ): { subject: string; html: string } {
    return {
      subject: `¡Gracias por aceptar! Empezamos con "${title}"`,
      html: baseTemplate(
        `
        ${sectionTitle(`¡Muchas gracias, ${name}!`)}
        ${infoBox(`<p style="margin:0;font-size:14px;color:#4a4a6a;"><strong>Proyecto</strong><br><span style="font-size:15px;font-weight:700;color:#0f172a;">${title}</span></p><p style="margin:10px 0 0;font-size:14px;color:#4a4a6a;"><strong>Referencia</strong><br><span style="font-weight:700;color:#0f172a;">#${budgetRef}</span></p>`)}
        ${bodyText('Has aceptado el presupuesto y para nosotros es una gran alegría. Tu pedido ya está <strong>en fabricación</strong>.')}
        ${bodyText('Nos pondremos en contacto contigo en breve para coordinar los detalles, los plazos y el envío. Te iremos informando de cada avance.')}
        ${bodyText('Si necesitas cualquier cosa, estamos a tu disposición.')}
        <div style="text-align:center;margin:32px 0;">
          ${ctaButton('Ver mi perfil', SITE_URL + '/profile')}
        </div>
      `,
        'En fabricación',
      ),
    };
  },

  budgetAcceptedAdmin(
    clientName: string,
    budgetRef: string,
    title: string,
  ): { subject: string; html: string } {
    return {
      subject: `${clientName} ha aceptado el presupuesto #${budgetRef}`,
      html: baseTemplate(
        `
        ${sectionTitle('¡Presupuesto aceptado!')}
        ${infoBox(`
          <p style="margin:0;font-size:14px;color:#4a4a6a;"><strong>Cliente</strong><br><span style="font-size:16px;font-weight:700;color:#0f172a;">${clientName}</span></p>
          <p style="margin:10px 0 0;font-size:14px;color:#4a4a6a;"><strong>Proyecto</strong><br><span style="font-weight:700;color:#0f172a;">${title}</span></p>
          <p style="margin:10px 0 0;font-size:14px;color:#4a4a6a;"><strong>Referencia</strong><br><span style="font-weight:700;color:#0f172a;">#${budgetRef}</span></p>
        `)}
        ${bodyText(`${clientName} ha aceptado el presupuesto. ¡Manos a la obra!`)}
        <div style="text-align:center;margin:28px 0;">
          ${ctaButton('Gestionar pedido', SITE_URL + '/admin')}
        </div>
      `,
        'Panel de Administración',
      ),
    };
  },

  budgetRejectedAdmin(
    clientName: string,
    budgetRef: string,
    title: string,
  ): { subject: string; html: string } {
    return {
      subject: `${clientName} ha rechazado el presupuesto #${budgetRef}`,
      html: baseTemplate(
        `
        ${sectionTitle('Presupuesto rechazado')}
        ${infoBox(`
          <p style="margin:0;font-size:14px;color:#4a4a6a;"><strong>Cliente</strong><br><span style="font-size:16px;font-weight:700;color:#0f172a;">${clientName}</span></p>
          <p style="margin:10px 0 0;font-size:14px;color:#4a4a6a;"><strong>Proyecto</strong><br><span style="font-weight:700;color:#0f172a;">${title}</span></p>
          <p style="margin:10px 0 0;font-size:14px;color:#4a4a6a;"><strong>Referencia</strong><br><span style="font-weight:700;color:#0f172a;">#${budgetRef}</span></p>
        `)}
        ${bodyText(`${clientName} no continuará con este presupuesto. Si quieres, puedes ponerte en contacto para conocer el motivo.`)}
        <div style="text-align:center;margin:28px 0;">
          ${ctaButton('Ver en el panel', SITE_URL + '/admin')}
        </div>
      `,
        'Panel de Administración',
      ),
    };
  },

  budgetInProgressClient(
    name: string,
    title: string,
    budgetRef: string,
  ): { subject: string; html: string } {
    return {
      subject: `Tu pedido "${title}" está en fabricación`,
      html: baseTemplate(
        `
        ${sectionTitle(`¡Hola ${name}! Ya estamos en ello`)}
        ${infoBox(`<p style="margin:0;font-size:14px;color:#4a4a6a;"><strong>Proyecto</strong><br><span style="font-size:15px;font-weight:700;color:#0f172a;">${title}</span></p><p style="margin:10px 0 0;font-size:14px;color:#4a4a6a;"><strong>Referencia</strong><br><span style="font-weight:700;color:#0f172a;">#${budgetRef}</span></p>`)}
        ${bodyText('Tu pedido ya está <strong>en fabricación</strong>. Nos ponemos manos a la obra con todo el detalle y el cariño que se merece.')}
        ${bodyText('Te avisaremos en cuanto esté listo para coordinar la entrega. Si tienes cualquier duda, no dudes en escribirnos.')}
        <div style="text-align:center;margin:32px 0;">
          ${ctaButton('Ver mi perfil', SITE_URL + '/profile')}
        </div>
      `,
        'En fabricación',
      ),
    };
  },

  budgetCompletedClient(
    name: string,
    title: string,
    budgetRef: string,
  ): { subject: string; html: string } {
    return {
      subject: `¡Tu pedido "${title}" ya está listo!`,
      html: baseTemplate(
        `
        ${sectionTitle(`¡Hola ${name}! Ha quedado precioso`)}
        ${infoBox(`<p style="margin:0;font-size:14px;color:#4a4a6a;"><strong>Proyecto</strong><br><span style="font-size:15px;font-weight:700;color:#0f172a;">${title}</span></p><p style="margin:10px 0 0;font-size:14px;color:#4a4a6a;"><strong>Referencia</strong><br><span style="font-weight:700;color:#0f172a;">#${budgetRef}</span></p>`)}
        ${bodyText('Tu pedido ya está terminado y ha quedado perfecto. Estamos deseando que lo tengas entre las manos.')}
        ${bodyText('Nos pondremos en contacto contigo para coordinar la <strong>entrega o el envío</strong>. Si prefieres escribirnos tú primero, puedes hacerlo por WhatsApp.')}
        <div style="text-align:center;margin:32px 0;">
          ${ctaButton('Escribirnos por WhatsApp', `https://wa.me/${WHATSAPP_NUMBER}?text=Hola%20Marta,%20mi%20pedido%20est%C3%A1%20listo%20(%23${budgetRef})`)}
        </div>
      `,
        'Tu pedido está listo',
      ),
    };
  },

  orderConfirmation(
    name: string,
    orderId: string,
    total: number,
    items: { name: string; quantity: number; price: number }[],
  ): { subject: string; html: string } {
    const itemRows = items
      .map(
        (i, idx) => `
      <tr style="background:${idx % 2 === 0 ? '#ffffff' : '#f8f7f4'};">
        <td style="padding:12px 14px;font-size:14px;color:#334155;border-bottom:1px solid #f1f5f9;">${i.name}</td>
        <td style="padding:12px 14px;font-size:14px;color:#334155;text-align:center;border-bottom:1px solid #f1f5f9;">${i.quantity}</td>
        <td style="padding:12px 14px;font-size:14px;color:#334155;text-align:right;border-bottom:1px solid #f1f5f9;">${i.price.toFixed(2)} &euro;</td>
      </tr>
    `,
      )
      .join('');

    return {
      subject: `Pedido confirmado #${orderId.slice(0, 8)}`,
      html: baseTemplate(
        `
        ${sectionTitle(`¡Muchas gracias, ${name}!`)}
        ${bodyText('Tu pedido está confirmado y ya nos hemos puesto manos a la obra. Aquí tienes el resumen:')}
        <table width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0;border-radius:10px;overflow:hidden;border:1px solid #e8ecf0;">
          <tr style="background:#f0f4ff;">
            <th style="padding:11px 14px;text-align:left;font-size:12px;font-weight:700;color:#4a4a6a;letter-spacing:0.04em;text-transform:uppercase;">Producto</th>
            <th style="padding:11px 14px;text-align:center;font-size:12px;font-weight:700;color:#4a4a6a;letter-spacing:0.04em;text-transform:uppercase;">Cant.</th>
            <th style="padding:11px 14px;text-align:right;font-size:12px;font-weight:700;color:#4a4a6a;letter-spacing:0.04em;text-transform:uppercase;">Precio</th>
          </tr>
          ${itemRows}
          <tr style="background:#667eea;">
            <td colspan="2" style="padding:14px;font-weight:800;font-size:15px;color:#ffffff;">Total</td>
            <td style="padding:14px;font-weight:800;font-size:15px;color:#ffffff;text-align:right;">${total.toFixed(2)} &euro;</td>
          </tr>
        </table>
        ${bodyText('Te iremos informando en cada paso: cuando esté en preparación, listo y enviado. Si tienes cualquier duda, aquí estamos.')}
        <div style="text-align:center;margin:28px 0;">
          ${ctaButton('Ver mi pedido', SITE_URL + '/profile')}
        </div>
      `,
        'Pedido confirmado',
      ),
    };
  },

  orderShipped(
    name: string,
    orderId: string,
    trackingNumber?: string,
  ): { subject: string; html: string } {
    const trackingBox = trackingNumber
      ? infoBox(
          `<p style="margin:0;font-size:14px;color:#4a4a6a;"><strong>Número de seguimiento</strong><br><span style="font-size:18px;font-weight:800;color:#0f172a;letter-spacing:1px;">${trackingNumber}</span></p>`,
        )
      : '';

    return {
      subject: `¡Tu pedido #${orderId.slice(0, 8)} ya está en camino!`,
      html: baseTemplate(
        `
        ${sectionTitle(`¡Hola ${name}! Ya ha salido`)}
        ${bodyText(`Tu pedido <strong>#${orderId.slice(0, 8)}</strong> ya ha salido de nuestras manos y está de camino hacia ti.`)}
        ${trackingBox}
        ${bodyText('Calcula que lo recibirás en los próximos <strong>2-5 días hábiles</strong>. Si tarda un poquito más, no te preocupes y escríbenos sin problema.')}
        <div style="text-align:center;margin:32px 0;">
          ${ctaButton('Ver mi pedido', SITE_URL + '/profile')}
        </div>
      `,
        'Tu pedido está en camino',
      ),
    };
  },

  orderDelivered(name: string, orderId: string): { subject: string; html: string } {
    return {
      subject: `¡Tu pedido #${orderId.slice(0, 8)} ha sido entregado!`,
      html: baseTemplate(
        `
        ${sectionTitle(`¡Hola ${name}! Ya ha llegado`)}
        ${bodyText(`Tu pedido <strong>#${orderId.slice(0, 8)}</strong> ya ha sido entregado. ¡Esperamos que te guste mucho!`)}
        ${bodyText('Si tienes algún problema o quieres contarnos qué te ha parecido, nos encantaría saberlo. Y si te ha gustado... ¡una pequeña foto nos ayudaría mucho para el portfolio!')}
        <div style="text-align:center;margin:32px 0;">
          ${ctaButton('Ver mi perfil', SITE_URL + '/profile')}
        </div>
      `,
        'Pedido entregado',
      ),
    };
  },

  orderReady(name: string, orderId: string): { subject: string; html: string } {
    return {
      subject: `¡Tu pedido #${orderId.slice(0, 8)} ya está listo!`,
      html: baseTemplate(
        `
        ${sectionTitle(`¡Hola ${name}! Ha quedado precioso`)}
        ${bodyText(`Tu pedido <strong>#${orderId.slice(0, 8)}</strong> ya está terminado y ha quedado perfecto. Estamos dejándolo listo para el envío.`)}
        ${bodyText('Te avisaremos en cuanto esté de camino hacia ti.')}
        <div style="text-align:center;margin:32px 0;">
          ${ctaButton('Ver mi pedido', SITE_URL + '/profile')}
        </div>
      `,
        'Tu pedido está listo',
      ),
    };
  },

  adminNotification(subject: string, message: string): { subject: string; html: string } {
    return {
      subject,
      html: baseTemplate(
        `
        ${sectionTitle('Notificación del Sistema')}
        ${infoBox(`<p style="margin:0;font-size:14px;color:#4a4a6a;">${message}</p>`)}
        <div style="text-align:center;margin:32px 0;">
          ${ctaButton('Ir al panel de administración', SITE_URL + '/admin')}
        </div>
      `,
        'Panel de Administración',
      ),
    };
  },

  budgetRequestConfirmation(
    name: string,
    title: string,
    pdfUrl?: string,
  ): { subject: string; html: string } {
    const pdfSection = pdfUrl
      ? `<div style="text-align:center;margin:24px 0;">
          ${ctaButton('Ver tu solicitud en PDF', pdfUrl)}
        </div>`
      : '';
    return {
      subject: `Hemos recibido tu solicitud: "${title}"`,
      html: baseTemplate(
        `
        ${sectionTitle(`¡Hola ${name}!`)}
        ${bodyText(`Hemos recibido tu solicitud de presupuesto para <strong>"${title}"</strong> y ya la tenemos registrada.`)}
        ${infoBox(`<p style="margin:0;font-size:14px;color:#4a4a6a;"><strong>Solicitud</strong><br>${title}</p><p style="margin:10px 0 0;font-size:13px;color:#4a4a6a;">Tiempo de respuesta estimado: <strong>24–48 horas hábiles</strong></p>`)}
        ${bodyText('Mientras tanto, si se te ocurre algo más, escríbenos con total confianza. Estamos a tu disposición.')}
        ${pdfSection}
        <div style="text-align:center;margin:28px 0;">
          ${ctaButton('Ver mi perfil', SITE_URL + '/profile')}
        </div>
      `,
        'Solicitud confirmada',
      ),
    };
  },

  adminNewRequest(clientName: string, pdfUrl: string): { subject: string; html: string } {
    const pdfSection = pdfUrl
      ? `<div style="text-align:center;margin:20px 0;">
          ${ctaButton('Ver PDF de la solicitud', pdfUrl)}
        </div>`
      : '';
    return {
      subject: `Nueva solicitud de presupuesto de ${clientName}`,
      html: baseTemplate(
        `
        ${sectionTitle('¡Nueva solicitud!')}
        ${infoBox(`<p style="margin:0;font-size:14px;color:#4a4a6a;"><strong>Cliente</strong><br><span style="font-size:16px;font-weight:700;color:#0f172a;">${clientName}</span></p>`)}
        ${bodyText('Revísala y prepara la cotización cuando puedas.')}
        ${pdfSection}
        <div style="text-align:center;margin:28px 0;">
          ${ctaButton('Gestionar en el panel', SITE_URL + '/admin')}
        </div>
      `,
        'Panel de Administración',
      ),
    };
  },

  budgetAccepted(name?: string, reference?: string): { subject: string; html: string } {
    const greeting = name || 'amigo/a';
    const refBox = reference
      ? infoBox(
          `<p style="margin:0;font-size:14px;color:#4a4a6a;"><strong>Referencia del presupuesto</strong><br><span style="font-size:15px;font-weight:700;color:#0f172a;">${reference}</span></p>`,
        )
      : '';
    return {
      subject: `¡Has aceptado el presupuesto! Empezamos${reference ? ` (${reference})` : ''}`,
      html: baseTemplate(
        `
        ${sectionTitle(`¡Gracias ${greeting}, empezamos!`)}
        ${refBox}
        ${bodyText('Has aceptado el presupuesto y para nosotros es una gran alegría. Tu pedido ya está <strong>en preparación</strong>.')}
        ${bodyText('Te iremos informando de cada avance. Si en algún momento quieres cambiar algo o tienes dudas, escríbenos sin problema.')}
        <div style="text-align:center;margin:32px 0;">
          ${ctaButton('Ver mi perfil', SITE_URL + '/profile')}
        </div>
      `,
        'Presupuesto aceptado',
      ),
    };
  },

  budgetRejected(name?: string, reference?: string): { subject: string; html: string } {
    const greeting = name || 'amigo/a';
    const refBox = reference
      ? infoBox(
          `<p style="margin:0;font-size:14px;color:#4a4a6a;"><strong>Referencia</strong><br>${reference}</p>`,
        )
      : '';
    return {
      subject: `¡Sin problema! Seguimos en contacto${reference ? ` (${reference})` : ''}`,
      html: baseTemplate(
        `
        ${sectionTitle(`Hola ${greeting}, entendemos tu decisión`)}
        ${refBox}
        ${bodyText('No te preocupes en absoluto. Si en algún momento quieres que revisemos el presupuesto, lo ajustemos o creemos algo diferente, aquí estamos.')}
        ${bodyText('Siempre es un gusto hablar contigo. ¡Hasta la próxima!')}
        <div style="text-align:center;margin:32px 0;">
          ${ctaButton('Escríbenos por WhatsApp', `https://wa.me/${WHATSAPP_NUMBER}?text=Hola%20Marta,%20quiero%20revisar%20el%20presupuesto`)}
        </div>
      `,
        'Seguimos en contacto',
      ),
    };
  },

  couponGift(
    name: string,
    code: string,
    discountType: 'percentage' | 'fixed',
    discountValue: number,
    expiryDate?: string | null,
  ): { subject: string; html: string } {
    const discountText =
      discountType === 'percentage'
        ? `${discountValue}% de descuento`
        : `${discountValue}\u20AC de descuento`;

    const expiryLine = expiryDate
      ? `<p style="font-size:12px;color:#94a3b8;margin:8px 0 0;">Válido hasta: ${new Date(expiryDate).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })}</p>`
      : '';

    return {
      subject: `¡Tenemos un regalo para ti, ${name}!`,
      html: baseTemplate(
        `
        ${sectionTitle(`¡Hola ${name}!`)}
        ${bodyText('Como agradecimiento especial por formar parte de esta comunidad, queremos regalarte un cupón exclusivo:')}
        <div style="text-align:center;margin:28px 0;padding:28px 20px;border:2px dashed ${ACCENT_COLOR};border-radius:16px;background:#f0f4ff;">
          <p style="font-size:36px;font-weight:900;letter-spacing:6px;color:${BRAND_COLOR};margin:0;">${code}</p>
          <p style="font-size:18px;font-weight:700;color:#4a4a6a;margin:10px 0 0;">${discountText}</p>
          ${expiryLine}
        </div>
        <p style="font-size:14px;color:#94a3b8;text-align:center;margin:0 0 28px;">Usa el código al finalizar tu compra y listo.</p>
        <div style="text-align:center;margin:0 0 8px;">
          ${ctaButton('Ir a la tienda', SITE_URL)}
        </div>
      `,
        'Un regalo para ti',
      ),
    };
  },

  conversationReply(clientName: string, messagePreview: string): { subject: string; html: string } {
    const truncated =
      messagePreview.length > 200 ? messagePreview.slice(0, 200) + '...' : messagePreview;
    return {
      subject: 'Tienes una nueva respuesta de Marta',
      html: baseTemplate(
        `
        ${sectionTitle(`¡Hola ${clientName}!`)}
        ${bodyText('Hemos respondido a tu conversación:')}
        <div style="background:${BG_COLOR};border-left:4px solid ${ACCENT_COLOR};padding:16px 20px;margin:16px 0;border-radius:0 10px 10px 0;">
          <p style="font-size:14px;line-height:1.7;color:#334155;margin:0;font-style:italic;">${truncated}</p>
        </div>
        ${bodyText('Entra en tu perfil para leer el mensaje completo y seguir la conversación.')}
        <div style="text-align:center;margin:28px 0;">
          ${ctaButton('Ver conversación', SITE_URL + '/profile')}
        </div>
      `,
        'Nueva respuesta',
      ),
    };
  },

  customRequestResponse(
    clientName: string,
    adminResponse: string,
    proposedPrice: number,
  ): { subject: string; html: string } {
    return {
      subject: 'Respuesta a tu solicitud personalizada',
      html: baseTemplate(
        `
        ${sectionTitle(`¡Hola ${clientName}!`)}
        ${bodyText('Hemos revisado tu solicitud personalizada y te contamos lo que podemos hacer:')}
        <div style="background:${BG_COLOR};border-left:4px solid ${ACCENT_COLOR};padding:16px 20px;margin:16px 0;border-radius:0 10px 10px 0;">
          <p style="font-size:14px;line-height:1.7;color:#334155;margin:0;">${adminResponse}</p>
        </div>
        <div style="text-align:center;margin:24px 0;padding:20px;background:#f0f4ff;border-radius:14px;">
          <p style="font-size:13px;color:#64748b;margin:0 0 6px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;">Precio propuesto</p>
          <p style="font-size:34px;font-weight:900;color:${BRAND_COLOR};margin:0;letter-spacing:-1px;">${proposedPrice.toFixed(2)} EUR</p>
        </div>
        ${bodyText('Si te interesa, responde a este correo o escríbenos por WhatsApp y lo cerramos.')}
        <div style="text-align:center;margin:28px 0;">
          ${ctaButton('Ver mi solicitud', SITE_URL + '/profile')}
        </div>
      `,
        'Respuesta a tu solicitud',
      ),
    };
  },

  adminNewOrder(
    clientName: string,
    orderId: string,
    total: number,
    items: { name: string; quantity: number; price: number }[],
  ): { subject: string; html: string } {
    const itemList = items
      .map(
        (i) =>
          `<li style="margin:4px 0;font-size:14px;color:#334155;">${i.name} × ${i.quantity} — ${i.price.toFixed(2)} €</li>`,
      )
      .join('');
    return {
      subject: `Nuevo pedido #${orderId.slice(0, 8)} de ${clientName}`,
      html: baseTemplate(
        `
        ${sectionTitle('¡Nuevo pedido recibido!')}
        ${infoBox(`
          <p style="margin:0;font-size:14px;color:#4a4a6a;"><strong>Cliente</strong><br><span style="font-size:16px;font-weight:700;color:#0f172a;">${clientName}</span></p>
          <p style="margin:10px 0 0;font-size:14px;color:#4a4a6a;"><strong>Referencia</strong><br><span style="font-weight:700;color:#0f172a;">#${orderId.slice(0, 8).toUpperCase()}</span></p>
          <p style="margin:10px 0 0;font-size:14px;color:#4a4a6a;"><strong>Total</strong><br><span style="font-size:18px;font-weight:900;color:#0f172a;">${total.toFixed(2)} €</span></p>
        `)}
        <ul style="padding-left:20px;margin:16px 0;">${itemList}</ul>
        <div style="text-align:center;margin:28px 0;">
          ${ctaButton('Gestionar pedido', SITE_URL + '/admin')}
        </div>
      `,
        'Panel de Administración',
      ),
    };
  },

  paymentFailed(name: string, orderId: string): { subject: string; html: string } {
    return {
      subject: `Problema con tu pago #${orderId.slice(0, 8)}`,
      html: baseTemplate(
        `
        ${sectionTitle(`Hola ${name}, ha habido un problema con tu pago`)}
        ${bodyText(`Tu pedido <strong>#${orderId.slice(0, 8)}</strong> no ha podido procesarse porque el pago ha sido rechazado.`)}
        ${infoBox(`<p style="margin:0;font-size:14px;color:#4a4a6a;">Esto puede ocurrir por saldo insuficiente, datos incorrectos de la tarjeta o una restricción de tu banco. <strong>Tu pedido sigue guardado</strong> y puedes volver a intentarlo cuando quieras.</p>`)}
        ${bodyText('Si el problema persiste, escríbenos y lo resolvemos juntos. Disculpa las molestias.')}
        <div style="text-align:center;margin:32px 0;">
          ${ctaButton('Reintentar el pago', SITE_URL + '/profile')}
        </div>
      `,
        'Problema con el pago',
      ),
    };
  },

  productUpdateNotification(
    subscriberName: string,
    productName: string,
    changeType: 'price_change' | 'new_product',
  ): { subject: string; html: string } {
    const isNew = changeType === 'new_product';
    const description = isNew
      ? `Acabamos de añadir <strong>"${productName}"</strong> al catálogo. ¡Échale un vistazo, creemos que te va a encantar!`
      : `Hemos actualizado el precio de <strong>"${productName}"</strong>. Pásate por la tienda para ver las novedades.`;

    return {
      subject: isNew ? `Nuevo en la tienda: ${productName}` : `Novedad sobre ${productName}`,
      html: baseTemplate(
        `
        ${sectionTitle(`¡Hola ${subscriberName || 'suscriptor/a'}!`)}
        ${infoBox(`<p style="margin:0;font-size:12px;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.06em;">${isNew ? 'Nuevo producto' : 'Actualización de precio'}</p><p style="margin:6px 0 0;font-size:16px;font-weight:700;color:#0f172a;">${productName}</p>`)}
        ${bodyText(description)}
        <div style="text-align:center;margin:28px 0;">
          ${ctaButton('Ver en la tienda', SITE_URL)}
        </div>
      `,
        isNew ? 'Novedad en la tienda' : 'Actualización de precios',
      ),
    };
  },
};

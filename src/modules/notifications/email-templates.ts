const BRAND_COLOR = '#0f172a';
const ACCENT_COLOR = '#6366f1';
const BG_COLOR = '#f8fafc';
const SITE_URL = process.env['FRONTEND_URL'] ?? 'https://martasubliarte.com';
const WHATSAPP_NUMBER =
  process.env['WHATSAPP_BUSINESS_NUMBER'] ?? '34676791445';

function baseTemplate(content: string): string {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin: 0; padding: 0; background: ${BG_COLOR}; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background: ${BG_COLOR};">
    <tr><td align="center" style="padding: 40px 20px;">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.05);">
        <!-- Header -->
        <tr><td style="background: ${BRAND_COLOR}; padding: 32px 40px; text-align: center;">
          <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 900; letter-spacing: -0.5px;">Marta Subliarte</h1>
          <p style="margin: 6px 0 0; color: rgba(255,255,255,0.6); font-size: 12px; letter-spacing: 1px;">REGALOS PERSONALIZADOS CON AMOR</p>
        </td></tr>
        <!-- Content -->
        <tr><td style="padding: 40px;">
          ${content}
        </td></tr>
        <!-- Signature -->
        <tr><td style="padding: 0 40px 24px;">
          <div style="border-top: 1px solid #f1f5f9; padding-top: 20px;">
            <p style="margin: 0; font-size: 14px; color: #334155; font-style: italic;">Con cariño,</p>
            <p style="margin: 4px 0 0; font-size: 16px; font-weight: 700; color: ${BRAND_COLOR};">Marta</p>
            <p style="margin: 4px 0 0; font-size: 12px; color: #94a3b8;">martasubliarte@martasubliarte.com | +34 676 791 445</p>
          </div>
        </td></tr>
        <!-- Footer -->
        <tr><td style="background: ${BG_COLOR}; padding: 24px 40px; text-align: center;">
          <div style="margin-bottom: 16px;">
            <a href="https://wa.me/${WHATSAPP_NUMBER}?text=Hola%20Marta,%20vengo%20de%20un%20email" style="display: inline-block; padding: 10px 20px; background: #25D366; color: white; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 14px;">Escribirme por WhatsApp</a>
          </div>
          <p style="margin: 0; font-size: 12px; color: #94a3b8;">Marta Subliarte &mdash; Hecho con amor</p>
          <p style="margin: 4px 0 0; font-size: 11px; color: #cbd5e1;">Si no esperabas este mensaje, podes ignorarlo tranquilamente.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function ctaButton(text: string, url: string): string {
  return `<a href="${url}" style="display: inline-block; padding: 14px 32px; background: ${BRAND_COLOR}; color: #ffffff; text-decoration: none; border-radius: 10px; font-weight: 700; font-size: 15px; margin: 8px 0;">${text}</a>`;
}

function accentButton(text: string, url: string, bg = ACCENT_COLOR): string {
  return `<a href="${url}" style="display: inline-block; padding: 14px 28px; background: ${bg}; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 700; font-size: 15px; margin: 4px;">${text}</a>`;
}

export const EmailTemplates = {
  welcomeRegistration(name: string): { subject: string; html: string } {
    return {
      subject: `Bienvenido/a a la familia, ${name}!`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Me alegra mucho que estés acá. Cada pieza que creo tiene algo especial: <strong>tu historia</strong>.</p>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Echale un vistazo al catálogo y si ves algo que te gusta o tenés una idea propia, no dudes en escribirme. Siempre podemos crear algo único juntas.</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Explorar el Catálogo', SITE_URL)}
        </div>
      `),
    };
  },

  verificationEmail(
    name: string,
    link: string,
  ): { subject: string; html: string } {
    return {
      subject: 'Confirmá tu cuenta en Marta Subliarte',
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Casi listo, ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Gracias por registrarte. Solo falta un paso: confirmá tu email haciendo clic en el botón de abajo y ya estás adentro.</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Confirmar Mi Cuenta', link)}
        </div>
        <p style="font-size: 13px; color: #64748b; text-align: center;">Si el botón no funciona, copiá y pegá este enlace en tu navegador:</p>
        <p style="font-size: 11px; color: ${ACCENT_COLOR}; text-align: center; word-break: break-all;">${link}</p>
      `),
    };
  },

  budgetRequested(
    name: string,
    title: string,
  ): { subject: string; html: string } {
    return {
      subject: `Recibí tu solicitud: "${title}"`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Recibí tu solicitud de presupuesto para <strong>"${title}"</strong> y ya la estoy revisando.</p>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">En cuanto tenga lista la propuesta te la envío. Generalmente tardo entre <strong>24 y 48 horas</strong>, pero si es algo más complejo te aviso.</p>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Si mientras tanto se te ocurre algo más o querés agregar detalles, escribime sin drama.</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Ver Mi Perfil', SITE_URL + '/profile')}
        </div>
      `),
    };
  },

  budgetReady(
    name: string,
    title: string,
    pdfUrl: string,
    acceptUrl?: string,
    rejectUrl?: string,
  ): { subject: string; html: string } {
    const actionButtons =
      acceptUrl && rejectUrl
        ? `
        <p style="font-size: 15px; font-weight: 600; color: #334155; margin: 24px 0 16px; text-align: center;">¿Qué te parece? Podés responder directamente desde acá:</p>
        <div style="text-align: center; margin-bottom: 32px;">
          ${accentButton('Acepto el presupuesto', acceptUrl, '#16a34a')}
          <a href="${rejectUrl}" style="display: inline-block; background: #ffffff; color: #dc2626; padding: 12px 28px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 15px; border: 2px solid #dc2626; margin: 4px;">No, gracias</a>
        </div>
        <p style="font-size: 13px; color: #94a3b8; text-align: center;">Si preferís charlarlo antes de decidir, escribime por WhatsApp o respondé este email.</p>`
        : `<p style="font-size: 14px; color: #64748b;">Podés aceptar o rechazar esta propuesta desde tu perfil.</p>`;

    return {
      subject: `Tu presupuesto para "${title}" está listo`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Buenas noticias: tu presupuesto para <strong>"${title}"</strong> ya está listo.</p>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Te adjunté el PDF con todos los detalles: precios, plazos y condiciones. También podés descargarlo acá abajo.</p>
        <div style="text-align: center; margin: 24px 0 32px;">
          ${ctaButton('Descargar Presupuesto PDF', pdfUrl)}
        </div>
        ${actionButtons}
      `),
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
        (i) => `
      <tr>
        <td style="padding: 12px 0; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #334155;">${i.name}</td>
        <td style="padding: 12px 0; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #334155; text-align: center;">${i.quantity}</td>
        <td style="padding: 12px 0; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #334155; text-align: right;">${i.price.toFixed(2)} &euro;</td>
      </tr>
    `,
      )
      .join('');

    return {
      subject: `Pedido confirmado #${orderId.slice(0, 8)}`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Gracias ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Tu pedido está confirmado y ya me pongo manos a la obra. Acá tenés el resumen:</p>
        <table width="100%" cellspacing="0" cellpadding="0" style="margin: 24px 0;">
          <tr style="background: ${BG_COLOR};">
            <th style="padding: 12px 0; text-align: left; font-size: 13px; color: #64748b;">Producto</th>
            <th style="padding: 12px 0; text-align: center; font-size: 13px; color: #64748b;">Cant.</th>
            <th style="padding: 12px 0; text-align: right; font-size: 13px; color: #64748b;">Precio</th>
          </tr>
          ${itemRows}
          <tr>
            <td colspan="2" style="padding: 16px 0; font-weight: 700; font-size: 16px; color: ${BRAND_COLOR};">Total</td>
            <td style="padding: 16px 0; font-weight: 700; font-size: 16px; color: ${BRAND_COLOR}; text-align: right;">${total.toFixed(2)} &euro;</td>
          </tr>
        </table>
        <p style="font-size: 15px; line-height: 1.7; color: #334155;">Te voy a ir avisando en cada paso: cuando esté en preparación, listo y enviado. Si tenés alguna duda, acá estoy.</p>
        <div style="text-align: center; margin: 24px 0;">
          ${ctaButton('Ver Mi Pedido', SITE_URL + '/profile')}
        </div>
      `),
    };
  },

  orderShipped(
    name: string,
    orderId: string,
    trackingNumber?: string,
  ): { subject: string; html: string } {
    const trackingHtml = trackingNumber
      ? `<p style="font-size: 16px; line-height: 1.7; color: #334155;">Tu número de seguimiento es: <strong>${trackingNumber}</strong></p>`
      : '';

    return {
      subject: `Tu pedido #${orderId.slice(0, 8)} ya está en camino!`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Tu pedido <strong>#${orderId.slice(0, 8)}</strong> ya salió y está viajando hacia vos.</p>
        ${trackingHtml}
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Calculá recibirlo en los próximos <strong>2-5 días hábiles</strong>. Si tarda un poquito más, no te preocupes y escribime.</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Ver Mi Pedido', SITE_URL + '/profile')}
        </div>
      `),
    };
  },

  orderDelivered(
    name: string,
    orderId: string,
  ): { subject: string; html: string } {
    return {
      subject: `Tu pedido #${orderId.slice(0, 8)} fue entregado!`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Tu pedido <strong>#${orderId.slice(0, 8)}</strong> ya fue entregado. Espero que te encante!</p>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Si tenés algún problema o querés contarme qué te pareció, me encantaría saberlo. Y si te gustó... un fotito no viene mal para el portfolio, eh!</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Ver Mi Perfil', SITE_URL + '/profile')}
        </div>
      `),
    };
  },

  orderReady(name: string, orderId: string): { subject: string; html: string } {
    return {
      subject: `Tu pedido #${orderId.slice(0, 8)} está listo!`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Tu pedido <strong>#${orderId.slice(0, 8)}</strong> ya está terminado y quedó hermoso. Lo estoy preparando para el envío.</p>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Te aviso apenas salga en camino hacia vos.</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Ver Mi Pedido', SITE_URL + '/profile')}
        </div>
      `),
    };
  },

  adminNotification(
    subject: string,
    message: string,
  ): { subject: string; html: string } {
    return {
      subject,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Notificación del Sistema</h2>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">${message}</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Ir al Panel de Admin', SITE_URL + '/admin')}
        </div>
      `),
    };
  },

  budgetRequestConfirmation(
    name: string,
    title: string,
    pdfUrl?: string,
  ): { subject: string; html: string } {
    const pdfSection = pdfUrl
      ? `<div style="text-align: center; margin: 24px 0;">
          ${ctaButton('Ver tu solicitud en PDF', pdfUrl)}
        </div>`
      : '';
    return {
      subject: `Recibí tu solicitud: "${title}"`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Recibí tu solicitud de presupuesto para <strong>"${title}"</strong> y ya la tengo en carpeta.</p>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">La voy a revisar con calma y en <strong>24-48 horas</strong> te envío una propuesta personalizada con todo el detalle.</p>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Mientras tanto, si se te ocurre algo más, escribime con total confianza.</p>
        ${pdfSection}
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Ver Mi Perfil', SITE_URL + '/profile')}
        </div>
      `),
    };
  },

  adminNewRequest(
    clientName: string,
    pdfUrl: string,
  ): { subject: string; html: string } {
    const pdfSection = pdfUrl
      ? `<div style="text-align: center; margin: 24px 0;">
          ${ctaButton('Ver PDF de la solicitud', pdfUrl)}
        </div>`
      : '';
    return {
      subject: `Nueva solicitud de presupuesto de ${clientName}`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Nueva solicitud!</h2>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;"><strong>${clientName}</strong> envió una nueva solicitud de presupuesto. Revisala y prepará la cotización.</p>
        ${pdfSection}
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Gestionar en el Panel', SITE_URL + '/admin')}
        </div>
      `),
    };
  },

  budgetAccepted(
    name?: string,
    reference?: string,
  ): { subject: string; html: string } {
    const greeting = name || 'amigo/a';
    const refLine = reference
      ? `<p style="font-size: 14px; color: #64748b; margin: 8px 0 16px;">Referencia: <strong>${reference}</strong></p>`
      : '';
    return {
      subject: `Aceptaste el presupuesto! Empezamos${reference ? ` (${reference})` : ''}`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Gracias ${greeting}!</h2>
        ${refLine}
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Aceptaste el presupuesto y eso me pone contentísima. Tu pedido ya está <strong>en preparación</strong>.</p>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Te voy a ir avisando de cada avance. Si en algún momento querés cambiar algo o tenés dudas, no dudes en escribirme.</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Ver Mi Perfil', SITE_URL + '/profile')}
        </div>
      `),
    };
  },

  budgetRejected(
    name?: string,
    reference?: string,
  ): { subject: string; html: string } {
    const greeting = name || 'amigo/a';
    const refLine = reference
      ? `<p style="font-size: 14px; color: #64748b; margin: 8px 0 16px;">Referencia: <strong>${reference}</strong></p>`
      : '';
    return {
      subject: `Sin problema! Seguimos en contacto${reference ? ` (${reference})` : ''}`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${greeting}, entiendo tu decisión</h2>
        ${refLine}
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">No te preocupes para nada. Si en algún momento querés que revisemos el presupuesto, lo ajustemos o creemos algo diferente, acá estoy.</p>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Siempre es un gusto charlar con vos. Hasta la próxima!</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Escribirme por WhatsApp', `https://wa.me/${WHATSAPP_NUMBER}?text=Hola%20Marta,%20quiero%20revisar%20el%20presupuesto`)}
        </div>
      `),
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
      ? `<p style="font-size: 14px; color: #64748b; margin: 8px 0 0;">Válido hasta: ${new Date(expiryDate).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })}</p>`
      : '';

    return {
      subject: `Tengo un regalo para vos, ${name}!`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Como agradecimiento especial por ser parte de esta comunidad, te quiero regalar un cupón exclusivo:</p>
        <div style="text-align: center; margin: 32px 0; padding: 24px; border: 2px dashed ${BRAND_COLOR}; border-radius: 12px; background: #f8fafc;">
          <p style="font-size: 32px; font-weight: 900; letter-spacing: 4px; color: ${BRAND_COLOR}; margin: 0;">${code}</p>
          <p style="font-size: 18px; font-weight: 700; color: #334155; margin: 8px 0 0;"><strong>${discountText}</strong></p>
          ${expiryLine}
        </div>
        <p style="font-size: 15px; line-height: 1.7; color: #64748b; text-align: center;">Usá el código al finalizar tu compra y listo.</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Ir a la Tienda', SITE_URL)}
        </div>
      `),
    };
  },

  conversationReply(
    clientName: string,
    messagePreview: string,
  ): { subject: string; html: string } {
    const truncated =
      messagePreview.length > 200
        ? messagePreview.slice(0, 200) + '...'
        : messagePreview;
    return {
      subject: 'Tenés una nueva respuesta de Marta',
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${clientName}!</h2>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Te respondí en tu conversación:</p>
        <div style="background: ${BG_COLOR}; border-left: 4px solid ${ACCENT_COLOR}; padding: 16px; margin: 16px 0; border-radius: 4px;">
          <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0;">${truncated}</p>
        </div>
        <p style="font-size: 15px; line-height: 1.7; color: #64748b;">Entrá a tu perfil para ver el mensaje completo y seguir la charla.</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Ver Conversación', SITE_URL + '/profile')}
        </div>
      `),
    };
  },

  customRequestResponse(
    clientName: string,
    adminResponse: string,
    proposedPrice: number,
  ): { subject: string; html: string } {
    return {
      subject: 'Respuesta a tu solicitud personalizada',
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${clientName}!</h2>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">Revisé tu solicitud personalizada y te cuento lo que podemos hacer:</p>
        <div style="background: ${BG_COLOR}; border-left: 4px solid ${ACCENT_COLOR}; padding: 16px; margin: 16px 0; border-radius: 4px;">
          <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0;">${adminResponse}</p>
        </div>
        <div style="text-align: center; margin: 24px 0; padding: 16px; background: ${BG_COLOR}; border-radius: 8px;">
          <p style="font-size: 14px; color: #64748b; margin: 0 0 4px;">Precio propuesto</p>
          <p style="font-size: 28px; font-weight: 900; color: ${BRAND_COLOR}; margin: 0;">${proposedPrice.toFixed(2)} EUR</p>
        </div>
        <p style="font-size: 15px; line-height: 1.7; color: #334155; text-align: center;">Si te interesa, respondé este email o escribime por WhatsApp y lo cerramos.</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Ver Mi Solicitud', SITE_URL + '/profile')}
        </div>
      `),
    };
  },

  productUpdateNotification(
    subscriberName: string,
    productName: string,
    changeType: 'price_change' | 'new_product',
  ): { subject: string; html: string } {
    const isNew = changeType === 'new_product';
    const headline = isNew
      ? `Nuevo producto: ${productName}`
      : `Actualización de precio: ${productName}`;
    const description = isNew
      ? `Acabo de agregar <strong>"${productName}"</strong> al catálogo. Dale un vistazo, creo que te va a encantar!`
      : `Actualicé el precio de <strong>"${productName}"</strong>. Pasate por la tienda a ver las novedades.`;

    return {
      subject: isNew
        ? `Nuevo en la tienda: ${productName}`
        : `Novedad sobre ${productName}`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${subscriberName || 'suscriptor/a'}!</h2>
        <h3 style="color: #334155; font-size: 18px; margin: 0 0 12px;">${headline}</h3>
        <p style="font-size: 16px; line-height: 1.7; color: #334155;">${description}</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Ver en la Tienda', SITE_URL)}
        </div>
      `),
    };
  },
};

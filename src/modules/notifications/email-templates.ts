const BRAND_COLOR = '#0f172a';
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
        </td></tr>
        <!-- Content -->
        <tr><td style="padding: 40px;">
          ${content}
        </td></tr>
        <!-- Footer -->
        <tr><td style="background: ${BG_COLOR}; padding: 24px 40px; text-align: center;">
          <div style="margin-bottom: 16px;">
            <a href="https://wa.me/${WHATSAPP_NUMBER}?text=Hola%20Marta,%20vengo%20de%20un%20email" style="display: inline-block; padding: 10px 20px; background: #25D366; color: white; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 14px;">Contactar por WhatsApp</a>
          </div>
          <p style="margin: 0; font-size: 12px; color: #94a3b8;">Marta Subliarte - Hecho con amor</p>
          <p style="margin: 4px 0 0; font-size: 11px; color: #cbd5e1;">Si no esperabas este mensaje, puedes ignorarlo.</p>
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

export const EmailTemplates = {
  welcomeRegistration(name: string): { subject: string; html: string } {
    return {
      subject: 'Bienvenido/a a Marta Subliarte',
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Bienvenido/a a Marta Subliarte. Estamos encantados de tenerte.</p>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Explora nuestro catálogo y descubre piezas únicas diseñadas con amor.</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Explorar Catálogo', SITE_URL)}
        </div>
      `),
    };
  },

  verificationEmail(
    name: string,
    link: string,
  ): { subject: string; html: string } {
    return {
      subject: 'Confirma tu cuenta en Marta Subliarte',
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">¡Casi listo, ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Gracias por registrarte en Marta Subliarte. Para empezar a usar tu cuenta, por favor confirma tu dirección de correo electrónico haciendo clic en el siguiente botón:</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Confirmar Mi Cuenta', link)}
        </div>
        <p style="font-size: 14px; color: #64748b; text-align: center;">Si el botón no funciona, copia y pega este enlace en tu navegador:</p>
        <p style="font-size: 12px; color: #8b5cf6; text-align: center; word-break: break-all;">${link}</p>
      `),
    };
  },

  budgetRequested(
    name: string,
    title: string,
  ): { subject: string; html: string } {
    return {
      subject: `Recibimos tu solicitud: ${title}`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Hemos recibido tu solicitud de presupuesto para <strong>"${title}"</strong>.</p>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Estamos revisando los detalles y pronto recibirás una propuesta personalizada.</p>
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
        <p style="font-size: 15px; font-weight: 600; color: #334155; margin: 0 0 16px;">¿Qué querés hacer?</p>
        <div style="margin-bottom: 32px;">
          <a href="${acceptUrl}" style="display: inline-block; background: #16a34a; color: #ffffff; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 15px; margin-right: 12px; margin-bottom: 8px;">Acepto el presupuesto</a>
          <a href="${rejectUrl}" style="display: inline-block; background: #ffffff; color: #dc2626; padding: 12px 28px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 15px; border: 2px solid #dc2626; margin-bottom: 8px;">Rechazar</a>
        </div>`
        : `<p style="font-size: 14px; color: #64748b;">Puedes aceptar o rechazar esta propuesta desde tu perfil.</p>`;

    return {
      subject: `Tu presupuesto para "${title}" está listo`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Buenas noticias: tu presupuesto para <strong>"${title}"</strong> está listo.</p>
        <p style="font-size: 15px; line-height: 1.6; color: #334155;">Encontrarás todos los detalles en el PDF adjunto a este email.</p>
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
        <td style="padding: 12px 0; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #334155; text-align: right;">${i.price.toFixed(2)}€</td>
      </tr>
    `,
      )
      .join('');

    return {
      subject: `Confirmación de pedido #${orderId.slice(0, 8)}`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Gracias ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Tu pedido ha sido confirmado.</p>
        <table width="100%" cellspacing="0" cellpadding="0" style="margin: 24px 0;">
          <tr style="background: ${BG_COLOR};">
            <th style="padding: 12px 0; text-align: left; font-size: 13px; color: #64748b;">Producto</th>
            <th style="padding: 12px 0; text-align: center; font-size: 13px; color: #64748b;">Cant.</th>
            <th style="padding: 12px 0; text-align: right; font-size: 13px; color: #64748b;">Precio</th>
          </tr>
          ${itemRows}
          <tr>
            <td colspan="2" style="padding: 16px 0; font-weight: 700; font-size: 16px; color: ${BRAND_COLOR};">Total</td>
            <td style="padding: 16px 0; font-weight: 700; font-size: 16px; color: ${BRAND_COLOR}; text-align: right;">${total.toFixed(2)}€</td>
          </tr>
        </table>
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
      ? `<p style="font-size: 16px; line-height: 1.6; color: #334155;">Número de seguimiento: <strong>${trackingNumber}</strong></p>`
      : '';

    return {
      subject: `Tu pedido #${orderId.slice(0, 8)} ha sido enviado`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Tu pedido <strong>#${orderId.slice(0, 8)}</strong> ya está en camino.</p>
        ${trackingHtml}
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
      subject: `Tu pedido #${orderId.slice(0, 8)} ha sido entregado`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Tu pedido <strong>#${orderId.slice(0, 8)}</strong> ha sido entregado.</p>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Esperamos que disfrutes tu compra. Si tienes algún problema, no dudes en contactarnos.</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Ver Mi Perfil', SITE_URL + '/profile')}
        </div>
      `),
    };
  },

  orderReady(name: string, orderId: string): { subject: string; html: string } {
    return {
      subject: `Tu pedido #${orderId.slice(0, 8)} está listo`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Tu pedido <strong>#${orderId.slice(0, 8)}</strong> está terminado y listo para ser enviado.</p>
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
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Notificación de Admin</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">${message}</p>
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
          ${ctaButton('Ver solicitud PDF', pdfUrl)}
        </div>`
      : '';
    return {
      subject: `Solicitud recibida: ${title}`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Hemos recibido tu solicitud de presupuesto para <strong>"${title}"</strong>.</p>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Será revisado en <strong>24-48 horas</strong> y recibirás una propuesta personalizada en breve.</p>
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
          ${ctaButton('Ver PDF de solicitud', pdfUrl)}
        </div>`
      : '';
    return {
      subject: `Nueva solicitud de presupuesto — ${clientName}`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Nueva solicitud</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;"><strong>${clientName}</strong> ha enviado una nueva solicitud de presupuesto.</p>
        ${pdfSection}
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Gestionar en Panel Admin', SITE_URL + '/admin')}
        </div>
      `),
    };
  },

  budgetAccepted(): { subject: string; html: string } {
    return {
      subject: 'Tu presupuesto fue aceptado — ¡Empezamos!',
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">¡Gracias por confiar en nosotras!</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Has aceptado tu presupuesto. Tu pedido está ahora <strong>en preparación</strong>.</p>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Te avisaremos en cuanto esté listo. Si tienes dudas, no dudes en contactarnos por WhatsApp.</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Ver Mi Perfil', SITE_URL + '/profile')}
        </div>
      `),
    };
  },

  budgetRejected(): { subject: string; html: string } {
    return {
      subject: 'Nos vemos la próxima — Marta Subliarte',
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Entendemos tu decisión</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Has rechazado el presupuesto. No te preocupes — <strong>seguimos disponibles para volver a presupuestarte</strong> cuando lo necesites.</p>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Si quieres ajustar algo o tienes preguntas, escríbenos por WhatsApp.</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Contactar por WhatsApp', `https://wa.me/${WHATSAPP_NUMBER}?text=Hola%20Marta,%20quiero%20revisar%20el%20presupuesto`)}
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
        : `${discountValue}€ de descuento`;

    const expiryLine = expiryDate
      ? `<p style="font-size: 14px; color: #64748b; margin: 8px 0 0;">Válido hasta: ${new Date(expiryDate).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })}</p>`
      : '';

    return {
      subject: `¡Tenemos un regalo para ti, ${name}!`,
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">¡Hola ${name}!</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Como agradecimiento especial, te enviamos este cupón exclusivo:</p>
        <div style="text-align: center; margin: 32px 0; padding: 24px; border: 2px dashed ${BRAND_COLOR}; border-radius: 12px; background: #f8fafc;">
          <p style="font-size: 32px; font-weight: 900; letter-spacing: 4px; color: ${BRAND_COLOR}; margin: 0;">${code}</p>
          <p style="font-size: 18px; font-weight: 700; color: #334155; margin: 8px 0 0;"><strong>${discountText}</strong></p>
          ${expiryLine}
        </div>
        <p style="font-size: 15px; line-height: 1.6; color: #64748b; text-align: center;">Usá el código al finalizar tu compra.</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Ir a la tienda', SITE_URL)}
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
      subject: 'Tenés una nueva respuesta — Marta Subliarte',
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${clientName}!</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Marta te respondió en tu conversación:</p>
        <div style="background: ${BG_COLOR}; border-left: 4px solid ${BRAND_COLOR}; padding: 16px; margin: 16px 0; border-radius: 4px;">
          <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0;">${truncated}</p>
        </div>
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
      subject: 'Respuesta a tu solicitud personalizada — Marta Subliarte',
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${clientName}!</h2>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">Hemos revisado tu solicitud personalizada y te tenemos una propuesta:</p>
        <div style="background: ${BG_COLOR}; border-left: 4px solid ${BRAND_COLOR}; padding: 16px; margin: 16px 0; border-radius: 4px;">
          <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0;">${adminResponse}</p>
        </div>
        <div style="text-align: center; margin: 24px 0; padding: 16px; background: ${BG_COLOR}; border-radius: 8px;">
          <p style="font-size: 14px; color: #64748b; margin: 0 0 4px;">Precio propuesto</p>
          <p style="font-size: 28px; font-weight: 900; color: ${BRAND_COLOR}; margin: 0;">${proposedPrice.toFixed(2)} EUR</p>
        </div>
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
      ? `Acabamos de agregar <strong>"${productName}"</strong> a nuestro catálogo. ¡No te lo pierdas!`
      : `El precio de <strong>"${productName}"</strong> se actualizó. Revisá las novedades en nuestra tienda.`;

    return {
      subject: '¡Novedades en Marta Subliarte!',
      html: baseTemplate(`
        <h2 style="color: ${BRAND_COLOR}; font-size: 22px; margin: 0 0 16px;">Hola ${subscriberName || 'suscriptor/a'}!</h2>
        <h3 style="color: #334155; font-size: 18px; margin: 0 0 12px;">${headline}</h3>
        <p style="font-size: 16px; line-height: 1.6; color: #334155;">${description}</p>
        <div style="text-align: center; margin: 32px 0;">
          ${ctaButton('Ver en la Tienda', SITE_URL)}
        </div>
      `),
    };
  },
};

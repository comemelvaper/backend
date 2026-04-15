/**
 * Centralised error messages used across 2+ places.
 * Single source of truth — update here, propagates everywhere.
 */
export const Messages = {
  Auth: {
    INVALID_CREDENTIALS: 'Email o contraseña incorrectos',
    SESSION_EXPIRED: 'Tu sesión expiró. Iniciá sesión de nuevo.',
    UNAUTHORIZED: 'Inicia sesión para continuar',
    ACCOUNT_DISABLED: 'Cuenta deshabilitada',
    SESSION_INVALID: 'Sesión expirada o inválida',
    TWO_FA_VERIFICATION_EXPIRED: 'La sesión de verificación expiró. Iniciá sesión de nuevo',
    TWO_FA_VERIFICATION_FAILED: 'Código de verificación incorrecto',
  },
  Products: {
    NOT_FOUND: 'El producto que buscás no existe o fue eliminado',
    LOAD_ERROR: 'Error al cargar los productos. Intentá de nuevo.',
  },
  Reviews: {
    NOT_FOUND: 'Reseña no encontrada',
    ALREADY_EXISTS: 'Ya enviaste una reseña para este producto',
  },
  Orders: {
    NOT_FOUND: 'Orden no encontrada',
    ALREADY_PROCESSED: 'La orden ya fue procesada',
  },
  Categories: {
    NOT_FOUND: 'La categoría no existe',
  },
  Newsletter: {
    CAMPAIGN_NOT_FOUND: 'Campaña no encontrada',
  },
  Budgets: {
    NOT_FOUND: 'No se encontró el presupuesto solicitado',
    TOKEN_EXPIRED: 'Token expirado',
    NO_PERMISSIONS: 'No tenés permisos sobre este presupuesto',
  },
  CostProducts: {
    NOT_FOUND: 'Producto no encontrado',
  },
  WorkTracker: {
    NOT_FOUND: 'No se encontro el registro de trabajo.',
  },
} as const;

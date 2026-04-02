/**
 * @filter HttpExceptionFilter
 * @description Re-exports AllExceptionsFilter as the canonical global exception filter.
 * The full implementation (including 500 sanitization, DB error masking, and stack trace suppression)
 * lives in all-exceptions.filter.ts to avoid duplication.
 *
 * Registered globally in main.ts via: app.useGlobalFilters(new AllExceptionsFilter())
 */
export { AllExceptionsFilter as HttpExceptionFilter } from './all-exceptions.filter';

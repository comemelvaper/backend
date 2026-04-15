# Audit Checklist — marta-web-back

Checklist de seguridad y performance. Correr antes de cada deploy a producción.

## Validation

- [ ] ValidationPipe con `forbidNonWhitelisted: true` en todos los pipes
  ```bash
  grep -r "ValidationPipe" src/
  # Cada instancia debe tener: whitelist: true, forbidNonWhitelisted: true, transform: true
  ```

## Auth Security

- [ ] 2FA: invalidación de sesiones NO silenciosa
  ```bash
  grep -A 10 "sessionError" src/modules/auth/auth.service.ts
  # NO debe haber catch vacío ni comentario "Non-fatal" alrededor de invalidateAllSessions
  # Si falla → debe lanzar InternalServerErrorException con rollback del 2FA
  ```

- [ ] AdminGuard: caché in-memory con TTL (no query a DB por request)
  ```bash
  grep -r "disabledCache\|AdminCacheEntry" src/
  # Debe existir Map<string, { isDisabled: boolean; expiresAt: number }>
  ```

## CORS

- [ ] CORS: whitelist explícita con array, no string matchers
  ```bash
  grep -n "allowedOrigins\|CORS_ORIGINS" src/main.ts
  # Debe ser: allowedOrigins.includes(origin) sobre un array explícito
  ```

## Cookies

- [ ] Cookie de sesión con httpOnly + sameSite:strict + secure (producción)
  ```bash
  grep -A 8 "setSessionCookie" src/modules/auth/auth.service.ts
  # httpOnly: true, sameSite: 'strict', secure: isProduction
  ```

## Supabase

- [ ] RLS activo en todas las tablas con datos de usuario
  ```bash
  grep -r "RLS\|row_level_security\|enable_row_level_security" supabase/migrations/
  ```

- [ ] Funciones SECURITY DEFINER tienen SET search_path = ''
  ```bash
  grep -r "SECURITY DEFINER" supabase/migrations/
  # Cada una debe tener: LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  ```

## CSP

- [ ] Headers CSP configurados en Helmet (main.ts)
  ```bash
  grep -n "contentSecurityPolicy\|helmet" src/main.ts
  # Debe tener default-src, script-src, style-src, frame-ancestors o frameSrc
  ```

## Admin Controllers

- [ ] Controllers admin tienen NoCacheCacheControlInterceptor a nivel de clase
  ```bash
  grep -rn "NoCacheCacheControlInterceptor" src/modules/
  # Verificar: admin-notes, site-config, admin-portfolio, admin-blog, etc.
  ```

# AGENTS.md — marta-web-back

> Reference for AI agents (gga, code-reviewer, etc.) working on this repo.
> Source of truth for repo-specific patterns + ecosystem rules to enforce.

## Repo Context

- **Stack**: NestJS 11, TypeScript strict, Node `>=24.13.1`, Jest 30, Pino logger
- **Purpose**: Backend NestJS para el ecosistema **Marta Subliarte**. Sirve a `marta-web` (ecommerce Angular) y `marta-presupuestos` (admin React). Auth + 2FA TOTP, catálogo + cost-products, orders + Stripe Checkout + webhooks, budgets pipeline, image upload con Sharp, AI agents (OpenAI + Anthropic), PDF generation con Puppeteer, scraping/portfolio/social-sync con puppeteer-extra-stealth, email vía Resend. Despliega en Railway. DB Supabase con RLS estricta.
- **Node**: `>=24.13.1` (`engines.node` — `nvm use 24.13.1` ANTES de cualquier npm).
- **Key dependencies**:
  - `@nestjs/common@11`, `@nestjs/core@11`, `@nestjs/platform-express@11`
  - `@nestjs/event-emitter@3` (eventos cross-module)
  - `@nestjs/throttler@6` (rate limiting), `@nestjs/cache-manager@3`
  - `@supabase/supabase-js@2` (DB + auth — service_role server-only)
  - `nestjs-pino@4` + `pino-http@11` + `pino@10` (logger único — Sentry eliminado)
  - `class-validator@0.15` + `class-transformer@0.5` (DTO validation)
  - `joi@18` (schema validation para configs y boundaries)
  - `helmet@8`, `compression@1`, `cookie-parser@1`, `express-session@1` (security middlewares)
  - `decimal.js@10` (cálculos monetarios)
  - `stripe@20` (payments + webhooks)
  - `resend@6` (transactional email)
  - `puppeteer@24` + `puppeteer-extra@3` + `puppeteer-extra-plugin-stealth@2` (PDFs branded + scraping/social-sync)
  - `sharp@0.34` (image optimization pipeline)
  - `pdfkit@0.18` + `jspdf@4` (alternativas PDF cuando puppeteer no aplica)
  - `otplib@13` + `qrcode@1` (2FA TOTP setup + QR generation)
  - `@anthropic-ai/sdk@0.80` + `openai@6` (AI agents — chat, recommendations)
  - `async-mutex@0.5` (mutex para operaciones críticas — orders, payments)

## Coding Standards

- **TypeScript strict mode**. Zero `any`. ESLint 9 + typescript-eslint 8.
- **Build pipeline**: `nest build` (no `tsc` previo separado, NestJS CLI hace typecheck implícito; pero hay que añadir `typecheck` script con `tsc --noEmit` para alinear con `typecheck-before-build.md`).
- **Module per feature** bajo `src/modules/<feature>/` con controller + service + DTOs + entities + spec + module.
- **Naming**: archivos `kebab-case.ts`, clases `PascalCase`, módulos `<feature>.module.ts`.
- **Logger**: `nestjs-pino` con `@InjectPinoLogger(ClassName.name)` — NUNCA `console.*` en `src/`. Sentry ELIMINADO del stack 2026-04-19.
- **Config**: `@nestjs/config` con `validationSchema: Joi.object({...})` para fail-fast en boot.
- **Tests**: `.spec.ts` junto al source. `Test.createTestingModule({ providers: [Service, { provide: Dep, useValue: mock }] })` con UN mock por cada parámetro del constructor (ver `service-mock-consistency.md`).

## Patterns to Enforce

- **DTOs con class-validator** + `forbidNonWhitelisted: true` global pipe. Update DTOs SIEMPRE `extends PartialType(CreateXDto)` — NUNCA `PickType` (`api-contract-superset.md`).
- **Repository → Service → Controller** layering. Controllers thin (validation + DTO mapping), Services con lógica de dominio.
- **`repo.update(id, dto)` SIEMPRE con merge** (`preload()` o filtrar undefined antes) — sin esto, campos undefined del DTO pisan valores DB con NULL (incidente 2026-04 budgets).
- **Image upload**: `@UseInterceptors(FilesInterceptor('file'))` PRIMERO, `@UseInterceptors(ImageOptimizationInterceptor)` DESPUÉS, `@ImageBucket('product-images' | 'review-photos' | ...)` decorator. Orden importa (`image-optimization-policy.md`).
- **Admin controllers**: `@UseInterceptors(NoCacheCacheControlInterceptor)` obligatorio para que panel admin no cachee respuestas.
- **Stripe webhooks**: endpoint público SIN auth, validación de firma con `stripe.webhooks.constructEvent(rawBody, signature, webhookSecret)`. `app.use('/stripe/webhook', express.raw({ type: 'application/json' }))` ANTES del `bodyParser`.
- **2FA**: cuando un usuario activa 2FA → INVALIDAR todas las sesiones previas (`adminClient.auth.admin.updateUserById(userId, {})` o equivalente). Sin esto, account takeover bypass via session token pre-2FA.
- **Cookies de sesión**: `httpOnly: true`, `secure: true` (prod), `sameSite: 'none'` (cross-origin Vercel↔Railway). `sameSite: 'strict'` BLOQUEA cookies en XHR cross-origin → 401 (`cross-origin-cookies-xhr.md`).
- **CORS**: whitelist explícita con `credentials: true`, array de orígenes (sin string matching), incluir `http://localhost:4200` para dev. `CORS_ORIGINS` en env var.
- **Money**: `decimal.js` para todo cálculo monetario. DB Postgres en `NUMERIC(10,2)`. NUNCA Float/Double.
- **Pino redact paths**: `req.headers.authorization`, `req.headers.cookie`, `req.headers["x-api-key"]`, `req.body.password`, `req.body.token`, `res.headers["set-cookie"]`.
- **Rate limiting**: `@nestjs/throttler` global + `@Throttle()` específico en endpoints sensibles (login, 2FA verify, contact, public budgets).
- **Mutex con `async-mutex`** en operaciones críticas (creación de order, asignación de stock, payment intent creation) para evitar race conditions.
- **Puppeteer PDF generation**: `printBackground: true`, `format: 'A4'`, `margin: 0`, `preferCSSPageSize: true`, `waitUntil: 'networkidle0'`. Fuentes embebidas (Google Fonts via `<link rel="preconnect">` o WOFF2 inline).
- **PDF source of truth**: el PDF que se envía al cliente final SIEMPRE se genera server-side con Puppeteer (consistencia visual con preview en marta-presupuestos — `pdf-generation-consistency.md`).
- **Multi-app alignment**: status enum + transitions + email triggers SIEMPRE definidas server-side. Frontends consumen, no deciden (`multi-app-project-alignment.md`).
- **FK over strings**: source of truth = FK (`user_id`, `tier_id`). Strings descriptores solo para display, NUNCA para lógica/filtros (`fk-over-strings.md`).
- **Health checks** en `/health` con `@nestjs/terminus`, `autoLogging.ignore` para no llenar logs.
- **RLS en TODAS las tablas Supabase** + policies que usen `public.is_admin()` (no subqueries directas a `profiles.role`).

## Anti-Patterns Prohibited

1. **`console.log` en `src/`** — Pino único logger. Hook `prevent-console-log.py` bloquea. Excepción: `main.ts` antes del bootstrap.
2. **`@sentry/*` en código activo** — eliminado 2026-04-19. CRITICAL en run-audit.sh.
3. **Service Role Key hardcoded** — `process.env.SUPABASE_SERVICE_ROLE_KEY` SIEMPRE. CRITICAL.
4. **Cualquier secret hardcoded** (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `SUPABASE_URL` con credenciales) — `env-vars-never-hardcoded.md`. Hook bloquea.
5. **`UpdateXDto extends PickType(CreateXDto, [...])`** — usar `PartialType(CreateXDto)`. Subset = data loss garantizado.
6. **`repo.update(id, dto)` sin merge** — pierde campos no definidos en DTO. Usar `preload()` o filter undefined.
7. **`catch {}` vacío** — log + re-throw o error de dominio.
8. **`origin: '*'`** en CORS — whitelist explícita con `credentials: true`.
9. **`sameSite: 'strict'`** en cookies cuando frontend está en otro dominio — bloquea XHR cross-origin (Vercel↔Railway).
10. **`SECURITY DEFINER` sin `SET search_path = ''`** en functions Postgres — search_path injection.
11. **Edge Functions sin `verify_jwt = true`** salvo webhooks documentados (Stripe).
12. **Rows con `user_id IS NULL` sin `guest_session_token`** — sesiones de invitados leakean entre usuarios.
13. **Float/Double en columnas monetarias** — `NUMERIC(10,2)` siempre.
14. **`forbidNonWhitelisted: false`** en validation pipe — bypass de DTOs.
15. **DTO sin `@IsXxx()` decorator import** — el decorator no existe → no valida → silent bypass.
16. **`ImageOptimizationInterceptor` ANTES del multer interceptor** — orden incorrecto, no procesa el buffer.
17. **PDF generado en frontend (`html2canvas`) y enviado por email** — debe ser Puppeteer server-side (consistencia visual).
18. **Stripe webhook sin validación de firma** — endpoint público abierto a inyección.
19. **Activación 2FA sin invalidar sesiones previas** — bypass garantizado.
20. **`Test.createTestingModule({ providers: [AuthService] })`** sin un mock por cada dependencia del constructor — Nest DI explota en runtime (`service-mock-consistency.md` extension).
21. **Migraciones SQL no idempotentes** — `WHERE col IS DISTINCT FROM new_value`, `IF NOT EXISTS`, `CREATE OR REPLACE`.
22. **String descriptor paralelo a FK** (`budgets.type` + `users.tier_id`) — drift garantizado (`fk-over-strings.md`).

## Reference Rules

- `~/.claude/rules/pino-logger-policy.md`
- `~/.claude/rules/env-vars-never-hardcoded.md`
- `~/.claude/rules/supabase-service-role-never-hardcode.md`
- `~/.claude/rules/api-contract-superset.md`
- `~/.claude/rules/fk-over-strings.md`
- `~/.claude/rules/zero-silent-catch.md`
- `~/.claude/rules/cross-origin-cookies-xhr.md`
- `~/.claude/rules/security-rules.md`
- `~/.claude/rules/image-optimization-policy.md`
- `~/.claude/rules/pdf-generation-consistency.md`
- `~/.claude/rules/multi-app-project-alignment.md`
- `~/.claude/rules/multi-app-project-workflow.md`
- `~/.claude/rules/supabase-auto-push.md` — auto `supabase db push` en commits que tocan migrations
- `~/.claude/rules/service-mock-consistency.md` (NestJS extension)
- `~/.claude/rules/code-source-language.md` — strings (subjects email, response messages) en español neutro España
- `~/.claude/rules/typecheck-before-build.md`
- `~/.claude/rules/no-patches-future-first.md`
- `~/.claude/rules/encountered-findings-fix-policy.md`
- `~/.claude/rules/database-patterns.md` (skill)
- `~/.claude/rules/backend-patterns.md` (skill)

## Skill Auto-Activation (paths-glob)

- `backend-patterns/` → `**/*.controller.ts,**/*.service.ts,**/*.module.ts,**/*.repository.ts`
- `database-patterns/` → `**/*.sql,**/migrations/**,**/schema/**`

## Don't Do This

- `console.error('charge failed', err)` → `this.logger.error({ err, context: 'PaymentService.charge', userId, amount }, 'Charge failed')`
- `Sentry.captureException(err)` → `this.logger.error({ err }, 'context')`
- `class UpdateBudgetDto extends PickType(CreateBudgetDto, ['title'])` → `class UpdateBudgetDto extends PartialType(CreateBudgetDto) {}`
- `await this.repo.update(id, dto)` → `const entity = await this.repo.preload({ id, ...dto }); if (!entity) throw new NotFoundException(); return this.repo.save(entity);`
- `try { await this.stripe.charge() } catch {}` → `try { ... } catch (err) { this.logger.error({ err, context: 'PaymentService.charge' }, 'Stripe charge failed'); throw new PaymentFailedException('Pago rechazado', { cause: err }); }`
- `app.enableCors({ origin: '*', credentials: true })` → `app.enableCors({ origin: this.config.get('CORS_ORIGINS').split(','), credentials: true })`
- `cookie: { sameSite: 'strict' }` (Vercel↔Railway) → `{ sameSite: 'none', secure: true, httpOnly: true }`
- `SELECT * FROM budgets WHERE type = 'premium'` → `SELECT b.* FROM budgets b JOIN users u ON u.id = b.user_id JOIN tiers t ON t.id = u.tier_id WHERE t.slug = 'premium'`
- `@UseInterceptors(ImageOptimizationInterceptor, FilesInterceptor('file'))` (orden incorrecto) → `@UseInterceptors(FilesInterceptor('file'), ImageOptimizationInterceptor)` + `@ImageBucket('...')`
- `const stripeKey = 'sk_live_...'` → `this.config.get('STRIPE_SECRET_KEY')` con Joi validation requiriéndola
- Stripe webhook sin firma: `@Post('webhook') handle(@Body() body) {...}` → validar `stripe.webhooks.constructEvent(rawBody, signature, secret)`
- 2FA enable sin revoke: solo update `users.totp_secret` → ADEMÁS `await this.adminClient.auth.admin.updateUserById(userId, {})` para invalidar sesiones
- `providers: [AuthService]` (sin deps) → `providers: [AuthService, { provide: UsersService, useValue: mockUsers }, { provide: JwtService, useValue: mockJwt }, { provide: ConfigService, useValue: mockConfig }, { provide: AuthRateLimitService, useValue: mockRl }, { provide: Auth2FAService, useValue: mock2fa }]`

## Commit Conventions

- Conventional commits + subject-case **lowercase** (commitlint).
- Scopes típicos: `auth`, `2fa`, `budgets`, `orders`, `payments`, `stripe`, `webhooks`, `pdf`, `images`, `ai`, `email`, `security`, `rls`, `migrations`, `infra`, `deps`.
- Independent commits per concern. Migration commits → `chore(db): ...` o `feat(db): ...` y disparan `supabase db push` automático (`supabase-auto-push.md`).
- Multi-app changes (touch back + db + frontends) → coordinar deploys: DB → backend → frontends.
- Ejemplo: `fix(auth): invalidate sessions on 2fa enable to prevent bypass` ✅
- Ejemplo: `fix(budgets): use partialtype + preload to prevent technical_specs data loss` ✅

## Pre-Commit Gates (husky)

1. **gga run** (Guardian Angel). Skips si no hay `ANTHROPIC_API_KEY`.
2. **typecheck** (`tsc --noEmit` — añadir script si no existe).
3. **lint-staged** (eslint --fix + prettier sobre `*.ts`).
4. **commitlint** (subject-case lowercase).

## Pre-Push Gates (6 zero-tolerance)

1. typecheck → 2. build (`nest build`) → 3. test (jest --forceExit) → 4. coverage (≥50%) → 5. lighthouse (skip — backend) → 6. `full-audit` (zero CRITICAL/WARNING).

## Post-Commit Auto-Hooks

- **`supabase db push` automático** cuando el commit toca `supabase/migrations/*.sql` (regla `supabase-auto-push.md`). Si la migración solo es renombre/reorganización (`chore(db): rename ...`), skipea.

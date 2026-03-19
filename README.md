# martaDesigns Backend

NestJS backend for the martaDesigns ecommerce platform. Handles authentication, product catalog, orders with Stripe payments, budget requests, admin operations, and email notifications.

## Tech Stack

- **Framework**: NestJS 11 (Node.js)
- **Language**: TypeScript (Strict Mode)
- **Database / Auth**: Supabase (SDK + Auth)
- **Payments**: Stripe (Checkout Sessions + Webhooks)
- **Email**: Resend
- **Validation**: class-validator / class-transformer
- **Docs**: Swagger (OpenAPI) at `/api/docs`
- **Security**: Helmet, cookie-based sessions (HttpOnly), rate limiting (Throttler)
- **Deployment**: Railway

## Setup

```bash
# 1. Clone and install
git clone <repo-url>
cd marta-web-back
npm install

# 2. Configure environment
cp .env.example .env
# Fill in your actual values in .env

# 3. Run in development
npm run start:dev
```

The API runs on `http://localhost:3000` by default. Swagger docs at `http://localhost:3000/api/docs`.

## Available Scripts

| Script | Description |
|--------|-------------|
| `npm run start:dev` | Start in watch mode (development) |
| `npm run start:debug` | Start with debugger attached |
| `npm run start:prod` | Start production build |
| `npm run build` | Compile TypeScript |
| `npm run lint` | Run ESLint with auto-fix |
| `npm run format` | Format code with Prettier |
| `npm test` | Run unit tests |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:cov` | Run tests with coverage |
| `npm run test:e2e` | Run end-to-end tests |

## Environment Variables

See `.env.example` for the full list. Required variables:

| Variable | Description |
|----------|-------------|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_KEY` | Supabase anon/service key |
| `PORT` | Server port (default: 3000) |
| `STRIPE_SECRET_KEY` | Stripe secret key |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret |
| `RESEND_API_KEY` | Resend API key for transactional email |
| `CORS_ORIGINS` | Comma-separated allowed origins |

## API Overview

| Module | Base Path | Description |
|--------|-----------|-------------|
| Auth | `/auth` | Login, register, session management, password reset (cookie-based) |
| Products | `/products` | Product catalog (CRUD, public listing) |
| Orders | `/orders` | Stripe checkout sessions, order management |
| Webhooks | `/webhooks/stripe` | Stripe payment event processing |
| Budgets | `/budgets` | Custom budget/quote requests |
| Admin | `/admin` | Admin-only operations (role-gated) |
| Notifications | Internal | Email sending via Resend (welcome, order confirmation) |

## Architecture

Clean Architecture with the **Controller-Service** pattern:

1. **Controllers** handle HTTP requests, validation, and response shaping
2. **Services** contain business logic and external integrations
3. **Guards** enforce authentication and authorization
4. **Common** shared filters, interceptors, middleware, and Supabase client

## Security

- **Authentication**: Supabase Auth with HttpOnly secure cookies
- **Rate Limiting**: Global throttler (20 req/min short, 100 req/15min long) with stricter limits on auth endpoints
- **CORS**: Configurable via `CORS_ORIGINS` env var
- **Helmet**: HTTP security headers
- **Validation**: Whitelist-enabled ValidationPipe strips unknown properties

---

Developed for martaDesigns by Adrian Jimenez.

import * as Sentry from '@sentry/nestjs';

Sentry.init({
  dsn: 'https://bdd8596b1c162fbf655bd30399474962@o4511196681011200.ingest.de.sentry.io/4511196750479441',
  sendDefaultPii: true,
  environment: process.env.NODE_ENV ?? 'development',
  enabled: process.env.NODE_ENV === 'production',
});

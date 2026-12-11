import * as Sentry from "@sentry/nextjs";
import { redactFinancialCredentials } from "./src/lib/telemetryPrivacy";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN || process.env.SENTRY_DSN,
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,
  replaysSessionSampleRate: 0.01,
  replaysOnErrorSampleRate: 1.0,
  integrations: [
    Sentry.replayIntegration({
      maskAllText: true,
      maskAllInputs: true,
      blockAllMedia: true,
    }),
  ],
  debug: false,
  /* Drop errors thrown by browser extensions (wallets, password managers and the like) that inject
     scripts into our pages. The Next.js SDK rewrites every frame's origin to app://, so after that a
     chrome-extension://<id>/inject.js frame reads as app:///inject.js and Sentry's server-side
     "browser extension" filter no longer recognises it. denyUrls runs before that rewrite, while the
     extension URL is still intact. Our own bundles are always served from /_next/static. */
  denyUrls: [
    /^chrome-extension:\/\//i,
    /^moz-extension:\/\//i,
    /^safari-(web-)?extension:\/\//i,
    /^webkit-masked-url:\/\//i,
  ],
  beforeSend: redactFinancialCredentials,
  beforeSendTransaction: redactFinancialCredentials,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;

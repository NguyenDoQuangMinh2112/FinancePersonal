// Cloudflare Pages Function: forwards every /api/* request to the API on Render. The browser only
// ever talks to the Pages origin, so the SameSite=Lax refresh cookie keeps working (docs/DEPLOYMENT.md).
interface Env {
  /** e.g. https://finmate-api.onrender.com, without a trailing slash */
  API_ORIGIN?: string;
}

export const onRequest = ({ request, env }: { request: Request; env: Env }) => {
  if (!env.API_ORIGIN) {
    return new Response('Thiếu API_ORIGIN trong cài đặt Cloudflare Pages.', { status: 500 });
  }
  const url = new URL(request.url);
  // The incoming request as init keeps method, headers, body and streaming (Milo SSE, Set-Cookie).
  return fetch(new Request(`${env.API_ORIGIN}${url.pathname}${url.search}`, request));
};

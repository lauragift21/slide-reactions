/**
 * Cloudflare Worker that serves as the backend for slide-reactions.
 *
 * Routes:
 *   GET /ws/:slideId        — WebSocket upgrade, connects to a Durable Object per slide
 *   GET /reactions/:slideId  — REST endpoint returning current reaction counts
 *   OPTIONS *                — CORS preflight
 */

import type { ReactionsDO } from "./reactions-do";
export { ReactionsDO } from "./reactions-do";

interface Env {
  REACTIONS_DO: DurableObjectNamespace<ReactionsDO>;
  /** Comma-separated list of allowed origins. Defaults to "*" */
  ALLOWED_ORIGINS?: string;
}

/** CORS headers for the response */
function corsHeaders(request: Request, env: Env): Record<string, string> {
  const allowedOrigins = env.ALLOWED_ORIGINS?.split(",").map((s) =>
    s.trim(),
  ) ?? ["*"];
  const origin = request.headers.get("Origin") ?? "";

  const allowedOrigin = allowedOrigins.includes("*")
    ? "*"
    : allowedOrigins.includes(origin)
      ? origin
      : "";

  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Upgrade",
    "Access-Control-Max-Age": "86400",
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const cors = corsHeaders(request, env);

    // CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    try {
      // WebSocket upgrade: /ws/:slideId
      const wsMatch = path.match(/^\/ws\/(.+)$/);
      if (wsMatch) {
        const slideId = decodeURIComponent(wsMatch[1]);
        const stub = env.REACTIONS_DO.getByName(slideId);
        return stub.fetch(request);
      }

      // REST: /reactions/:slideId
      const restMatch = path.match(/^\/reactions\/(.+)$/);
      if (restMatch) {
        const slideId = decodeURIComponent(restMatch[1]);
        const stub = env.REACTIONS_DO.getByName(slideId);
        const response = await stub.fetch(
          new Request(request.url, { method: "GET" }),
        );
        const data = await response.json();
        return Response.json(data, { headers: cors });
      }

      // Health check
      if (path === "/" || path === "/health") {
        return Response.json(
          { status: "ok", service: "slide-reactions-worker" },
          { headers: cors },
        );
      }

      return new Response("Not Found", { status: 404, headers: cors });
    } catch (error) {
      console.error("Request failed:", error);
      return Response.json(
        { error: "Internal Server Error" },
        { status: 500, headers: cors },
      );
    }
  },
} satisfies ExportedHandler<Env>;

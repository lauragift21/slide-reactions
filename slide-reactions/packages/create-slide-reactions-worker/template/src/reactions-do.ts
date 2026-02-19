import { DurableObject } from "cloudflare:workers";

interface Env {
  REACTIONS_DO: DurableObjectNamespace<ReactionsDO>;
}

interface ClientMessage {
  type: "react";
  emoji: string;
}

type ReactionRow = {
  emoji: string;
  count: number;
};

/** Maximum allowed length for an emoji string to prevent abuse */
const MAX_EMOJI_LENGTH = 32;

/** Rate limit: max reactions per window */
const RATE_LIMIT_MAX = 10;
/** Rate limit: sliding window in milliseconds (5 seconds) */
const RATE_LIMIT_WINDOW_MS = 5_000;

/**
 * Durable Object that manages live emoji reactions for a single slide.
 *
 * Each slide gets its own DO instance (routed via `getByName(slideId)`).
 * Uses SQLite for persistent storage and the Hibernation API for
 * efficient WebSocket management.
 */
export class ReactionsDO extends DurableObject<Env> {
  /** In-memory rate limit tracker: maps each WebSocket to its recent reaction timestamps */
  private rateLimitMap = new Map<WebSocket, number[]>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Create the reactions table on first instantiation
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS reactions (
          emoji TEXT PRIMARY KEY,
          count INTEGER NOT NULL DEFAULT 0
        )
      `);
    });
  }

  /**
   * Handle incoming HTTP requests. Only WebSocket upgrades are accepted.
   */
  async fetch(request: Request): Promise<Response> {
    const upgradeHeader = request.headers.get("Upgrade");
    if (upgradeHeader !== "websocket") {
      // REST endpoint: return current counts
      return Response.json(this.getCounts());
    }

    // Create WebSocket pair
    const [client, server] = Object.values(new WebSocketPair());

    // Accept the WebSocket using the Hibernation API
    this.ctx.acceptWebSocket(server);

    // Send current counts to the new client
    server.send(
      JSON.stringify({
        type: "counts",
        reactions: this.getCounts(),
      }),
    );

    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * Handle incoming WebSocket messages (Hibernation API).
   */
  async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    if (typeof message !== "string") return;

    let data: ClientMessage;
    try {
      data = JSON.parse(message);
    } catch {
      ws.send(JSON.stringify({ type: "error", message: "Invalid JSON" }));
      return;
    }

    if (data.type !== "react" || typeof data.emoji !== "string") {
      ws.send(
        JSON.stringify({ type: "error", message: "Invalid message format" }),
      );
      return;
    }

    // Validate emoji length to prevent abuse
    if (data.emoji.length === 0 || data.emoji.length > MAX_EMOJI_LENGTH) {
      ws.send(JSON.stringify({ type: "error", message: "Invalid emoji" }));
      return;
    }

    // Rate limiting: sliding window per client
    const now = Date.now();
    let timestamps = this.rateLimitMap.get(ws) ?? [];
    // Remove timestamps outside the window
    timestamps = timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
    if (timestamps.length >= RATE_LIMIT_MAX) {
      ws.send(
        JSON.stringify({
          type: "error",
          message: "Rate limit exceeded. Slow down!",
        }),
      );
      return;
    }
    timestamps.push(now);
    this.rateLimitMap.set(ws, timestamps);

    // Increment the count for this emoji
    this.ctx.storage.sql.exec(
      `INSERT INTO reactions (emoji, count) VALUES (?, 1)
       ON CONFLICT(emoji) DO UPDATE SET count = count + 1`,
      data.emoji,
    );

    // Get the updated count
    const row = this.ctx.storage.sql
      .exec<ReactionRow>(
        "SELECT count FROM reactions WHERE emoji = ?",
        data.emoji,
      )
      .one();

    // Broadcast the update to ALL connected clients
    const update = JSON.stringify({
      type: "reaction",
      emoji: data.emoji,
      count: row.count,
    });

    for (const client of this.ctx.getWebSockets()) {
      try {
        client.send(update);
      } catch {
        // Client disconnected, hibernation will clean up
      }
    }
  }

  /**
   * Handle WebSocket close (Hibernation API).
   */
  async webSocketClose(
    ws: WebSocket,
    _code: number,
    _reason: string,
    _wasClean: boolean,
  ): Promise<void> {
    // Clean up rate limit state for disconnected client
    this.rateLimitMap.delete(ws);
  }

  /**
   * Handle WebSocket errors (Hibernation API).
   */
  async webSocketError(ws: WebSocket, error: unknown): Promise<void> {
    console.error("WebSocket error:", error);
    this.rateLimitMap.delete(ws);
    ws.close(1011, "WebSocket error");
  }

  /**
   * Get all reaction counts as a record.
   */
  private getCounts(): Record<string, number> {
    const rows = this.ctx.storage.sql
      .exec<ReactionRow>("SELECT emoji, count FROM reactions")
      .toArray();

    const counts: Record<string, number> = {};
    for (const row of rows) {
      counts[row.emoji] = row.count;
    }
    return counts;
  }
}

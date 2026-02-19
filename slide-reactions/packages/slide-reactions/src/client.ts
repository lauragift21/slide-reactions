import type {
  ReactionsClientConfig,
  ReactionCounts,
  ClientMessage,
  ServerMessage,
} from "./types";
import { DEFAULT_EMOJIS } from "./types";

/**
 * Framework-agnostic WebSocket client for slide reactions.
 *
 * Manages the WebSocket connection lifecycle, reconnection with
 * exponential backoff, and message parsing.
 *
 * @example
 * ```ts
 * import { SlideReactionsClient } from 'slide-reactions/client'
 *
 * const client = new SlideReactionsClient({
 *   serverUrl: 'wss://my-worker.workers.dev',
 *   slideId: 'slide-0',
 *   onCountsUpdate: (counts) => console.log(counts),
 * })
 *
 * client.connect()
 * client.react('👍')
 * ```
 */
export class SlideReactionsClient {
  private ws: WebSocket | null = null;
  private config: Required<
    Pick<
      ReactionsClientConfig,
      "serverUrl" | "slideId" | "emojis" | "maxReconnectAttempts"
    >
  > &
    ReactionsClientConfig;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private intentionalClose = false;
  private _isConnected = false;
  private _counts: ReactionCounts = {};

  constructor(config: ReactionsClientConfig) {
    this.config = {
      emojis: DEFAULT_EMOJIS,
      maxReconnectAttempts: Infinity,
      ...config,
    };
    // Initialize counts to 0 for all configured emojis
    for (const emoji of this.config.emojis) {
      this._counts[emoji] = 0;
    }
  }

  /** Current reaction counts */
  get counts(): ReactionCounts {
    return { ...this._counts };
  }

  /** Whether the WebSocket is currently connected */
  get isConnected(): boolean {
    return this._isConnected;
  }

  /** Open the WebSocket connection */
  connect(): void {
    this.intentionalClose = false;
    this.reconnectAttempts = 0;
    this.openSocket();
  }

  /** Close the WebSocket connection (no reconnect) */
  disconnect(): void {
    this.intentionalClose = true;
    this.clearReconnectTimer();
    if (this.ws) {
      this.ws.close(1000, "client disconnect");
      this.ws = null;
    }
    this.setConnected(false);
  }

  /** Send a reaction for the given emoji */
  react(emoji: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const message: ClientMessage = { type: "react", emoji };
    this.ws.send(JSON.stringify(message));
  }

  /**
   * Switch to a different slide. Disconnects from the current slide's
   * WebSocket and reconnects to the new one.
   */
  changeSlide(slideId: string): void {
    if (slideId === this.config.slideId) return;
    this.config.slideId = slideId;
    // Reset counts for the new slide
    this._counts = {};
    for (const emoji of this.config.emojis) {
      this._counts[emoji] = 0;
    }
    this.config.onCountsUpdate?.(this.counts);
    // Reconnect to new slide
    this.intentionalClose = true;
    this.clearReconnectTimer();
    if (this.ws) {
      this.ws.close(1000, "slide change");
      this.ws = null;
    }
    this.intentionalClose = false;
    this.reconnectAttempts = 0;
    this.openSocket();
  }

  /** Clean up all resources */
  destroy(): void {
    this.disconnect();
  }

  private openSocket(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }

    const url = `${this.config.serverUrl}/ws/${encodeURIComponent(this.config.slideId)}`;

    try {
      this.ws = new WebSocket(url);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws.addEventListener("open", () => {
      this.reconnectAttempts = 0;
      this.setConnected(true);
    });

    this.ws.addEventListener("message", (event) => {
      this.handleMessage(event.data as string);
    });

    this.ws.addEventListener("close", () => {
      this.setConnected(false);
      if (!this.intentionalClose) {
        this.scheduleReconnect();
      }
    });

    this.ws.addEventListener("error", () => {
      // error is followed by close, reconnect handled there
    });
  }

  private handleMessage(raw: string): void {
    let message: ServerMessage;
    try {
      message = JSON.parse(raw) as ServerMessage;
    } catch {
      return;
    }

    if (message.type === "counts") {
      // Full counts update — merge with defaults so all configured emojis are present
      this._counts = {};
      for (const emoji of this.config.emojis) {
        this._counts[emoji] = message.reactions[emoji] ?? 0;
      }
      this.config.onCountsUpdate?.(this.counts);
    } else if (message.type === "reaction") {
      this._counts[message.emoji] = message.count;
      this.config.onCountsUpdate?.(this.counts);
      this.config.onReaction?.(message.emoji, message.count);
    }
  }

  private setConnected(connected: boolean): void {
    if (this._isConnected !== connected) {
      this._isConnected = connected;
      this.config.onConnectionChange?.(connected);
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= this.config.maxReconnectAttempts) return;
    this.clearReconnectTimer();

    // Exponential backoff: 1s, 2s, 4s, 8s, ... capped at 30s
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);
    this.reconnectAttempts++;

    this.reconnectTimer = setTimeout(() => {
      this.openSocket();
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}

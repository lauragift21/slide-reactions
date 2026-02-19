import type { CSSProperties } from "react";

/** Map of emoji string to its reaction count */
export type ReactionCounts = Record<string, number>;

/** Message sent from client to server */
export type ClientMessage = {
  type: "react";
  emoji: string;
};

/** Messages sent from server to client */
export type ServerMessage =
  | { type: "counts"; reactions: ReactionCounts }
  | { type: "reaction"; emoji: string; count: number };

/** Configuration for the WebSocket client */
export interface ReactionsClientConfig {
  /** WebSocket server URL (e.g., "wss://my-worker.workers.dev") */
  serverUrl: string;
  /** Current slide identifier */
  slideId: string;
  /** Available emoji reactions. Defaults to ['👀', '👍', '❤️', '🤯'] */
  emojis?: string[];
  /** Called when the full counts object updates */
  onCountsUpdate?: (counts: ReactionCounts) => void;
  /** Called when a single reaction is received (useful for animations) */
  onReaction?: (emoji: string, count: number) => void;
  /** Called when connection status changes */
  onConnectionChange?: (connected: boolean) => void;
  /** Maximum reconnection attempts. Defaults to Infinity */
  maxReconnectAttempts?: number;
}

/** Configuration for the React hook */
export interface UseReactionsConfig {
  /** WebSocket server URL (e.g., "wss://my-worker.workers.dev") */
  serverUrl: string;
  /** Current slide identifier — changing this reconnects to a new slide */
  slideId: string;
  /** Available emoji reactions. Defaults to ['👀', '👍', '❤️', '🤯'] */
  emojis?: string[];
}

/** Return type of the useReactions hook */
export interface UseReactionsReturn {
  /** Current reaction counts per emoji */
  counts: ReactionCounts;
  /** Send a reaction for the given emoji */
  react: (emoji: string) => void;
  /** Whether the WebSocket is currently connected */
  isConnected: boolean;
}

/** Props for the ReactionBubble component */
export interface ReactionBubbleProps {
  /** WebSocket server URL (e.g., "wss://my-worker.workers.dev") */
  serverUrl: string;
  /** Current slide identifier */
  slideId: string;
  /** Available emoji reactions. Defaults to ['👀', '👍', '❤️', '🤯'] */
  emojis?: string[];
  /** Position of the bubble. Defaults to "bottom-right" */
  position?: "bottom-right" | "bottom-left" | "top-right" | "top-left";
  /** Play a click sound when reacting. Defaults to true */
  sound?: boolean;
  /** Additional CSS class name */
  className?: string;
  /** Additional inline styles for the container */
  style?: CSSProperties;
}

export const DEFAULT_EMOJIS = ["👀", "👍", "❤️", "🤯"];

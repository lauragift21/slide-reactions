import { useState, useEffect, useCallback, useRef } from "react";
import { SlideReactionsClient } from "../client";
import type {
  UseReactionsConfig,
  UseReactionsReturn,
  ReactionCounts,
} from "../types";
import { DEFAULT_EMOJIS } from "../types";

/**
 * React hook for live slide reactions.
 *
 * Manages a WebSocket connection to the reactions server, automatically
 * reconnecting when the `slideId` changes and cleaning up on unmount.
 *
 * @example
 * ```tsx
 * const { counts, react, isConnected } = useReactions({
 *   serverUrl: 'wss://my-worker.workers.dev',
 *   slideId: currentSlideId,
 * })
 *
 * // counts = { '👀': 3, '👍': 12, '❤️': 5, '🤯': 1 }
 * // react('👍') sends a reaction
 * ```
 */
export function useReactions(config: UseReactionsConfig): UseReactionsReturn {
  const { serverUrl, slideId, emojis = DEFAULT_EMOJIS } = config;

  const initialCounts: ReactionCounts = {};
  for (const emoji of emojis) {
    initialCounts[emoji] = 0;
  }

  const [counts, setCounts] = useState<ReactionCounts>(initialCounts);
  const [isConnected, setIsConnected] = useState(false);
  const clientRef = useRef<SlideReactionsClient | null>(null);

  useEffect(() => {
    const client = new SlideReactionsClient({
      serverUrl,
      slideId,
      emojis,
      onCountsUpdate: (newCounts) => setCounts(newCounts),
      onConnectionChange: (connected) => setIsConnected(connected),
    });

    clientRef.current = client;
    client.connect();

    return () => {
      client.destroy();
      clientRef.current = null;
    };
    // Re-create client when serverUrl or slideId changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverUrl, slideId]);

  const react = useCallback((emoji: string) => {
    clientRef.current?.react(emoji);
  }, []);

  return { counts, react, isConnected };
}

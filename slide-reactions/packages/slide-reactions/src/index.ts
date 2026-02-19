// React components
export { ReactionBubble } from "./components/ReactionBubble";

// React hooks
export { useReactions } from "./hooks/useReactions";

// Vanilla JS client (also available via 'slide-reactions/client')
export { SlideReactionsClient } from "./client";

// Types
export type {
  ReactionCounts,
  ClientMessage,
  ServerMessage,
  ReactionsClientConfig,
  UseReactionsConfig,
  UseReactionsReturn,
  ReactionBubbleProps,
} from "./types";

export { DEFAULT_EMOJIS } from "./types";

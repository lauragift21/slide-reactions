import { useState, useCallback, useEffect, useRef } from "react";
import { useReactions } from "../hooks/useReactions";
import type { ReactionBubbleProps } from "../types";
import { DEFAULT_EMOJIS } from "../types";

// Inject keyframe animation once into the document
let styleInjected = false;
function injectStyles(): void {
  if (styleInjected || typeof document === "undefined") return;
  styleInjected = true;
  const style = document.createElement("style");
  style.textContent = `
    @keyframes sr-pop {
      0% { transform: scale(1); }
      50% { transform: scale(1.4); }
      100% { transform: scale(1); }
    }
    @keyframes sr-fade-in {
      from { opacity: 0; transform: translateY(8px) scale(0.95); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes sr-count-bump {
      0% { transform: scale(1); }
      50% { transform: scale(1.3); }
      100% { transform: scale(1); }
    }
  `;
  document.head.appendChild(style);
}

/**
 * Play a short synthesized "pop" sound using the Web Audio API.
 * No external audio files needed — works in all modern browsers.
 */
let audioCtx: AudioContext | null = null;
function playClickSound(): void {
  try {
    if (!audioCtx) {
      audioCtx = new AudioContext();
    }
    const ctx = audioCtx;

    // Short oscillator burst for a "pop" click
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.type = "sine";
    osc.frequency.setValueAtTime(800, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 0.08);

    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);

    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.1);
  } catch {
    // Audio not available — silently ignore
  }
}

const POSITION_STYLES: Record<string, React.CSSProperties> = {
  "bottom-right": { bottom: 72, right: 16 },
  "bottom-left": { bottom: 72, left: 16 },
  "top-right": { top: 16, right: 16 },
  "top-left": { top: 16, left: 16 },
};

/**
 * Pre-built floating reaction bubble component.
 *
 * Renders a small circular button that expands to show emoji reaction
 * buttons with live counts. Connects to the reactions WebSocket server
 * automatically.
 *
 * @example
 * ```tsx
 * <ReactionBubble
 *   serverUrl="wss://my-worker.workers.dev"
 *   slideId={currentSlideId}
 * />
 * ```
 */
export function ReactionBubble({
  serverUrl,
  slideId,
  emojis = DEFAULT_EMOJIS,
  position = "bottom-right",
  sound = true,
  className,
  style,
}: ReactionBubbleProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [animatingEmoji, setAnimatingEmoji] = useState<string | null>(null);
  const [bumpingEmoji, setBumpingEmoji] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const { counts, react, isConnected } = useReactions({
    serverUrl,
    slideId,
    emojis,
  });

  useEffect(() => {
    injectStyles();
  }, []);

  // Close on outside click
  useEffect(() => {
    if (!isExpanded) return;
    const handleClick = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsExpanded(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsExpanded(false);
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [isExpanded]);

  const handleReact = useCallback(
    (emoji: string) => {
      react(emoji);
      if (sound) playClickSound();
      setAnimatingEmoji(emoji);
      setBumpingEmoji(emoji);
      setTimeout(() => setAnimatingEmoji(null), 300);
      setTimeout(() => setBumpingEmoji(null), 300);
    },
    [react, sound],
  );

  const positionStyle =
    POSITION_STYLES[position] ?? POSITION_STYLES["bottom-right"];

  const containerStyle: React.CSSProperties = {
    position: "fixed",
    zIndex: 9999,
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    ...positionStyle,
    ...style,
  };

  const toggleStyle: React.CSSProperties = {
    width: 48,
    height: 48,
    borderRadius: "50%",
    border: "2px solid rgba(0,0,0,0.1)",
    background: "white",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 22,
    boxShadow: "0 2px 12px rgba(0,0,0,0.12)",
    transition: "transform 0.2s, box-shadow 0.2s",
    position: "relative" as const,
  };

  const panelStyle: React.CSSProperties = {
    position: "absolute",
    bottom: position.startsWith("bottom") ? 56 : undefined,
    top: position.startsWith("top") ? 56 : undefined,
    right: position.endsWith("right") ? 0 : undefined,
    left: position.endsWith("left") ? 0 : undefined,
    background: "white",
    borderRadius: 16,
    padding: "12px 16px",
    boxShadow: "0 4px 24px rgba(0,0,0,0.14)",
    border: "1px solid rgba(0,0,0,0.08)",
    display: "flex",
    gap: 8,
    animation: "sr-fade-in 0.2s ease-out",
  };

  const emojiButtonStyle: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 4,
    background: "transparent",
    border: "2px solid transparent",
    borderRadius: 12,
    padding: "8px 12px",
    cursor: "pointer",
    transition: "background 0.15s, border-color 0.15s",
    fontSize: 28,
    lineHeight: 1,
    minWidth: 56,
  };

  const countStyle: React.CSSProperties = {
    fontSize: 12,
    fontWeight: 600,
    color: "#666",
    lineHeight: 1,
  };

  const dotStyle: React.CSSProperties = {
    position: "absolute",
    top: 2,
    right: 2,
    width: 8,
    height: 8,
    borderRadius: "50%",
    background: isConnected ? "#22c55e" : "#ef4444",
    border: "2px solid white",
  };

  return (
    <div ref={containerRef} style={containerStyle} className={className}>
      {isExpanded && (
        <div style={panelStyle}>
          {emojis.map((emoji) => (
            <button
              key={emoji}
              onClick={() => handleReact(emoji)}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLButtonElement).style.background =
                  "rgba(0,0,0,0.05)";
                (e.currentTarget as HTMLButtonElement).style.borderColor =
                  "rgba(0,0,0,0.12)";
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLButtonElement).style.background =
                  "transparent";
                (e.currentTarget as HTMLButtonElement).style.borderColor =
                  "transparent";
              }}
              style={{
                ...emojiButtonStyle,
                animation:
                  animatingEmoji === emoji ? "sr-pop 0.3s ease-out" : undefined,
              }}
              title={`React with ${emoji}`}
              type="button"
            >
              <span>{emoji}</span>
              <span
                style={{
                  ...countStyle,
                  animation:
                    bumpingEmoji === emoji
                      ? "sr-count-bump 0.3s ease-out"
                      : undefined,
                }}
              >
                {counts[emoji] ?? 0}
              </span>
            </button>
          ))}
        </div>
      )}

      <button
        onClick={() => setIsExpanded((prev) => !prev)}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLButtonElement).style.transform =
            "scale(1.08)";
          (e.currentTarget as HTMLButtonElement).style.boxShadow =
            "0 4px 16px rgba(0,0,0,0.18)";
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLButtonElement).style.transform = "scale(1)";
          (e.currentTarget as HTMLButtonElement).style.boxShadow =
            "0 2px 12px rgba(0,0,0,0.12)";
        }}
        style={toggleStyle}
        title={isExpanded ? "Close reactions" : "React to this slide"}
        type="button"
      >
        <span style={dotStyle} />
        {isExpanded ? "✕" : "🎉"}
      </button>
    </div>
  );
}

import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/**
 * Scrolls to `#section` links (e.g. the header's "How it works" → /#how-it-works).
 * React Router doesn't do this itself, and the target may render only after the page's
 * data loads, so it retries briefly until the element exists.
 */
export function ScrollToHash() {
  const { hash, key } = useLocation();

  useEffect(() => {
    if (!hash) return;
    const id = decodeURIComponent(hash.slice(1));
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let tries = 0;
    let frame = 0;
    const attempt = () => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
        return;
      }
      if (++tries < 120) frame = requestAnimationFrame(attempt); // ~2 seconds
    };
    attempt();
    return () => cancelAnimationFrame(frame);
    // `key` changes on every navigation, so clicking the same #link again scrolls again.
  }, [hash, key]);

  return null;
}

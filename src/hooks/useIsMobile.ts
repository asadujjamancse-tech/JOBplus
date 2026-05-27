/**
 * useIsMobile — detects mobile viewport.
 * Subscribes to window resize with cleanup.
 * Threshold: 768px (md breakpoint).
 *
 * Returns true when the viewport width is strictly below 768px.
 * Safe to call during SSR — returns false until the client hydrates.
 */

import { useEffect, useState } from "react";

/** Viewport breakpoint in pixels below which the layout is considered mobile. */
const MOBILE_BREAKPOINT = 768;

/**
 * Hook that returns whether the current viewport is "mobile" width.
 *
 * @example
 * const isMobile = useIsMobile();
 * return isMobile ? <MobileNav /> : <DesktopNav />;
 */
export function useIsMobile(): boolean {
  // Default to false to avoid hydration mismatch on SSR.
  const [isMobile, setIsMobile] = useState<boolean>(false);

  useEffect(() => {
    /** Syncs state with the current window width. */
    function checkMobile() {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    }

    // Set immediately after mount so the first paint is correct.
    checkMobile();

    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  return isMobile;
}

export default useIsMobile;

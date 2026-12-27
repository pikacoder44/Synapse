import { useEffect, useState } from "react";
import { useReducedMotion } from "@/motion/reducedMotion";

function supported() {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData || (nav.deviceMemory ?? 8) < 4) return false;
  const canvas = document.createElement("canvas");
  return !!(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
}

/** True once the page is idle on a device that can take the 3D scene. */
export function useCanRender3D() {
  const reduced = useReducedMotion();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (reduced || !supported()) return;
    const idle = window.requestIdleCallback ?? ((fn: () => void) => window.setTimeout(fn, 300));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    const handle = idle(() => setReady(true), { timeout: 1500 });
    return () => cancel(handle);
  }, [reduced]);

  return ready && !reduced;
}

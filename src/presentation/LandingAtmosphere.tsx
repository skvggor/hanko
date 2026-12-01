import { useEffect, useRef } from "react";
import type { BambooCelebrationRunner } from "@presentation/bambooCelebration";
import { playLandingAtmosphere } from "@presentation/landingAtmosphere";

export interface LandingAtmosphereProps {
  /** Injected so tests can verify mount and teardown without a WebGL context. */
  play?: BambooCelebrationRunner;
}

/**
 * Subtle WebGL backdrop behind the home screen. Pointer events pass straight through
 * and reduced-motion preferences leave the canvas idle over the plain paper background.
 */
export function LandingAtmosphere({
  play = playLandingAtmosphere,
}: Readonly<LandingAtmosphereProps>) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    return play(canvas);
  }, [play]);

  return (
    <canvas
      className="landing-atmosphere"
      data-landing-atmosphere=""
      ref={canvasRef}
    />
  );
}

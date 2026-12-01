import { useEffect, useRef } from "react";
import type { Translator } from "@application/i18n";
import {
  playBambooCelebration,
  type BambooCelebrationRunner,
} from "@presentation/bambooCelebration";
import { CELEBRATION_DURATION_MS } from "@presentation/bambooGeometry";

export interface ConsensusCelebrationProps {
  value: string;
  translate: Translator;
  /** Injected so tests can verify lifecycle without a WebGL context. */
  play?: BambooCelebrationRunner;
  onDone?: () => void;
}

/**
 * Full-viewport bamboo celebration played once when every voter picks the same estimate.
 * Pointer events pass straight through so the reveal sheet underneath stays interactive,
 * and the light washi backdrop lifts the score and foliage without darkening the page.
 */
export function ConsensusCelebration({
  value,
  translate,
  play = playBambooCelebration,
  onDone,
}: Readonly<ConsensusCelebrationProps>) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stop = canvas === null ? undefined : play(canvas);
    const timer = globalThis.setTimeout(() => {
      onDone?.();
    }, CELEBRATION_DURATION_MS);

    return () => {
      globalThis.clearTimeout(timer);
      stop?.();
    };
  }, [onDone, play]);

  return (
    <div
      className="consensus-celebration"
      data-consensus-celebration={value}
    >
      <div aria-hidden="true" className="consensus-celebration__backdrop" />

      <canvas
        className="consensus-celebration__canvas"
        ref={canvasRef}
      />

      <div className="consensus-celebration__overlay">
        <output className="consensus-celebration__banner">
          <span className="text-[0.6875rem] font-bold tracking-[0.24em] text-accent-deep uppercase">
            {translate("consensus.celebrationEyebrow")}
          </span>

          <div
            aria-label={translate("consensus.celebrationScore", { value })}
            className="consensus-celebration__score"
          >
            <span className="font-display text-[clamp(2.75rem,7vw,3.6rem)] leading-none font-bold tracking-[-0.03em] text-primary">
              {value}
            </span>
          </div>

          <strong className="font-display text-[clamp(1.2rem,2.8vw,1.65rem)] leading-tight tracking-[-0.02em] text-ink">
            {translate("consensus.celebrationHeadline")}
          </strong>

          <span aria-hidden="true" className="consensus-celebration__rule" />

          <span className="text-[0.8125rem] font-medium text-ink-dim">
            {translate("consensus.celebrationDetail")}
          </span>
        </output>
      </div>
    </div>
  );
}

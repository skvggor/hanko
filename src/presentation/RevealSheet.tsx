import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import type { RevealedVote } from "@domain/protocol";
import { readExtremes, tallyReveals, unanimousVote, type Consensus } from "@domain/tally";
import type { Translator } from "@application/i18n";
import { ConsensusCelebration } from "@presentation/ConsensusCelebration";
import { rollNumber, type NumberRoller } from "@presentation/sealMotion";

const STAGGER_MS = 90;

const CONSENSUS_TONE: Record<Consensus, { bar: string; text: string; wash: string }> = {
  aligned: { bar: "bg-secondary", text: "text-secondary", wash: "bg-secondary/12" },
  close: { bar: "bg-accent", text: "text-ink", wash: "bg-accent/40" },
  split: { bar: "bg-primary", text: "text-primary", wash: "bg-primary/12" },
};

export interface RevealSheetProps {
  entries: RevealedVote[];
  scale: readonly string[];
  translate: Translator;
  roll?: NumberRoller;
}

function voteLabel(value: string, translate: Translator): string {
  return value === "coffee" ? translate("vote.coffee") : value;
}

export function tiltFor(index: number, total: number): number {
  if (total <= 1) return -2;

  const step = 6 / (total - 1);
  return -3 + step * index;
}

function revealStyle(tiltDegrees: number): CSSProperties {
  return { "--reveal-tilt": `${tiltDegrees}deg` } as CSSProperties;
}

/**
 * The reveal reads top down as an argument: the verdict first, then the shape of the
 * answers, then who said what. The average leads because it is the number the room
 * argued towards; the range sits under it as context, not as a competing headline.
 */
export function RevealSheet({
  entries,
  scale,
  translate,
  roll = rollNumber,
}: Readonly<RevealSheetProps>) {
  const [revealedCount, setRevealedCount] = useState(0);
  const [celebrationDone, setCelebrationDone] = useState(false);
  const averageRef = useRef<HTMLSpanElement | null>(null);

  const finishCelebration = useCallback(() => setCelebrationDone(true), []);

  useEffect(() => {
    if (entries.length === 0) return;

    const timeouts = entries.map((_, index) =>
      setTimeout(() => setRevealedCount(index + 1), index * STAGGER_MS),
    );

    return () => {
      for (const timeout of timeouts) clearTimeout(timeout);
    };
  }, [entries]);

  const tally = tallyReveals(entries, scale);
  const agreedValue = unanimousVote(entries);
  const isComplete = revealedCount >= entries.length && entries.length > 0;
  const extremes = isComplete ? readExtremes(tally) : null;
  const showCelebration = isComplete && agreedValue !== null && !celebrationDone;
  const tone = CONSENSUS_TONE[tally.consensus];
  const headroom = Math.max(1, tally.counted);

  useEffect(() => {
    if (!isComplete || tally.average === null || averageRef.current === null) return;
    return roll({ element: averageRef.current, target: tally.average });
  }, [isComplete, roll, tally.average]);

  return (
    <div className="flex flex-col gap-stack" data-complete={isComplete}>
      {showCelebration && (
        <ConsensusCelebration
          onDone={finishCelebration}
          translate={translate}
          value={voteLabel(agreedValue, translate)}
        />
      )}
      {isComplete && (
        <div className="rise-in flex flex-wrap items-end justify-between gap-x-stack gap-y-tight">
          <div className="flex items-end gap-snug">
            <span
              className="font-display text-[3.25rem] leading-[0.85] font-bold text-primary"
              ref={averageRef}
            >
              {tally.average ?? "–"}
            </span>
            <span className="pb-1 text-[0.6875rem] font-semibold tracking-[0.16em] text-ink-dim uppercase">
              {translate("result.average")}
            </span>
          </div>

          <div className="flex flex-col items-end gap-1">
            {tally.min !== null && tally.max !== null && (
              <span className="font-mono text-[0.75rem] text-ink-dim">
                {translate("result.range", {
                  min: tally.min,
                  max: tally.max,
                })}
              </span>
            )}
            <span
              className={`rounded-chip px-snug py-1 text-[0.6875rem] font-bold tracking-[0.06em] uppercase ${tone.wash} ${tone.text}`}
              data-consensus={tally.consensus}
            >
              {translate(`consensus.${tally.consensus}`)}
            </span>
          </div>
        </div>
      )}

      {tally.distribution.length > 0 && isComplete && (
        <div className="flex flex-col gap-1.5">
          <div
            aria-label={translate("a11y.distribution")}
            className="flex h-9 w-full gap-1 overflow-hidden rounded-2xl"
            role="img"
          >
            {tally.distribution.map((row) => (
              <div
                className={`flex min-w-6 items-center justify-center text-[0.75rem] font-bold ${tone.bar} text-paper-raised`}
                key={row.value}
                style={{ flexGrow: row.count, flexBasis: 0 }}
              >
                {voteLabel(row.value, translate)}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-x-snug gap-y-1 text-[0.6875rem] text-ink-dim">
            {tally.needsDiscussion > 0 && (
              <span>
                {translate("result.needsDiscussion", { count: tally.needsDiscussion })}
              </span>
            )}
            {tally.coffee > 0 && (
              <span>{translate("result.coffee", { count: tally.coffee })}</span>
            )}
            {tally.counted > 0 && (
              <span className="ml-auto font-mono">
                {translate("result.ofVotes", {
                  counted: tally.counted,
                  total: headroom,
                })}
              </span>
            )}
          </div>
        </div>
      )}

      <ol
        aria-label={translate("a11y.revealList")}
        className="m-0 flex list-none flex-wrap gap-tight p-0"
      >
        {entries.slice(0, revealedCount).map((entry, index) => {
          const isCoffee = entry.vote === "coffee";
          // A size has no points either, so "no vote" can only mean the absence of
          // one: judging by points turned every T-shirt card into a dash.
          const isIdle = entry.vote === null;
          const extreme = extremes?.get(entry.participantId);

          return (
            <li
              className={`seal-in flex min-w-16 flex-1 basis-16 flex-col items-center gap-0.5 rounded-2xl border bg-paper-raised px-1.5 py-tight ${
                extreme === undefined
                  ? "border-line"
                  : "seal-extreme border-primary"
              }`}
              data-extreme={extreme}
              key={entry.participantId}
              style={revealStyle(tiltFor(index, entries.length))}
            >
              <span className="max-w-full overflow-hidden text-[0.625rem] font-semibold tracking-[0.03em] text-ink-dim uppercase [text-overflow:ellipsis] whitespace-nowrap">
                {entry.name}
              </span>
              <span
                className={`font-display text-[1.5rem] leading-none font-bold ${
                  isIdle ? "text-ink-faint" : "text-ink"
                }`}
              >
                {isIdle ? "–" : voteLabel(entry.vote ?? "", translate)}
              </span>
              {extreme !== undefined && (
                <span className="text-[0.5625rem] font-bold tracking-[0.08em] text-primary uppercase">
                  {translate(extreme === "low" ? "result.lowest" : "result.highest")}
                </span>
              )}
              {isCoffee && (
                <span className="text-[0.5625rem] font-semibold tracking-[0.08em] text-ink-faint uppercase">
                  {translate("vote.coffee")}
                </span>
              )}
              {entry.role === "spectator" && (
                <span className="text-[0.5625rem] font-semibold tracking-[0.08em] text-ink-faint uppercase">
                  {translate("room.spectatorBadge")}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function revealDuration(entryCount: number): number {
  if (entryCount === 0) return 0;
  return (entryCount - 1) * STAGGER_MS + 480;
}
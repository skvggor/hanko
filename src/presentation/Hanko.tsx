import { useState } from "react";
import type { PublicRoomState } from "@domain/protocol";
import { getDeck } from "@domain/deck";
import type { Translator } from "@application/i18n";
import { HankoStamp } from "@presentation/InkStamp";
import { RevealSheet } from "@presentation/RevealSheet";
import { Label, Panel } from "@presentation/ui";

export interface HankoProps {
  state: PublicRoomState;
  /** The room's answer, or this side's guess until it lands. */
  myVote: string | null;
  myParticipantId: string | null;
  translate: Translator;
  onVote: (value: string) => void;
}

function voteLabel(value: string, translate: Translator): string {
  return value === "coffee" ? translate("vote.coffee") : value;
}

/**
 * Every other value on the scale is one or two characters, and a word does not fit a
 * card sized for them. Setting the word smaller keeps the grid uniform: all the cards
 * stay the same shape and the eye reads one row rather than a squashed last entry.
 */
const WORD_FONT_SIZE = "text-[0.8125rem]";
const NUMBER_FONT_SIZE = "text-[clamp(0.9375rem,4.2vw,1.375rem)]";

export function Hanko({ state, myVote, myParticipantId, translate, onVote }: Readonly<HankoProps>) {
  const me = state.participants.find((entry) => entry.id === myParticipantId);
  const isSpectator = me?.role === "spectator";
  const values = getDeck(state.deckId);
  const [pressId, setPressId] = useState(0);
  const [seenRound, setSeenRound] = useState(state.round);
  const [seenRevealed, setSeenRevealed] = useState(state.isRevealed);
  const [sheetTurn, setSheetTurn] = useState(0);

  if (state.round !== seenRound || state.isRevealed !== seenRevealed) {
    const enteredFreshSheet =
      !state.isRevealed && (state.round !== seenRound || seenRevealed);
    setSeenRound(state.round);
    setSeenRevealed(state.isRevealed);
    if (enteredFreshSheet) setSheetTurn((turn) => turn + 1);
  }

  return (
    <Panel className="mt-snug mb-room flex flex-col gap-snug p-room">
      <Label>{translate("vote.prompt")}</Label>

      {state.isRevealed ? (
        <RevealSheet
          entries={state.reveals ?? []}
          key={state.round}
          scale={values}
          translate={translate}
        />
      ) : (
        <div
          className={`flex flex-col gap-snug ${sheetTurn > 0 ? "fresh-sheet" : ""}`}
          data-fresh-sheet={sheetTurn > 0 ? "true" : undefined}
          key={sheetTurn}
        >
          {!isSpectator && (
            <HankoStamp myVote={myVote} pressId={pressId} translate={translate} />
          )}

          <div className="grid grid-cols-[repeat(auto-fit,minmax(3.5rem,1fr))] gap-tight">
            {values.map((value) => {
              const isMine = myVote === value;
              const label = voteLabel(value, translate);
              const isWord = label.length > 3;

              return (
                <button
                  aria-label={
                    isMine
                      ? translate("a11y.selectedVote", { value: label })
                      : translate("a11y.voteButton", { value: label })
                  }
                  aria-pressed={isMine}
                  className={`aspect-square min-h-11 cursor-pointer rounded-2xl border border-ink/20 bg-paper-raised px-1 font-display ${
                    isWord ? WORD_FONT_SIZE : NUMBER_FONT_SIZE
                  } font-bold text-ink transition-all duration-100 hover:-translate-y-0.5 hover:border-ink hover:shadow-[0_4px_0_0_var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-40 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary`}
                  disabled={isSpectator}
                  key={value}
                  type="button"
                  onClick={() => {
                    setPressId((current) => current + 1);
                    onVote(value);
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">
            {isSpectator
              ? translate("room.waitingForVote")
              : translate("vote.hint")}
          </p>
        </div>
      )}
    </Panel>
  );
}
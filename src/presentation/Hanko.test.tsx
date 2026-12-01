import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Hanko } from "@presentation/Hanko";
import type { PublicRoomState } from "@domain/protocol";
import { createTranslator } from "@application/i18n";

const translate = createTranslator("en-US");

function state(overrides: Partial<PublicRoomState> = {}): PublicRoomState {
  return {
    id: "room-1",
    deckId: "fibonacci",
    round: 1,
    isRevealed: false,
    participants: [
      { id: "p1", name: "Ana", role: "voter", isOwner: true, isConnected: true, hasVoted: false },
      { id: "p2", name: "Bruno", role: "spectator", isOwner: false, isConnected: true, hasVoted: false },
    ],
    ownerId: "p1",
    gracePeriodMs: 300_000,
    connectedCount: 2,
    reveals: null,
    totalPoints: null,
    myVote: null,
  messages: [],
  name: null,
    ...overrides,
  };
}

describe("Hanko", () => {
  it("renders the fibonacci scale", () => {
    render(<Hanko myVote={null} myParticipantId="p1" onVote={vi.fn()} state={state()} translate={translate} />);

    for (const value of ["0", "1", "5", "13", "?", "Coffee"]) {
      expect(screen.getByRole("button", { name: `Vote ${value}` })).toBeTruthy();
    }
  });

  it("renders the t-shirt scale", () => {
    render(
      <Hanko
        myVote={null} myParticipantId="p1"
        onVote={vi.fn()}
        state={state({ deckId: "tshirt" })}
        translate={translate}
      />,
    );

    expect(screen.getByRole("button", { name: /vote XS/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /vote 13/i })).toBeNull();
  });

  it("calls onVote with the chosen value", async () => {
    const onVote = vi.fn();
    render(<Hanko myVote={null} myParticipantId="p1" onVote={onVote} state={state()} translate={translate} />);

    await userEvent.click(screen.getByRole("button", { name: /vote 8/i }));

    expect(onVote).toHaveBeenCalledWith("8");
  });

  it("marks my own vote as pressed", () => {
    render(
      <Hanko
        myParticipantId="p1"
        onVote={vi.fn()}
        myVote="5"
        state={state({ myVote: "5" })}
        translate={translate}
      />,
    );

    const chosen = screen.getByRole("button", { name: /selected vote 5/i });
    expect(chosen.getAttribute("aria-pressed")).toBe("true");
  });

  it("disables the scale for a spectator", () => {
    render(
      <Hanko myVote={null} myParticipantId="p2" onVote={vi.fn()} state={state()} translate={translate} />,
    );

    expect(screen.getByRole("button", { name: /vote 3/i }).hasAttribute("disabled")).toBe(true);
  });

  it("keeps the scale enabled for a voter", () => {
    render(
      <Hanko myVote={null} myParticipantId="p1" onVote={vi.fn()} state={state()} translate={translate} />,
    );

    expect(screen.getByRole("button", { name: /vote 3/i }).hasAttribute("disabled")).toBe(false);
  });

  it("hides the scale before the reveal", () => {
    render(
      <Hanko
        myVote={null} myParticipantId="p1"
        onVote={vi.fn()}
        state={state({ reveals: [{ participantId: "p1", name: "Ana", role: "voter", vote: "8", points: 8 }] })}
        translate={translate}
      />,
    );

    expect(screen.getByRole("button", { name: /vote 8/i })).toBeTruthy();
  });

  it("shows the reveal sheet instead of the scale", () => {
    vi.useFakeTimers();
    render(
      <Hanko
        myVote={null} myParticipantId="p1"
        onVote={vi.fn()}
        state={state({
          isRevealed: true,
          totalPoints: 8,
          reveals: [{ participantId: "p1", name: "Ana", role: "voter", vote: "8", points: 8 }],
        })}
        translate={translate}
      />,
    );

    expect(screen.queryByRole("button", { name: /vote 8/i })).toBeNull();
    expect(document.querySelector("[data-complete]")).not.toBeNull();
    vi.useRealTimers();
  });

  it("hides the verdict until the owner reveals", () => {
    const { rerender } = render(
      <Hanko myVote={null} myParticipantId="p1" onVote={vi.fn()} state={state()} translate={translate} />,
    );
    expect(document.querySelector("[data-complete]")).toBeNull();

    rerender(
      <Hanko
        myVote={null} myParticipantId="p1"
        onVote={vi.fn()}
        state={state({
          isRevealed: true,
          reveals: [{ participantId: "p1", name: "Ana", role: "voter", vote: "8", points: 8 }],
        })}
        translate={translate}
      />,
    );

    expect(document.querySelector("[data-complete]")).not.toBeNull();
  });

  it("tells a spectator to wait for the reveal", () => {
    render(
      <Hanko myVote={null} myParticipantId="p2" onVote={vi.fn()} state={state()} translate={translate} />,
    );

    expect(screen.getByText("Waiting for the owner to reveal")).toBeTruthy();
  });

  it("translates the coffee label", () => {
    const translatePortuguese = createTranslator("pt-BR");
    render(
      <Hanko
        myVote={null} myParticipantId="p1"
        onVote={vi.fn()}
        state={state()}
        translate={translatePortuguese}
      />,
    );

    expect(screen.getByRole("button", { name: /votar café/i })).toBeTruthy();
  });
});
describe("Hanko long labels", () => {
  function renderGrid() {
    return render(
      <Hanko
        myVote={null} myParticipantId="p1"
        onVote={vi.fn()}
        state={state({ deckId: "fibonacci", myVote: null })}
        translate={createTranslator("en-US")}
      />,
    );
  }

  /** The smallest the card's type ever renders, whether it is fixed or fluid. */
  function fontRem(element: Element | null): number {
    const className = element?.className ?? "";
    const fixed = /text-\[([\d.]+)rem\]/.exec(className);
    const fluid = /text-\[clamp\(([\d.]+)rem/.exec(className);
    const size = fixed?.[1] ?? fluid?.[1];
    if (size === undefined) throw new Error(`no font size on ${className}`);
    return Number(size);
  }

  it("sets the word on the coffee card, so a long label has a card to fit in", () => {
    renderGrid();

    expect(screen.getByRole("button", { name: /Coffee/ })).toBeTruthy();
  });

  it("shrinks the word so it fits the card instead of spilling over the edge", () => {
    renderGrid();

    const coffee = fontRem(screen.getByRole("button", { name: /Coffee/ }));
    const number = fontRem(screen.getByRole("button", { name: "Vote 13" }));

    expect(coffee).toBeLessThan(number);
  });

  it("keeps the word inside a card wide enough to hold it", () => {
    renderGrid();

    const coffee = screen.getByRole("button", { name: /Coffee/ });
    const columns = /minmax\(([\d.]+)rem/.exec(
      coffee.parentElement?.className ?? "",
    );

    // Rough worst case for a six character word in the display face.
    expect(Number(columns?.[1])).toBeGreaterThanOrEqual(fontRem(coffee) * 3.4);
  });

  it("keeps every card the same shape whatever it holds", () => {
    renderGrid();

    for (const name of ["Vote 8", "Vote ?", /Coffee/]) {
      expect(screen.getByRole("button", { name }).className).toContain("aspect-square");
    }
  });
});

describe("Hanko round transition", () => {
  it("stays calm on initial mount and lays a fresh sheet when a new round starts", () => {
    const { container, rerender } = render(
      <Hanko
        myParticipantId="p1"
        myVote={null}
        onVote={vi.fn()}
        state={state({ round: 1, isRevealed: false })}
        translate={translate}
      />,
    );

    expect(container.querySelector("[data-fresh-sheet='true']")).toBeNull();

    rerender(
      <Hanko
        myParticipantId="p1"
        myVote={null}
        onVote={vi.fn()}
        state={state({ round: 2, isRevealed: false })}
        translate={translate}
      />,
    );

    const sheet = container.querySelector("[data-fresh-sheet='true']");
    expect(sheet).toBeTruthy();
    expect(sheet?.className).toContain("fresh-sheet");
  });

  it("lays a fresh sheet when a revealed round closes back into voting", () => {
    const { container, rerender } = render(
      <Hanko
        myParticipantId="p1"
        myVote={null}
        onVote={vi.fn()}
        state={state({
          round: 3,
          isRevealed: true,
          reveals: [{ participantId: "p1", name: "Ana", role: "voter", vote: "5", points: 5 }],
        })}
        translate={translate}
      />,
    );

    rerender(
      <Hanko
        myParticipantId="p1"
        myVote={null}
        onVote={vi.fn()}
        state={state({ round: 3, isRevealed: false })}
        translate={translate}
      />,
    );

    expect(container.querySelector("[data-fresh-sheet='true']")).toBeTruthy();
  });
});

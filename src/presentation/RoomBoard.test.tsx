import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomBoard, type RoomBoardProps } from "@presentation/RoomBoard";
import type { PublicRoomState } from "@domain/protocol";
import { createTranslator } from "@application/i18n";
import { SESSION_NAME_MAX_LENGTH } from "@domain/sessionName";

const translate = createTranslator("en-US");

function state(overrides: Partial<PublicRoomState> = {}): PublicRoomState {
  return {
    id: "room-1",
    deckId: "fibonacci",
    round: 2,
    isRevealed: false,
    participants: [
      { id: "p1", name: "Ana", role: "voter", isOwner: true, isConnected: true, hasVoted: false },
      { id: "p2", name: "Bruno", role: "voter", isOwner: false, isConnected: true, hasVoted: true },
      { id: "p3", name: "Carla", role: "spectator", isOwner: false, isConnected: false, hasVoted: false },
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

function renderWithContainer(
  overrides: Partial<PublicRoomState> = {},
  props: Partial<RoomBoardProps> = {},
) {
  const handlers = {
    onCopyLink: vi.fn(),
    onReveal: vi.fn(),
    onNextRound: vi.fn(),
    onResetRound: vi.fn(),
    onSetDeck: vi.fn(),
    onDeleteRoom: vi.fn(),
    onTransferOwnership: vi.fn(),
    onRemoveParticipant: vi.fn(),
    onSetRole: vi.fn(),
    onSetRoomName: vi.fn(),
    onRename: vi.fn(),
    ...props,
  };

  const view = render(
    <RoomBoard
      copied={false}
      myParticipantId="p1"
      roomId="room-1"
      state={state(overrides)}
      translate={translate}
      {...handlers}
    />,
  );

  return { ...view, handlers };
}

function renderBoard(overrides: Partial<PublicRoomState> = {}, props: Partial<RoomBoardProps> = {}) {
  const handlers = {
    onCopyLink: vi.fn(),
    onReveal: vi.fn(),
    onNextRound: vi.fn(),
    onResetRound: vi.fn(),
    onSetDeck: vi.fn(),
    onDeleteRoom: vi.fn(),
    onTransferOwnership: vi.fn(),
    onRemoveParticipant: vi.fn(),
    onSetRole: vi.fn(),
    onSetRoomName: vi.fn(),
    onRename: vi.fn(),
    ...props,
  };

  render(
    <RoomBoard
      copied={false}
      myParticipantId="p1"
      roomId="room-1"
      state={state(overrides)}
      translate={translate}
      {...handlers}
    />,
  );

  return handlers;
}

describe("RoomBoard", () => {
  beforeEach(() => {
    vi.stubGlobal("prompt", vi.fn(() => "Ana Maria"));
    vi.stubGlobal("navigator", { ...globalThis.navigator, clipboard: { writeText: vi.fn() } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the round spelled out in a chip", () => {
    renderBoard();
    expect(screen.getByText("Round 2")).toBeTruthy();
  });

  it("keeps the round quieter than the room", () => {
    const { container } = renderWithContainer();
    const round = screen.getByText("Round 2");

    expect(round.className).toContain("bg-ink/8");
    expect(round.className).toContain("text-ink-dim");
    expect(container.querySelector('[class*="text-[22px]"]')).toBeNull();
  });

  it("shows how many people are connected, without shouting", () => {
    const { container } = renderWithContainer();
    const count = screen.getByText("2 here");

    expect(container.querySelector("p")?.className).not.toContain("text-[22px]");
    expect(count.className).toContain("text-ink-dim");
  });

  it("lists every participant", () => {
    renderBoard();
    expect(screen.getByText("Ana")).toBeTruthy();
    expect(screen.getByText("Bruno")).toBeTruthy();
    expect(screen.getByText("Carla")).toBeTruthy();
  });

  it("marks the owner", () => {
    const { container } = renderWithContainer();
    expect(container.querySelectorAll('[data-role="owner"]')).toHaveLength(1);
  });

  it("marks spectators", () => {
    renderBoard();
    expect(screen.getByText("Watching")).toBeTruthy();
  });

  it("tells the room who still owes a vote", () => {
    renderBoard();
    expect(screen.getByText("Waiting for 1")).toBeTruthy();
  });

  it("marks the person who voted and the one who did not", () => {
    renderBoard();
    expect(screen.getByText("Ana has not voted yet")).toBeTruthy();
    expect(screen.getByText("Bruno has voted")).toBeTruthy();
  });

  it("never shows the value of a hidden vote", () => {
    const { container } = renderWithContainer();
    expect(container.textContent).not.toContain("13");
  });

  it("hides owner controls from non owners", () => {
    renderBoard({}, { myParticipantId: "p2" });
    expect(screen.queryByRole("button", { name: "Reveal" })).toBeNull();
  });

  it("shows reveal to the owner", () => {
    renderBoard();
    expect(screen.getByRole("button", { name: "Reveal" })).toBeTruthy();
  });

  it("swaps reveal for next round once revealed", () => {
    renderBoard({ isRevealed: true });
    expect(screen.getByRole("button", { name: "Next round" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reveal" })).toBeNull();
  });

  it("calls onReveal", async () => {
    const handlers = renderBoard();
    await userEvent.click(screen.getByRole("button", { name: "Reveal" }));
    expect(handlers.onReveal).toHaveBeenCalled();
  });

  it("calls onNextRound", async () => {
    const handlers = renderBoard({ isRevealed: true });
    await userEvent.click(screen.getByRole("button", { name: "Next round" }));
    expect(handlers.onNextRound).toHaveBeenCalled();
  });

  it("calls onResetRound", async () => {
    const handlers = renderBoard();
    await userEvent.click(screen.getByRole("button", { name: "Reset votes" }));
    expect(handlers.onResetRound).toHaveBeenCalled();
  });

  it("calls onDeleteRoom", async () => {
    const handlers = renderBoard();
    await userEvent.click(screen.getByRole("button", { name: "Delete room" }));
    expect(handlers.onDeleteRoom).toHaveBeenCalled();
  });

  it("offers every deck", () => {
    renderBoard();
    expect(screen.getByRole("button", { name: "Fibonacci" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "T-shirt sizes" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Linear 1-10" })).toBeTruthy();
  });

  it("marks the active deck as pressed", () => {
    renderBoard();
    expect(
      screen.getByRole("button", { name: "Fibonacci" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("calls onSetDeck with the chosen deck", async () => {
    const handlers = renderBoard();
    await userEvent.click(screen.getByRole("button", { name: "Linear 1-10" }));
    expect(handlers.onSetDeck).toHaveBeenCalledWith("linear");
  });

  it("calls onTransferOwnership", async () => {
    const handlers = renderBoard();
    await userEvent.click(screen.getAllByRole("button", { name: "Make owner" })[0]!);
    expect(handlers.onTransferOwnership).toHaveBeenCalledWith("p2");
  });

  it("calls onRemoveParticipant", async () => {
    const handlers = renderBoard();
    await userEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]!);
    expect(handlers.onRemoveParticipant).toHaveBeenCalled();
  });

  it("calls onSetRole to make somebody watch", async () => {
    const handlers = renderBoard();
    const row = screen
      .getByText("Bruno", { exact: true })
      .closest<HTMLElement>("[data-participant-row]");

    await userEvent.click(within(row!).getByRole("button", { name: "Make watcher" }));

    expect(handlers.onSetRole).toHaveBeenCalledWith("p2", "spectator");
  });

  it("calls onSetRole to restore a spectator as voter", async () => {
    const handlers = renderBoard();
    await userEvent.click(screen.getByRole("button", { name: "Make voter" }));
    expect(handlers.onSetRole).toHaveBeenCalledWith("p3", "voter");
  });

  it("offers rename only to myself", () => {
    renderBoard();
    expect(screen.getAllByRole("button", { name: "Change name" })).toHaveLength(1);
  });

  it("refuses a name the validator rejects, without closing the modal", async () => {
    const handlers = renderBoard();

    await userEvent.click(screen.getByRole("button", { name: "Change name" }));
    await userEvent.clear(screen.getByLabelText("Your name"));
    await userEvent.type(screen.getByLabelText("Your name"), "1234");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));

    expect(handlers.onRename).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("explains why the name was refused", async () => {
    renderBoard();

    await userEvent.click(screen.getByRole("button", { name: "Change name" }));
    await userEvent.clear(screen.getByLabelText("Your name"));
    await userEvent.type(screen.getByLabelText("Your name"), "1234");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));

    expect(within(screen.getByRole("dialog")).getByRole("alert").textContent).toBe(
      "That name has characters we cannot show",
    );
  });

  it("shows the room id in the chip", () => {
    renderWithContainer();
    const chip = screen.getByRole("button", { name: "Copy link" });

    expect(chip.textContent).toContain("room-1");
    expect(chip.textContent).not.toContain("hanko.skvggor.workers.dev");
  });

  it("confirms a copied link on the chip", () => {
    renderBoard({}, { copied: true });
    expect(screen.getAllByRole("button", { name: "Copied" })).toHaveLength(1);
  });

  it("presents the link as a labelled snippet", () => {
    renderBoard();
    expect(screen.getByText("share")).toBeTruthy();
  });

  it("asks the room to copy the link", async () => {
    const handlers = renderBoard();

    await userEvent.click(screen.getByRole("button", { name: "Copy link" }));

    expect(handlers.onCopyLink).toHaveBeenCalled();
  });

  /* The cap stretched the pill past its content; jsdom cannot see that, so read source. */
  it("does not widen the link chip past its own content", () => {
    const source = readFileSync(
      join(process.cwd(), "src/presentation/RoomBoard.tsx"),
      "utf8",
    );
    const wrapper = /<div className="([^"]+)">\s*<ShareSnippet/.exec(source);

    expect(wrapper?.[1]).not.toMatch(/max-w-|flex-1/);
  });

  it("keeps the remove action off my own row", () => {
    renderBoard();
    expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(2);
  });

  it("lets the owner watch instead of voting", () => {
    renderBoard({
      participants: [
        { id: "p1", name: "Ana", role: "voter", isOwner: true, isConnected: true, hasVoted: false },
      ],
    });

    expect(screen.getByRole("button", { name: "Make watcher" })).toBeTruthy();
  });

  it("keeps the controls after the name in the row", () => {
    renderBoard();
    const rename = screen.getByRole("button", { name: "Change name" });

    expect(
      rename.compareDocumentPosition(screen.getByText("Ana", { exact: true })),
    ).toBe(Node.DOCUMENT_POSITION_PRECEDING);
  });

  it("says which row is you", () => {
    renderBoard();
    expect(screen.getAllByText("You")).toHaveLength(1);
  });

  it("centres every box across the row", () => {
    renderBoard();
    const row = screen
      .getByText("Bruno", { exact: true })
      .closest<HTMLElement>("[data-participant-row]");

    expect(row?.className).toContain("items-center");
    expect(row?.className).not.toContain("items-baseline");
  });

  it("puts the owner at the top of the list", () => {
    renderBoard({
      participants: [
        { id: "p2", name: "Bruno", role: "voter", isOwner: false, isConnected: true, hasVoted: true },
        { id: "p1", name: "Ana", role: "voter", isOwner: true, isConnected: true, hasVoted: false },
      ],
    });
    const ana = screen.getByText("Ana", { exact: true });

    expect(
      ana.compareDocumentPosition(screen.getByText("Bruno", { exact: true })),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("puts you right below the owner", () => {
    renderBoard(
      {
        participants: [
          { id: "p2", name: "Bruno", role: "voter", isOwner: false, isConnected: true, hasVoted: true },
          { id: "p3", name: "Carla", role: "voter", isOwner: false, isConnected: true, hasVoted: false },
          { id: "p1", name: "Ana", role: "voter", isOwner: true, isConnected: true, hasVoted: false },
        ],
      },
      { myParticipantId: "p3" },
    );
    const carla = screen.getByText("Carla", { exact: true });

    expect(
      carla.compareDocumentPosition(screen.getByText("Bruno", { exact: true })),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("gilds the name of the owner", () => {
    renderBoard();
    const owner = document.querySelector('[data-role="owner"]');

    expect(owner?.className).toContain("accent-deep");
  });

  it("gives the crown that hands the room over the same gold", () => {
    renderBoard({
      participants: [
        { id: "p1", name: "Ana", role: "voter", isOwner: true, isConnected: true, hasVoted: false },
        { id: "p2", name: "Bruno", role: "voter", isOwner: false, isConnected: true, hasVoted: true },
      ],
    });
    const crown = screen.getByRole("button", { name: "Make owner" });
    const holder = crown.querySelector(".gold-glint")?.parentElement;

    expect(holder?.className).toContain("accent-deep");
    expect(holder?.className).toContain("overflow-hidden");
  });

  it("carries the action names on the buttons instead of inside them", () => {
    renderBoard();
    const rename = screen.getByRole("button", { name: "Change name" });

    expect(rename.textContent?.trim()).toBe("");
  });

  it("names what an icon does when the pointer rests on it", async () => {
    renderBoard();
    await userEvent.hover(screen.getByRole("button", { name: "Change name" }));

    expect(screen.getByRole("tooltip").textContent).toBe("Change name");
  });

  it("truncates a long name instead of shoving the controls off the row", () => {
    const longName = "Ana Maria de Oliveira e Silva dos Santos";
    renderBoard({
      participants: [
        {
          id: "p1",
          name: longName,
          role: "voter",
          isOwner: true,
          isConnected: true,
          hasVoted: false,
        },
      ],
    });

    expect(screen.getByText(longName, { exact: true }).className).toContain("truncate");
    expect(
      screen.getByRole("button", { name: "Change name" }).closest(".shrink-0"),
    ).toBeTruthy();
  });

  it("renders in portuguese", () => {
    render(
      <RoomBoard
        copied={false}
        myParticipantId="p1"
        onCopyLink={vi.fn()}
        onDeleteRoom={vi.fn()}
        onNextRound={vi.fn()}
        onRemoveParticipant={vi.fn()}
        onRename={vi.fn()}
        onResetRound={vi.fn()}
        onReveal={vi.fn()}
        onSetDeck={vi.fn()}
        onSetRole={vi.fn()}
        onSetRoomName={vi.fn()}
        onTransferOwnership={vi.fn()}
        roomId="room-1"
        state={state()}
        translate={createTranslator("pt-BR")}
      />,
    );

    expect(screen.getByText("Rodada 2")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Revelar" })).toBeTruthy();
    expect(screen.getByText("Aguardando", { exact: true })).toBeTruthy();
  });
});
describe("RoomBoard live voting meter", () => {
  it("pulses while someone still owes a vote", () => {
    const { container } = renderWithContainer();
    const meter = container.querySelector('[data-pending="true"]');

    expect(meter).toBeTruthy();
    expect(container.querySelector(".meter-sweep")).not.toBeNull();
  });

  it("goes quiet once everyone has voted", () => {
    const { container } = renderWithContainer({
      participants: [
        { id: "p1", name: "Ana", role: "voter", isOwner: true, isConnected: true, hasVoted: true },
        { id: "p2", name: "Bruno", role: "voter", isOwner: false, isConnected: true, hasVoted: true },
        { id: "p3", name: "Carla", role: "spectator", isOwner: false, isConnected: true, hasVoted: false },
      ],
    });
    const meter = container.querySelector('[data-pending="false"]');

    expect(meter).toBeTruthy();
    expect(container.querySelector(".meter-sweep")).toBeNull();
  });

  it("reports the share the room has answered", () => {
    const { container } = renderWithContainer({
      participants: [
        { id: "p1", name: "Ana", role: "voter", isOwner: true, isConnected: true, hasVoted: true },
        { id: "p2", name: "Bruno", role: "voter", isOwner: false, isConnected: true, hasVoted: true },
        { id: "p3", name: "Carla", role: "voter", isOwner: false, isConnected: true, hasVoted: false },
        { id: "p4", name: "Dan", role: "voter", isOwner: false, isConnected: true, hasVoted: false },
      ],
    });

    expect(container.querySelector("progress")?.getAttribute("value")).toBe("50");
  });

  it("never counts a watcher as someone still to vote", () => {
    const { container } = renderWithContainer({
      participants: [
        { id: "p1", name: "Ana", role: "voter", isOwner: true, isConnected: true, hasVoted: true },
        { id: "p2", name: "Bruno", role: "spectator", isOwner: false, isConnected: true, hasVoted: false },
      ],
    });

    expect(container.querySelector("progress")?.getAttribute("value")).toBe("100");
  });

  it("hides the meter once the votes are revealed", () => {
    const { container } = renderWithContainer({ isRevealed: true });
    expect(container.querySelector("progress")).toBeNull();
  });
});

describe("RoomBoard voted markers", () => {
  it("says who still owes a vote", () => {
    renderBoard();
    expect(screen.getByText("Waiting for 1")).toBeTruthy();
  });

  it("marks each voter in words, not dots", () => {
    renderBoard();
    expect(screen.getByText("Voted")).toBeTruthy();
  });

  it("says when the room is complete", () => {
    renderBoard({
      participants: [
        { id: "p1", name: "Ana", role: "voter", isOwner: true, isConnected: true, hasVoted: true },
        { id: "p2", name: "Bruno", role: "voter", isOwner: false, isConnected: true, hasVoted: true },
        { id: "p3", name: "Carla", role: "spectator", isOwner: false, isConnected: true, hasVoted: false },
      ],
    });

    expect(screen.getByText("Everyone has voted")).toBeTruthy();
  });
  describe("session name", () => {
    const asOwner = () => ({ ownerId: "p1" });

    it("hides the field from non owners", () => {
      renderBoard({ ownerId: "p2" });
      expect(screen.queryByLabelText("Session name")).toBeNull();
    });

    it("shows the field to the owner", () => {
      renderBoard(asOwner());
      expect(screen.getByLabelText("Session name")).toBeTruthy();
    });

    it("sends the typed name", async () => {
      const onSetRoomName = vi.fn();
      renderBoard(asOwner(), { onSetRoomName });

      await userEvent.type(screen.getByLabelText("Session name"), "Sprint 42");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(onSetRoomName).toHaveBeenCalledWith("Sprint 42");
    });

    it("starts from the name already on the room", () => {
      renderBoard({ ...asOwner(), name: "Planning" });
      expect(screen.getByLabelText<HTMLInputElement>("Session name").value).toBe("Planning");
    });

    it("clears the name when the field is emptied", async () => {
      const onSetRoomName = vi.fn();
      renderBoard({ ...asOwner(), name: "Planning" }, { onSetRoomName });

      await userEvent.clear(screen.getByLabelText("Session name"));
      await userEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(onSetRoomName).toHaveBeenCalledWith(null);
    });

    it("sends a plain name without complaining", async () => {
      const onSetRoomName = vi.fn();
      renderBoard(asOwner(), { onSetRoomName });

      await userEvent.type(screen.getByLabelText("Session name"), "Sprint");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(onSetRoomName).toHaveBeenCalledWith("Sprint");
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("refuses a zero width space and says why", async () => {
      const onSetRoomName = vi.fn();
      renderBoard(asOwner(), { onSetRoomName });

      fireEvent.change(screen.getByLabelText("Session name"), {
        target: { value: "Sprint\u200b42" },
      });
      await userEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(onSetRoomName).not.toHaveBeenCalled();
      expect(screen.getByRole("alert").textContent).toContain("characters we cannot show");
    });

    it("caps what can be typed at the domain limit", () => {
      renderBoard(asOwner());
      const input = screen.getByLabelText<HTMLInputElement>("Session name");
      expect(input.maxLength).toBe(SESSION_NAME_MAX_LENGTH);
    });
  });

});

describe("RoomBoard participant rows", () => {
  function renderBoard(
    participants: PublicRoomState["participants"],
    props: Partial<RoomBoardProps> = {},
  ) {
    return render(
      <RoomBoard
        copied={false}
        deleteButtonRef={undefined}
        myParticipantId="p1"
        onCopyLink={vi.fn()}
        onDeleteRoom={vi.fn()}
        onNextRound={vi.fn()}
        onRemoveParticipant={vi.fn()}
        onRename={vi.fn()}
        onResetRound={vi.fn()}
        onReveal={vi.fn()}
        onSetDeck={vi.fn()}
        onSetRole={vi.fn()}
        onSetRoomName={vi.fn()}
        onTransferOwnership={vi.fn()}
        roomId="abc12345"
        state={state({ participants })}
        translate={translate}
        {...props}
      />,
    );
  }

  function rowOf(container: Element, name: string): Element {
    const row = [...container.querySelectorAll("div")].find((element) =>
      element.className.includes("border-b border-line") &&
      element.textContent?.includes(name),
    );
    if (!row) throw new Error(`no row for ${name}`);
    return row;
  }

  const member = (id: string, name: string) => ({
    id,
    name,
    role: "voter" as const,
    isOwner: false,
    isConnected: true,
    hasVoted: false,
  });

  it("gives a row the same side padding as every other panel", () => {
    const { container } = renderBoard([member("p2", "fgfgdf")]);

    expect(rowOf(container, "fgfgdf").className).toContain("px-room");
  });

  it("gives a row enough vertical padding to breathe", () => {
    const { container } = renderBoard([member("p2", "fgfgdf")]);

    expect(rowOf(container, "fgfgdf").className).toContain("py-snug");
  });

  it("paces every row the same, whichever controls the owner gets", () => {
    const { container } = renderBoard([member("p2", "fgfgdf")]);

    const classes = rowOf(container, "fgfgdf").className;

    // The row wraps when the owner adds three more buttons to it. The padding cannot
    // depend on which side of that wrap a participant lands, or the list looks ragged.
    expect(classes).toContain("py-snug");
    expect(classes).not.toMatch(/py-(tight|1|2|3|4)\b/);
  });

  it("keeps the name, the badges and the state on one baseline", () => {
    renderBoard([member("p2", "Bruno")], { myParticipantId: "p2" });
    const line = screen.getByText("Bruno", { exact: true }).parentElement;

    expect(line?.className).toContain("items-baseline");
    expect(within(line!).getByText("You", { exact: true })).toBeTruthy();
    expect(within(line!).getByText("Waiting", { exact: true })).toBeTruthy();
    expect(line?.querySelector('[data-line="controls"]')).toBeNull();
  });

  it("puts the controls on a line of their own below the name", () => {
    const { container } = renderBoard([member("p2", "Bruno")]);
    const controls = rowOf(container, "Bruno").querySelector<HTMLElement>(
      '[data-line="controls"]',
    );

    expect(controls).toBeTruthy();
    expect(controls?.className).toContain("w-full");
    expect(controls?.className).toContain("justify-end");
    expect(controls?.className).toContain("sm:w-auto");
    expect(within(controls!).getByRole("button", { name: "Remove" })).toBeTruthy();
    expect(within(controls!).queryByText("Waiting", { exact: true })).toBeNull();
  });

  it("says the vote state in words the chip can hold", () => {
    renderBoard([member("p2", "Bruno")]);

    expect(screen.getByText("Waiting", { exact: true })).toBeTruthy();
    expect(screen.queryByText("Waiting for the owner to reveal")).toBeNull();
  });

  it("gives the controls a thumb sized target on phones", () => {
    renderBoard([member("p2", "Bruno")]);

    expect(screen.getByRole("button", { name: "Remove" }).className).toContain("min-h-11");
  });

  it("leaves the desktop controls at their current size", () => {
    renderBoard([member("p2", "Bruno")]);

    expect(screen.getByRole("button", { name: "Remove" }).className).toContain("sm:min-h-8");
  });

  it("keeps the state on the name's line even when the row has no controls", () => {
    const { container } = renderBoard(
      [
        { id: "p1", name: "Ana", role: "voter", isOwner: true, isConnected: true, hasVoted: true },
        member("p2", "Bruno"),
        member("p3", "Carla"),
      ],
      { myParticipantId: "p3" },
    );
    const row = rowOf(container, "Bruno");
    const line = screen.getByText("Bruno", { exact: true }).parentElement;

    expect(within(line!).getByText("Waiting", { exact: true })).toBeTruthy();
    expect(row.querySelector('[data-line="controls"]')).toBeNull();
  });

  it("opens the controls line even when there is no state to show", () => {
    const { container } = renderBoard([
      { id: "p1", name: "Ana", role: "spectator", isOwner: true, isConnected: true, hasVoted: false },
    ]);
    const secondLine = rowOf(container, "Ana").querySelector<HTMLElement>(
      '[data-line="controls"]',
    );

    expect(secondLine).toBeTruthy();
    expect(within(secondLine!).getAllByRole("button")).toHaveLength(2);
  });

  it("leaves the second line out when there is nothing to put on it", () => {
    const { container } = renderBoard(
      [
        { id: "p1", name: "Ana", role: "voter", isOwner: true, isConnected: true, hasVoted: true },
        {
          id: "p2",
          name: "Bruno",
          role: "spectator",
          isOwner: false,
          isConnected: true,
          hasVoted: false,
        },
        member("p3", "Carla"),
      ],
      { myParticipantId: "p3" },
    );
    const row = rowOf(container, "Bruno");

    expect(row.querySelectorAll("[data-line]")).toHaveLength(1);
    expect(row.querySelector('[data-line="controls"]')).toBeNull();
  });
});

describe("RoomBoard rename", () => {
  function fieldValue(): string {
    const field = screen.getByLabelText("Your name");
    if (!(field instanceof HTMLInputElement)) throw new Error("not a text field");
    return field.value;
  }

  function renderBoard() {
    return render(
      <RoomBoard
        copied={false}
        deleteButtonRef={undefined}
        myParticipantId="p1"
        onCopyLink={vi.fn()}
        onDeleteRoom={vi.fn()}
        onNextRound={vi.fn()}
        onRemoveParticipant={vi.fn()}
        onRename={vi.fn()}
        onResetRound={vi.fn()}
        onReveal={vi.fn()}
        onSetDeck={vi.fn()}
        onSetRole={vi.fn()}
        onSetRoomName={vi.fn()}
        onTransferOwnership={vi.fn()}
        roomId="abcd2345"
        state={state({
          participants: [
            {
              id: "p1",
              name: "Marcos",
              role: "voter",
              isOwner: true,
              isConnected: true,
              hasVoted: false,
            },
          ],
        })}
        translate={translate}
      />,
    );
  }

  it("asks for the new name in a modal of our own", () => {
    renderBoard();

    fireEvent.click(screen.getByRole("button", { name: "Change name" }));

    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("opens with the current name already in the field", () => {
    renderBoard();

    fireEvent.click(screen.getByRole("button", { name: "Change name" }));

    expect(fieldValue()).toBe("Marcos");
  });

  it("sends the name that was typed", () => {
    const onRename = vi.fn();
    render(
      <RoomBoard
        copied={false}
        deleteButtonRef={undefined}
        myParticipantId="p1"
        onCopyLink={vi.fn()}
        onDeleteRoom={vi.fn()}
        onNextRound={vi.fn()}
        onRemoveParticipant={vi.fn()}
        onRename={onRename}
        onResetRound={vi.fn()}
        onReveal={vi.fn()}
        onSetDeck={vi.fn()}
        onSetRole={vi.fn()}
        onSetRoomName={vi.fn()}
        onTransferOwnership={vi.fn()}
        roomId="abcd2345"
        state={state({
          participants: [
            {
              id: "p1",
              name: "Marcos",
              role: "voter",
              isOwner: true,
              isConnected: true,
              hasVoted: false,
            },
          ],
        })}
        translate={translate}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Change name" }));
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Marcos G" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));

    expect(onRename).toHaveBeenCalledWith("Marcos G");
  });

  it("sends nothing when the modal is dismissed", () => {
    const onRename = vi.fn();
    render(
      <RoomBoard
        copied={false}
        deleteButtonRef={undefined}
        myParticipantId="p1"
        onCopyLink={vi.fn()}
        onDeleteRoom={vi.fn()}
        onNextRound={vi.fn()}
        onRemoveParticipant={vi.fn()}
        onRename={onRename}
        onResetRound={vi.fn()}
        onReveal={vi.fn()}
        onSetDeck={vi.fn()}
        onSetRole={vi.fn()}
        onSetRoomName={vi.fn()}
        onTransferOwnership={vi.fn()}
        roomId="abcd2345"
        state={state({
          participants: [
            {
              id: "p1",
              name: "Marcos",
              role: "voter",
              isOwner: true,
              isConnected: true,
              hasVoted: false,
            },
          ],
        })}
        translate={translate}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Change name" }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(onRename).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("RoomBoard reveal readiness", () => {
  function renderWith(participants: PublicRoomState["participants"]) {
    return render(
      <RoomBoard
        copied={false}
        deleteButtonRef={undefined}
        myParticipantId="p1"
        onCopyLink={vi.fn()}
        onDeleteRoom={vi.fn()}
        onNextRound={vi.fn()}
        onRemoveParticipant={vi.fn()}
        onRename={vi.fn()}
        onResetRound={vi.fn()}
        onReveal={vi.fn()}
        onSetDeck={vi.fn()}
        onSetRole={vi.fn()}
        onSetRoomName={vi.fn()}
        onTransferOwnership={vi.fn()}
        roomId="abcd2345"
        state={state({ participants })}
        translate={translate}
      />,
    );
  }

  it("signals readiness on the reveal button once every voter has answered", () => {
    renderWith([
      { id: "p1", name: "Ana", role: "voter", isOwner: true, isConnected: true, hasVoted: true },
      { id: "p2", name: "Bruno", role: "voter", isOwner: false, isConnected: true, hasVoted: true },
    ]);

    const button = screen.getByRole("button", { name: "Reveal" });
    expect(button.getAttribute("data-ready")).toBe("true");
    expect(button.className).toContain("reveal-ready");
  });

  it("stays quiet while someone is still voting or when nobody is a voter", () => {
    const waiting = renderWith([
      { id: "p1", name: "Ana", role: "voter", isOwner: true, isConnected: true, hasVoted: true },
      { id: "p2", name: "Bruno", role: "voter", isOwner: false, isConnected: true, hasVoted: false },
    ]);
    expect(screen.getByRole("button", { name: "Reveal" }).getAttribute("data-ready")).toBeNull();
    waiting.unmount();

    renderWith([
      { id: "p1", name: "Ana", role: "spectator", isOwner: true, isConnected: true, hasVoted: false },
    ]);
    expect(screen.getByRole("button", { name: "Reveal" }).getAttribute("data-ready")).toBeNull();
  });

  it("stamps the round chip when the room advances to a new round", () => {
    const baseProps: Omit<RoomBoardProps, "state"> = {
      copied: false,
      deleteButtonRef: undefined,
      myParticipantId: "p1",
      onCopyLink: vi.fn(),
      onDeleteRoom: vi.fn(),
      onNextRound: vi.fn(),
      onRemoveParticipant: vi.fn(),
      onRename: vi.fn(),
      onResetRound: vi.fn(),
      onReveal: vi.fn(),
      onSetDeck: vi.fn(),
      onSetRole: vi.fn(),
      onSetRoomName: vi.fn(),
      onTransferOwnership: vi.fn(),
      roomId: "abcd2345",
      translate,
    };

    const { rerender } = render(<RoomBoard {...baseProps} state={state({ round: 1 })} />);
    expect(screen.getByText("Round 1").className).not.toContain("round-stamp");

    rerender(<RoomBoard {...baseProps} state={state({ round: 2 })} />);
    expect(screen.getByText("Round 2").className).toContain("round-stamp");
  });
});

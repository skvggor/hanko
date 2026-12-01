import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "@application/i18n";
import { CELEBRATION_DURATION_MS } from "@presentation/bambooGeometry";
import { ConsensusCelebration } from "@presentation/ConsensusCelebration";

const translate = createTranslator("en-US");

describe("ConsensusCelebration", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("announces the agreed value and explains why the celebration played", () => {
    const play = vi.fn(() => vi.fn());
    const { container } = render(
      <ConsensusCelebration play={play} translate={translate} value="5" />,
    );

    expect(container.querySelector("[data-consensus-celebration='5']")).toBeTruthy();
    expect(screen.getByText("Consensus")).toBeTruthy();
    expect(screen.getByText("Everyone agreed")).toBeTruthy();
    expect(screen.getByText("Everyone picked the same value this round")).toBeTruthy();
    expect(screen.getByLabelText("Agreed value: 5").textContent).toBe("5");
  });

  it("starts the bamboo runner with the overlay canvas and stops it on unmount", () => {
    const stop = vi.fn();
    const play = vi.fn(() => stop);
    const { container, unmount } = render(
      <ConsensusCelebration play={play} translate={translate} value="8" />,
    );

    const canvas = container.querySelector("canvas");
    expect(canvas).toBeTruthy();
    expect(play).toHaveBeenCalledWith(canvas);

    unmount();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("notifies the caller once the celebration finishes", () => {
    const onDone = vi.fn();
    const play = vi.fn(() => vi.fn());
    render(
      <ConsensusCelebration
        onDone={onDone}
        play={play}
        translate={translate}
        value="M"
      />,
    );

    act(() => {
      vi.advanceTimersByTime(CELEBRATION_DURATION_MS - 100);
    });
    expect(onDone).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

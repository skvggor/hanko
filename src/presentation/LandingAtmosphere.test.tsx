import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LandingAtmosphere } from "@presentation/LandingAtmosphere";

describe("LandingAtmosphere", () => {
  it("mounts the ambient canvas and stops it on unmount", () => {
    const stop = vi.fn();
    const play = vi.fn(() => stop);
    const { container, unmount } = render(<LandingAtmosphere play={play} />);

    const canvas = container.querySelector("canvas[data-landing-atmosphere]");
    expect(canvas).toBeTruthy();
    expect(play).toHaveBeenCalledWith(canvas);

    unmount();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});

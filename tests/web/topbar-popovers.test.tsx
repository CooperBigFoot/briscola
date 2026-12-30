// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMatch, redactStateForSeat } from "../../src/shared/rules";
import { GameTable } from "../../src/web/components/GameTable";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderGameTable(overrides: Partial<Parameters<typeof GameTable>[0]> = {}) {
  const state = createMatch(
    {
      mode: "ranked",
      playerCount: 2,
      format: "single",
      obbligoDiBriscola: false,
      showLiveScore: true
    },
    () => 0.42
  );
  const view = redactStateForSeat(state, 0);
  const callbacks = {
    onPlayCard: vi.fn(),
    onNextHand: vi.fn(),
    onLeave: vi.fn(),
    onSendEmote: vi.fn(),
    onToggleMute: vi.fn(),
    onLocaleChange: vi.fn(),
    onOpenRules: vi.fn(),
    onOpenFeedback: vi.fn()
  };

  const rendered = render(
    <GameTable
      locale="en"
      view={view}
      seats={[
        { seatIndex: 0, nickname: "You", avatarUrl: "/art/avatars/moka.svg", connected: true },
        { seatIndex: 1, nickname: "Rival", avatarUrl: "/art/avatars/coin.svg", connected: true }
      ]}
      muted={false}
      online={true}
      {...callbacks}
      {...overrides}
    />
  );

  return { ...rendered, callbacks };
}

describe("GameTable topbar popovers", () => {
  it("exposes ARIA trigger state and toggles both popovers cleanly", () => {
    const { container } = renderGameTable();

    const emoteTrigger = screen.getByRole("button", { name: "Emotes" });
    const menuTrigger = screen.getByRole("button", { name: "Options" });

    expect(emoteTrigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(emoteTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(menuTrigger.getAttribute("aria-haspopup")).toBe("true");
    expect(menuTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".emote-popover")).toBeNull();
    expect(container.querySelector(".table-menu-popover")).toBeNull();

    fireEvent.click(emoteTrigger);
    expect(emoteTrigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("menu", { name: "Emotes" })).toBeTruthy();

    fireEvent.click(emoteTrigger);
    expect(emoteTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("menu", { name: "Emotes" })).toBeNull();

    fireEvent.click(menuTrigger);
    expect(menuTrigger.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector(".table-menu-popover")).not.toBeNull();

    fireEvent.click(menuTrigger);
    expect(menuTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".table-menu-popover")).toBeNull();
  });

  it("closes one topbar popover when opening the other", () => {
    const { container } = renderGameTable();

    const emoteTrigger = screen.getByRole("button", { name: "Emotes" });
    const menuTrigger = screen.getByRole("button", { name: "Options" });

    fireEvent.click(emoteTrigger);
    expect(emoteTrigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("menu", { name: "Emotes" })).toBeTruthy();

    fireEvent.click(menuTrigger);
    expect(emoteTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("menu", { name: "Emotes" })).toBeNull();
    expect(menuTrigger.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector(".table-menu-popover")).not.toBeNull();

    fireEvent.click(emoteTrigger);
    expect(menuTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".table-menu-popover")).toBeNull();
    expect(emoteTrigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("menu", { name: "Emotes" })).toBeTruthy();
  });

  it("dismisses either popover on outside pointerdown or click without dismissing on inside container clicks", () => {
    const { container } = renderGameTable();

    const emoteTrigger = screen.getByRole("button", { name: "Emotes" });
    const menuTrigger = screen.getByRole("button", { name: "Options" });
    const arena = container.querySelector(".center-arena") as HTMLElement;

    fireEvent.click(emoteTrigger);
    const emotePopover = container.querySelector(".emote-popover") as HTMLElement;
    fireEvent.pointerDown(emotePopover);
    fireEvent.click(emotePopover);
    expect(emoteTrigger.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector(".emote-popover")).not.toBeNull();

    fireEvent.pointerDown(arena);
    expect(emoteTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".emote-popover")).toBeNull();

    fireEvent.click(emoteTrigger);
    expect(container.querySelector(".emote-popover")).not.toBeNull();
    fireEvent.click(document.body);
    expect(emoteTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".emote-popover")).toBeNull();

    fireEvent.click(menuTrigger);
    const menuPopover = container.querySelector(".table-menu-popover") as HTMLElement;
    fireEvent.pointerDown(menuPopover);
    fireEvent.click(menuPopover);
    expect(menuTrigger.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector(".table-menu-popover")).not.toBeNull();

    fireEvent.pointerDown(arena);
    expect(menuTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".table-menu-popover")).toBeNull();

    fireEvent.click(menuTrigger);
    expect(container.querySelector(".table-menu-popover")).not.toBeNull();
    fireEvent.click(document.body);
    expect(menuTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".table-menu-popover")).toBeNull();
  });

  it("dismisses either popover on Escape and restores focus to its trigger when focus was inside", () => {
    const { container } = renderGameTable();

    const emoteTrigger = screen.getByRole("button", { name: "Emotes" });
    const menuTrigger = screen.getByRole("button", { name: "Options" });

    fireEvent.click(emoteTrigger);
    const firstEmote = screen.getByRole("menuitem", { name: /Espresso!/ });
    firstEmote.focus();
    fireEvent.keyDown(document, { key: "Escape" });

    expect(emoteTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".emote-popover")).toBeNull();
    expect(document.activeElement).toBe(emoteTrigger);

    fireEvent.click(menuTrigger);
    const rulesBtn = screen.getByRole("button", { name: "How to Play" });
    rulesBtn.focus();
    fireEvent.keyDown(document, { key: "Escape" });

    expect(menuTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".table-menu-popover")).toBeNull();
    expect(document.activeElement).toBe(menuTrigger);
  });

  it("invokes callbacks and closes the popover when selecting an emote or menu action", () => {
    const { container, callbacks } = renderGameTable();

    const emoteTrigger = screen.getByRole("button", { name: "Emotes" });
    const menuTrigger = screen.getByRole("button", { name: "Options" });

    fireEvent.click(emoteTrigger);
    fireEvent.click(screen.getByRole("menuitem", { name: /What a trump!/ }));
    expect(callbacks.onSendEmote).toHaveBeenCalledWith("briscola");
    expect(emoteTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".emote-popover")).toBeNull();

    fireEvent.click(menuTrigger);
    fireEvent.click(screen.getByRole("button", { name: "Italiano" }));
    expect(callbacks.onLocaleChange).toHaveBeenCalledWith("it");
    expect(menuTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".table-menu-popover")).toBeNull();

    fireEvent.click(menuTrigger);
    fireEvent.click(screen.getByRole("button", { name: "How to Play" }));
    expect(callbacks.onOpenRules).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".table-menu-popover")).toBeNull();

    fireEvent.click(menuTrigger);
    fireEvent.click(screen.getByRole("button", { name: "Feedback" }));
    expect(callbacks.onOpenFeedback).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".table-menu-popover")).toBeNull();

    fireEvent.click(menuTrigger);
    fireEvent.click(screen.getByRole("button", { name: "Leave table" }));
    expect(callbacks.onLeave).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".table-menu-popover")).toBeNull();
  });

  it("supports settings popover dismissal in offline mode where emote trigger is absent", () => {
    const { container } = renderGameTable({ online: false, onSendEmote: undefined });

    expect(screen.queryByRole("button", { name: "Emotes" })).toBeNull();

    const menuTrigger = screen.getByRole("button", { name: "Options" });
    fireEvent.click(menuTrigger);
    expect(menuTrigger.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector(".table-menu-popover")).not.toBeNull();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(menuTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".table-menu-popover")).toBeNull();
  });
});

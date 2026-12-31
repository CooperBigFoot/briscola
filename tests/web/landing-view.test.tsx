// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Locale } from "../../src/shared/i18n";
import { LandingView } from "../../src/web/components/LandingView";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderLandingView(locale: Locale) {
  return render(
    <LandingView
      locale={locale}
      creatingRoom={false}
      onQuickMatch={vi.fn()}
      onCreateFriendsRoom={vi.fn()}
      onOpenSolo={vi.fn()}
      onOpenLeaderboard={vi.fn()}
      onOpenRules={vi.fn()}
      onOpenFeedback={vi.fn()}
    />
  );
}

describe("LandingView", () => {
  it("renders Italian hero logo, CTAs, secondary links, and mascot without badge or tagline", () => {
    const { container } = renderLandingView("it");

    const logo = screen.getByRole("img", { name: "Briscola!" });
    expect(logo.getAttribute("src")).toBe("/art/logo-briscola.webp");

    expect(screen.getByRole("button", { name: /Partita Rapida/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Gioca con Amici/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Sfida l'IA/i })).toBeTruthy();

    expect(screen.getByRole("button", { name: "Classifica" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Come si gioca" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Feedback" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /GitHub/i })).toBeTruthy();

    const mascot = screen.getByRole("img", {
      name: "Moka sorridente che tiene tre carte da Briscola"
    });
    expect(mascot.getAttribute("src")).toBe("/art/moka-mascot.webp");

    expect(container.querySelector(".hero-badge")).toBeNull();
    expect(container.querySelector(".hero-tagline")).toBeNull();
    expect(screen.queryByText(/Zero pubblicità/i)).toBeNull();
    expect(screen.queryByText(/Zero account obbligatorio/i)).toBeNull();
    expect(screen.queryByText(/Gratis, senza pubblicità/i)).toBeNull();
  });

  it("renders English hero logo, CTAs, secondary links, and mascot without badge or tagline", () => {
    const { container } = renderLandingView("en");

    const logo = screen.getByRole("img", { name: "Briscola!" });
    expect(logo.getAttribute("src")).toBe("/art/logo-briscola.webp");

    expect(screen.getByRole("button", { name: /Quick Match/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Play with Friends/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Solo vs\. AI/i })).toBeTruthy();

    expect(screen.getByRole("button", { name: "Leaderboard" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "How to Play" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Feedback" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /GitHub/i })).toBeTruthy();

    const mascot = screen.getByRole("img", {
      name: "Smiling Moka pot mascot fanning three Italian playing cards"
    });
    expect(mascot.getAttribute("src")).toBe("/art/moka-mascot.webp");

    expect(container.querySelector(".hero-badge")).toBeNull();
    expect(container.querySelector(".hero-tagline")).toBeNull();
    expect(screen.queryByText(/Zero ads/i)).toBeNull();
    expect(screen.queryByText(/No signup required/i)).toBeNull();
    expect(screen.queryByText(/Free, ad-free/i)).toBeNull();
  });
});

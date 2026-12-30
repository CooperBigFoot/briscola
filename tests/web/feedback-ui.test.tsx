// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GITHUB_NEW_ISSUE_URL, GITHUB_REPO_URL } from "../../src/shared/feedback";
import { createMatch, redactStateForSeat } from "../../src/shared/rules";
import { FeedbackModal } from "../../src/web/components/FeedbackModal";
import { GameTable } from "../../src/web/components/GameTable";
import { LandingView } from "../../src/web/components/LandingView";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("LandingView feedback and GitHub links", () => {
  it("renders Feedback button and external GitHub link in secondary-links", () => {
    const onOpenFeedback = vi.fn();
    const { container } = render(
      <LandingView
        locale="en"
        creatingRoom={false}
        onQuickMatch={vi.fn()}
        onCreateFriendsRoom={vi.fn()}
        onOpenSolo={vi.fn()}
        onOpenLeaderboard={vi.fn()}
        onOpenRules={vi.fn()}
        onOpenFeedback={onOpenFeedback}
      />
    );

    const secondaryLinks = container.querySelector(".secondary-links");
    expect(secondaryLinks).not.toBeNull();

    const feedbackBtn = screen.getByRole("button", { name: "Feedback" });
    expect(secondaryLinks!.contains(feedbackBtn)).toBe(true);
    fireEvent.click(feedbackBtn);
    expect(onOpenFeedback).toHaveBeenCalledTimes(1);

    const githubLink = screen.getByRole("link", { name: /GitHub/i });
    expect(secondaryLinks!.contains(githubLink)).toBe(true);
    expect(githubLink.getAttribute("href")).toBe(GITHUB_REPO_URL);
    expect(githubLink.getAttribute("target")).toBe("_blank");
    expect(githubLink.getAttribute("rel")).toBe("noopener noreferrer");
  });
});

describe("GameTable in-game feedback menu entry", () => {
  it("opens feedback modal from the hamburger menu without leaving the table", () => {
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
    const onLeave = vi.fn();
    const onOpenFeedback = vi.fn();

    render(
      <GameTable
        locale="it"
        view={view}
        seats={[
          { seatIndex: 0, nickname: "Tu", avatarUrl: "/art/avatars/moka.svg", connected: true },
          { seatIndex: 1, nickname: "Avversario", avatarUrl: "/art/avatars/coin.svg", connected: true }
        ]}
        muted={false}
        online={true}
        onPlayCard={vi.fn()}
        onNextHand={vi.fn()}
        onLeave={onLeave}
        onToggleMute={vi.fn()}
        onLocaleChange={vi.fn()}
        onOpenRules={vi.fn()}
        onOpenFeedback={onOpenFeedback}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Opzioni" }));
    const feedbackItem = screen.getByRole("button", { name: "Feedback" });
    fireEvent.click(feedbackItem);

    expect(onOpenFeedback).toHaveBeenCalledTimes(1);
    expect(onLeave).not.toHaveBeenCalled();
  });
});

describe("FeedbackModal", () => {
  it("validates short messages, submits payload with diagnostic context, and renders confirmation", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true, id: "fb-1" }), {
        status: 201,
        headers: { "content-type": "application/json" }
      })
    );

    render(
      <FeedbackModal
        locale="en"
        token="guest-token-secret-123456"
        context={{
          screen: "room",
          gameMode: "ranked",
          roomCode: "ABC123",
          gamePhase: "playing"
        }}
        onClose={vi.fn()}
      />
    );

    const issueLink = screen.getByRole("link", { name: /Open a GitHub issue/i });
    expect(issueLink.getAttribute("href")).toBe(GITHUB_NEW_ISSUE_URL);
    expect(issueLink.getAttribute("target")).toBe("_blank");
    expect(issueLink.getAttribute("rel")).toBe("noopener noreferrer");

    const messageInput = screen.getByLabelText("Message");
    fireEvent.change(messageInput, { target: { value: "hi" } });
    fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(screen.getByRole("alert").textContent).toContain("5");
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Suggestion" }));
    fireEvent.change(messageInput, {
      target: { value: "Add keyboard shortcuts for playing cards!" }
    });
    fireEvent.change(screen.getByLabelText("Contact (optional)"), {
      target: { value: "@cardplayer" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));

    await waitFor(() => {
      expect(screen.getByText("Thanks for your feedback!")).toBeTruthy();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/feedback");
    expect(init?.method).toBe("POST");
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer guest-token-secret-123456");

    const bodyText = String(init?.body ?? "");
    expect(bodyText).not.toContain("guest-token-secret-123456");
    const parsed = JSON.parse(bodyText) as Record<string, unknown>;
    expect(parsed.category).toBe("suggestion");
    expect(parsed.message).toBe("Add keyboard shortcuts for playing cards!");
    expect(parsed.contact).toBe("@cardplayer");
    expect(parsed.context).toMatchObject({
      screen: "room",
      locale: "en",
      gameMode: "ranked",
      roomCode: "ABC123",
      gamePhase: "playing"
    });
  });

  it("shows localized rate-limit error on 429 and works anonymously without a token", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "RATE_LIMITED" }), {
        status: 429,
        headers: { "content-type": "application/json" }
      })
    );

    render(
      <FeedbackModal
        locale="it"
        token={null}
        context={{ screen: "landing" }}
        onClose={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText("Messaggio"), {
      target: { value: "Trovo un piccolo bug grafico sul mazzo." }
    });
    fireEvent.click(screen.getByRole("button", { name: "Invia feedback" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("troppi");
    });

    const [, init] = fetchMock.mock.calls[0];
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();
  });
});

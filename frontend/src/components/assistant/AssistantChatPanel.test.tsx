import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AssistantChatPanel } from "./AssistantChatPanel.js";

const mockSendMessage = vi.fn();
const mockListConversations = vi.fn();
const mockGetConversation = vi.fn();
const mockDeleteConversation = vi.fn();
let mockIsDemo = false;

vi.mock("../../context/AuthContext.js", () => ({
  useAuth: () => ({
    user: { id: "u-1", name: "Test User", role: "CANDIDATE", isDemo: mockIsDemo },
  }),
}));

vi.mock("../../services/assistantService.js", () => ({
  assistantService: {
    sendMessage: (...args: unknown[]) => mockSendMessage(...args),
    listConversations: (...args: unknown[]) => mockListConversations(...args),
    getConversation: (...args: unknown[]) => mockGetConversation(...args),
    deleteConversation: (...args: unknown[]) => mockDeleteConversation(...args),
  },
}));

const SUGGESTIONS = [
  "Explain the requirements of a job.",
  "What skills am I missing?",
];

describe("AssistantChatPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsDemo = false;
    mockListConversations.mockResolvedValue({
      success: true,
      message: "ok",
      data: {
        items: [],
        pagination: { total: 0, page: 1, limit: 30, totalPages: 0, hasNext: false, hasPrev: false },
      },
    });
  });

  it("renders empty state with role-specific suggested prompts and sends a prompt when clicked", async () => {
    const user = userEvent.setup();
    mockSendMessage.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: {
        conversationId: "conv-1",
        title: "Explain the requirements of a job.",
        userMessage: {
          id: "m1",
          sender: "USER",
          content: "Explain the requirements of a job.",
          citations: [],
          insufficientContext: false,
          createdAt: "2026-12-11T10:00:00.000Z",
        },
        assistantMessage: {
          id: "m2",
          sender: "ASSISTANT",
          content: "This role requires TypeScript and React.",
          citations: [
            {
              chunkId: "chunk-1",
              sourceType: "JOB",
              sourceId: "11111111-1111-4111-8111-111111111111",
              title: "Frontend Engineer",
              similarity: 0.91,
            },
            {
              chunkId: "chunk-2",
              sourceType: "PLATFORM_DOC",
              sourceId: "platform-policies",
              title: "Platform Policies",
              similarity: 0.82,
            },
          ],
          insufficientContext: false,
          createdAt: "2026-12-11T10:00:01.000Z",
        },
      },
    });

    render(
      <MemoryRouter>
        <AssistantChatPanel role="CANDIDATE" suggestions={SUGGESTIONS} />
      </MemoryRouter>
    );

    expect(await screen.findByText("No conversations yet. Start a new chat!")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Explain the requirements of a job." }));

    expect(await screen.findByText("This role requires TypeScript and React.")).toBeInTheDocument();

    const jobCitationLink = screen.getByRole("link", { name: /Frontend Engineer \(Job\)/i });
    expect(jobCitationLink).toHaveAttribute(
      "href",
      "/candidate/jobs/11111111-1111-4111-8111-111111111111"
    );

    expect(screen.getByText("Platform Policies (Platform Doc)")).toBeInTheDocument();
  });

  it("shows loading indicator while waiting for response and renders insufficient-context notice and plain text", async () => {
    const user = userEvent.setup();
    let resolveChat!: (value: unknown) => void;
    mockSendMessage.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveChat = resolve;
        })
    );

    render(
      <MemoryRouter>
        <AssistantChatPanel role="CANDIDATE" suggestions={SUGGESTIONS} />
      </MemoryRouter>
    );

    const textarea = screen.getByLabelText("Message assistant");
    await user.type(textarea, "Tell me my salary offer");
    await user.click(screen.getByRole("button", { name: "Send message" }));

    expect(screen.getByText("Thinking...")).toBeInTheDocument();

    resolveChat({
      success: true,
      message: "ok",
      data: {
        conversationId: "conv-2",
        title: "Tell me my salary offer",
        userMessage: {
          id: "u-1",
          sender: "USER",
          content: "Tell me my salary offer",
          citations: [],
          insufficientContext: false,
          createdAt: "2026-12-11T10:00:00.000Z",
        },
        assistantMessage: {
          id: "a-1",
          sender: "ASSISTANT",
          content: "<script>alert('xss')</script> Not enough context.",
          citations: [],
          insufficientContext: true,
          createdAt: "2026-12-11T10:00:01.000Z",
        },
      },
    });

    expect(await screen.findByRole("note")).toHaveTextContent(/Insufficient context/i);
    expect(screen.getByText("<script>alert('xss')</script> Not enough context.")).toBeInTheDocument();
    expect(document.querySelector("script")).toBeNull();
  });

  it("loads conversation history, switches conversations, starts new chat, and deletes conversations", async () => {
    const user = userEvent.setup();
    mockListConversations.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: {
        items: [
          {
            id: "conv-a",
            title: "React Role Prep",
            role: "CANDIDATE",
            contextType: "GENERAL",
            contextId: null,
            createdAt: "2026-12-11T09:00:00.000Z",
            updatedAt: "2026-12-11T09:05:00.000Z",
          },
          {
            id: "conv-b",
            title: "Policy Questions",
            role: "CANDIDATE",
            contextType: "GENERAL",
            contextId: null,
            createdAt: "2026-12-11T08:00:00.000Z",
            updatedAt: "2026-12-11T08:05:00.000Z",
          },
        ],
        pagination: { total: 2, page: 1, limit: 30, totalPages: 1, hasNext: false, hasPrev: false },
      },
    });

    mockGetConversation.mockResolvedValueOnce({
      success: true,
      message: "ok",
      data: {
        id: "conv-a",
        title: "React Role Prep",
        role: "CANDIDATE",
        contextType: "GENERAL",
        contextId: null,
        createdAt: "2026-12-11T09:00:00.000Z",
        updatedAt: "2026-12-11T09:05:00.000Z",
        messages: [
          {
            id: "m1",
            sender: "USER",
            content: "How should I prepare?",
            citations: [],
            insufficientContext: false,
            createdAt: "2026-12-11T09:00:00.000Z",
          },
          {
            id: "m2",
            sender: "ASSISTANT",
            content: "Focus on React hooks and TypeScript.",
            citations: [],
            insufficientContext: false,
            createdAt: "2026-12-11T09:00:02.000Z",
          },
        ],
      },
    });

    mockDeleteConversation.mockResolvedValueOnce({ success: true, message: "ok", data: null });

    render(
      <MemoryRouter>
        <AssistantChatPanel role="CANDIDATE" suggestions={SUGGESTIONS} />
      </MemoryRouter>
    );

    const convAButton = await screen.findByRole("button", { name: "React Role Prep" });
    await user.click(convAButton);

    expect(await screen.findByText("Focus on React hooks and TypeScript.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Policy Questions" })).toBeInTheDocument();

    // Start new conversation preserves sidebar history
    await user.click(screen.getByRole("button", { name: "New conversation" }));
    expect(screen.getByText("How can I help you today?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "React Role Prep" })).toBeInTheDocument();

    // Delete conversation
    await user.click(screen.getByRole("button", { name: "Delete conversation Policy Questions" }));
    await waitFor(() => {
      expect(mockDeleteConversation).toHaveBeenCalledWith("conv-b");
    });
    expect(screen.queryByRole("button", { name: "Policy Questions" })).not.toBeInTheDocument();
  });

  it("handles API failure with a Retry button and supports mobile history drawer toggle", async () => {
    const user = userEvent.setup();
    mockSendMessage
      .mockRejectedValueOnce({ success: false, message: "Assistant temporarily unavailable" })
      .mockResolvedValueOnce({
        success: true,
        message: "ok",
        data: {
          conversationId: "conv-retry",
          title: "Retry test",
          userMessage: {
            id: "u1",
            sender: "USER",
            content: "Retry test",
            citations: [],
            insufficientContext: false,
            createdAt: "2026-12-11T10:00:00.000Z",
          },
          assistantMessage: {
            id: "a1",
            sender: "ASSISTANT",
            content: "Recovered answer.",
            citations: [],
            insufficientContext: false,
            createdAt: "2026-12-11T10:00:01.000Z",
          },
        },
      });

    render(
      <MemoryRouter>
        <AssistantChatPanel role="CANDIDATE" suggestions={SUGGESTIONS} />
      </MemoryRouter>
    );

    // Open and close mobile history drawer
    await user.click(screen.getByRole("button", { name: "Toggle conversation history" }));
    expect(screen.getByRole("dialog", { name: "Conversation history drawer" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close conversation history" }));
    expect(screen.queryByRole("dialog", { name: "Conversation history drawer" })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Message assistant"), "Retry test");
    await user.click(screen.getByRole("button", { name: "Send message" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Assistant temporarily unavailable");

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Recovered answer.")).toBeInTheDocument();
  });

  it("shows read-only notice and disables chat mutations in demo sessions", async () => {
    mockIsDemo = true;
    render(
      <MemoryRouter>
        <AssistantChatPanel role="CANDIDATE" suggestions={SUGGESTIONS} />
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/AI Assistant chat is unavailable in read-only demo sessions/i)
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Message assistant")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
    expect(screen.getByRole("button", { name: SUGGESTIONS[0] })).toBeDisabled();
  });
});

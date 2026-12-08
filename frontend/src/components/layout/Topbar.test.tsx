import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";

const mockUseAuth = vi.fn();
const mockUnreadCount = vi.fn();

vi.mock("../../context/AuthContext.js", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("../../services/notificationService.js", () => ({
  notificationService: {
    unreadCount: () => mockUnreadCount(),
  },
}));

import { Topbar } from "./Topbar.js";

describe("Topbar (Phase 28 polish)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUnreadCount.mockResolvedValue({ success: true, message: "", data: { unreadCount: 3 } });
  });

  it("navigates to the role's notifications page when the bell is clicked and shows unread count", async () => {
    mockUseAuth.mockReturnValue({
      user: { id: "u1", name: "Alice", email: "a@x.com", role: "CANDIDATE", isActive: true },
      logout: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={["/candidate/dashboard"]}>
        <Routes>
          <Route
            path="/candidate/dashboard"
            element={<Topbar title="Dashboard" onOpenMobileNav={vi.fn()} />}
          />
          <Route path="/candidate/notifications" element={<div>Notifications View</div>} />
        </Routes>
      </MemoryRouter>
    );

    const bell = await screen.findByLabelText("Notifications (3 unread)");
    await userEvent.click(bell);

    await waitFor(() => {
      expect(screen.getByText("Notifications View")).toBeInTheDocument();
    });
  });

  it("navigates to /recruiter/settings (not /recruiter/dashboard/settings) from the user dropdown", async () => {
    mockUseAuth.mockReturnValue({
      user: { id: "u2", name: "Bob", email: "b@x.com", role: "RECRUITER", isActive: true },
      logout: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={["/recruiter/dashboard"]}>
        <Routes>
          <Route
            path="/recruiter/dashboard"
            element={<Topbar title="Dashboard" onOpenMobileNav={vi.fn()} />}
          />
          <Route path="/recruiter/settings" element={<div>Recruiter Settings</div>} />
        </Routes>
      </MemoryRouter>
    );

    await userEvent.click(screen.getByText("Bob"));
    await userEvent.click(screen.getByText("Settings"));

    expect(screen.getByText("Recruiter Settings")).toBeInTheDocument();
  });

  it("does not render a non-functional global search input", () => {
    mockUseAuth.mockReturnValue({
      user: { id: "u3", name: "Admin", email: "ad@x.com", role: "ADMIN", isActive: true },
      logout: vi.fn(),
    });

    render(
      <MemoryRouter>
        <Topbar title="Dashboard" onOpenMobileNav={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });
});

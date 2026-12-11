import { useEffect, useState } from "react";
import { Bell, Menu, LogOut, Settings } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.js";
import { Avatar } from "../ui/Avatar.js";
import { Dropdown } from "../ui/Dropdown.js";
import { notificationService } from "../../services/notificationService.js";
import type { UserRole } from "../../types/index.js";

interface TopbarProps {
  title?: string;
  onOpenMobileNav: () => void;
}

const SETTINGS_PATH: Record<UserRole, string> = {
  CANDIDATE: "/candidate/settings",
  RECRUITER: "/recruiter/settings",
  ADMIN: "/admin/settings",
};

const NOTIFICATIONS_PATH: Record<UserRole, string> = {
  CANDIDATE: "/candidate/notifications",
  RECRUITER: "/recruiter/notifications",
  ADMIN: "/admin/notifications",
};

export function Topbar({ title, onOpenMobileNav }: TopbarProps): JSX.Element {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      return;
    }

    let cancelled = false;
    notificationService
      .unreadCount()
      .then((res) => {
        if (!cancelled && res.success && res.data) {
          setUnreadCount(res.data.unreadCount);
        }
      })
      .catch(() => {
        if (!cancelled) setUnreadCount(0);
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-surface-border bg-surface-card/95 px-4 backdrop-blur-sm sm:px-6">
      <button
        type="button"
        onClick={onOpenMobileNav}
        aria-label="Open navigation"
        className="focus-ring rounded p-1.5 text-navy-500 hover:bg-surface-muted lg:hidden"
      >
        <Menu className="h-5 w-5" />
      </button>

      {title && <h1 className="font-display truncate text-base font-semibold text-navy-900">{title}</h1>}

      <div className="ml-auto flex items-center gap-2">
        {user && (
          <button
            type="button"
            onClick={() => navigate(NOTIFICATIONS_PATH[user.role])}
            aria-label={
              unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"
            }
            className="focus-ring relative rounded-md p-2 text-navy-500 hover:bg-surface-muted"
          >
            <Bell className="h-4.5 w-4.5" />
            {unreadCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-danger-500"
              />
            )}
          </button>
        )}

        {user && (
          <Dropdown
            trigger={
              <span className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-surface-muted">
                <Avatar name={user.name} size="sm" />
                <span className="hidden text-sm font-medium text-navy-700 sm:inline">
                  {user.name}
                </span>
              </span>
            }
            items={[
              {
                label: "Settings",
                icon: <Settings className="h-4 w-4" />,
                onSelect: () => navigate(SETTINGS_PATH[user.role]),
              },
              {
                label: "Logout",
                icon: <LogOut className="h-4 w-4" />,
                destructive: true,
                onSelect: () => void logout(),
              },
            ]}
          />
        )}
      </div>
    </header>
  );
}

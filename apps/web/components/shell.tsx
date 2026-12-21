"use client";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { Button, Modal } from "./ui";
import { Icon, type IconName } from "./icon";
import { Tutorial } from "./tutorial";

export function ThemeControl() {
  const [theme, setTheme] = useState("light");
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme || "light");
  }, []);
  function toggle() {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("ppm-theme", next);
    } catch {
      /* Theme still works in memory when storage is unavailable. */
    }
  }
  return (
    <Button
      variant="secondary"
      className="theme-control"
      data-theme-state={theme}
      onClick={toggle}
      aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
    >
      <Icon name={theme === "light" ? "moon" : "sun"} />
      <span className="theme-label">
        {theme === "light" ? "Dark" : "Light"}
      </span>
    </Button>
  );
}
export const futureModules = [
  {
    name: "AI PMO copilot",
    sprint: "14",
    detail: "Ask questions grounded in your organization's data.",
  },
];
export function Brand() {
  return (
    <a className="brand" href="/">
      <span className="brand-mark" aria-hidden="true">
        <Icon name="command" size={24} />
      </span>
      <span>
        Enterprise PPM<small>INTELLIGENCE WORKSPACE</small>
      </span>
    </a>
  );
}
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="auth-layout">
      <aside className="auth-story">
        <Brand />
        <div>
          <h2>Portfolio analytics</h2>
          <p>
            Track delivery, review project evidence, and manage resources across
            your organization.
          </p>
          <div className="orbit-art" aria-hidden="true">
            <span />
            <span />
            <span />
            <b>
              <Icon name="command" size={40} />
            </b>
          </div>
        </div>
      </aside>
      <div className="auth-content">
        <div className="auth-top">
          <a href="/">Workspace</a>
          <ThemeControl />
        </div>
        {children}
      </div>
    </div>
  );
}
import { RecordSearch, PersonalFeed } from "./pilot";
export function Shell({
  userId,
  organizationId,
  organizationName,
  children,
  transport,
  name,
  role,
  organizationControl,
}: {
  userId: string;
  organizationId: string;
  organizationName?: string;
  children: ReactNode;
  transport: typeof fetch;
  name: string;
  role: string;
  organizationControl: ReactNode;
}) {
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const [palette, setPalette] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [query, setQuery] = useState("");
  const rail = useRef<HTMLElement>(null);
  const main = useRef<HTMLElement>(null);
  const paletteOrigin = useRef<HTMLElement | null>(null);
  const openPalette = useCallback((source: HTMLElement | null) => {
    paletteOrigin.current = source;
    setQuery("");
    setPalette(true);
  }, []);
  const drawerId = useId();
  const groups: {
    name: string;
    items: { name: string; href: string; icon: IconName }[];
  }[] = [
    {
      name: "Workspace",
      items: [
        { name: "Workspace overview", href: "/", icon: "overview" },
        { name: "Portfolios", href: "/portfolios", icon: "portfolios" },
        { name: "Projects", href: "/projects", icon: "projects" },
        { name: "Command center", href: "/command-center", icon: "command" },
      ],
    },
    {
      name: "Planning",
      items: [
        { name: "Resource planning", href: "/resources", icon: "resources" },
        {
          name: "Maturity assessments",
          href: "/assessments",
          icon: "assessments",
        },
        { name: "Document library", href: "/documents", icon: "documents" },
      ],
    },
    {
      name: "Evidence & intelligence",
      items: [
        { name: "AI Chat", href: "/ai", icon: "ai" },
        { name: "Agents & recommendations", href: "/agents", icon: "agents" },
        { name: "History & baselines", href: "/ml", icon: "history" },
        { name: "Model registry", href: "/ml/registry", icon: "history" },
        {
          name: "Integrations & jobs",
          href: "/integrations",
          icon: "integrations",
        },
      ],
    },
    {
      name: "Account & administration",
      items: [
        ...(role === "Admin"
          ? [
              {
                name: "Organization setup",
                href: "/organization",
                icon: "settings" as const,
              },
            ]
          : []),
        { name: "Account & access", href: "/account", icon: "account" },
        ...(role === "Admin"
          ? [
              {
                name: "Organization members",
                href: "/account#members",
                icon: "resources" as const,
              },
            ]
          : []),
        { name: "Component gallery", href: "/design-system", icon: "gallery" },
      ],
    },
  ];
  const destinations = groups.flatMap((group) => group.items);
  const results = destinations.filter((d) =>
    d.name.toLowerCase().includes(query.toLowerCase()),
  );
  const presentation = path.startsWith("/present/");
  const currentPath = presentation ? "/projects" : path;
  const active = destinations.reduce<(typeof destinations)[number] | undefined>(
    (selected, item) =>
      !item.href.includes("#") &&
      (currentPath === item.href ||
        (item.href !== "/" && currentPath.startsWith(item.href + "/"))) &&
      (!selected || item.href.length > selected.href.length)
        ? item
        : selected,
    undefined,
  );
  const pageName = presentation
    ? "Project presentation"
    : path === "/"
      ? "Overview"
      : path.endsWith("/forecasts") && path.startsWith("/projects/")
        ? "ML Forecasts"
        : path === "/ml/delay"
          ? "Delay prediction"
          : path === "/ai"
            ? "AI operations & evidence"
            : path === "/organization"
              ? "Organization setup"
              : (active?.name ?? "Account & access");

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        (!event.ctrlKey && !event.metaKey) ||
        event.key.toLowerCase() !== "k"
      )
        return;

      const target = event.target instanceof Element ? event.target : null;
      if (
        target?.closest(
          'input, select, textarea, [contenteditable]:not([contenteditable="false"])',
        ) ||
        document.querySelector(
          'dialog[open], [role="dialog"][aria-modal="true"]',
        )
      )
        return;

      event.preventDefault();
      openPalette(target instanceof HTMLElement ? target : null);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [openPalette]);

  useEffect(() => {
    setMenu(false);
  }, [path]);

  useEffect(() => {
    if (!menu) return;
    const compact = window.matchMedia("(max-width: 1030px)");
    const reopenRail = () => {
      if (compact.matches) return;
      setMenu(false);
      window.requestAnimationFrame(() => {
        const link = rail.current?.querySelector<HTMLElement>(
          '[aria-current="page"]',
        );
        (link ?? main.current)?.focus();
      });
    };
    compact.addEventListener("change", reopenRail);
    return () => compact.removeEventListener("change", reopenRail);
  }, [menu]);

  const navigation = (
    <>
      <nav aria-label="Primary navigation">
        {groups.map((group) => (
          <div className="nav-group" key={group.name}>
            <p className="nav-label">{group.name}</p>
            {group.items.map((d) => (
              <a
                key={d.href}
                href={d.href}
                onClick={() => setMenu(false)}
                aria-current={active?.href === d.href ? "page" : undefined}
              >
                <Icon name={d.icon} size={18} />
                <span className="nav-text">{d.name}</span>
              </a>
            ))}
          </div>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <a className="sidebar-diagnostics" href="/system">
          <Icon name="pulse" size={17} />
          Service diagnostics <span aria-hidden="true">↗</span>
        </a>
        <a
          className="sidebar-account"
          href="/account"
          aria-label={`Account & access for ${name}`}
        >
          <span className="avatar" aria-hidden="true">
            {name.slice(0, 1).toUpperCase()}
          </span>
          <span className="sidebar-identity">
            <strong>{name}</strong>
            <span>{role}</span>
          </span>
        </a>
      </div>
    </>
  );
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <aside ref={rail} className="sidebar">
        <Brand />
        {organizationName && (
          <p className="sidebar-organization">{organizationName}</p>
        )}
        {navigation}
      </aside>
      <div className="shell-body">
        <header className="topbar">
          <Button
            variant="secondary"
            className="mobile-menu"
            onClick={() => setMenu(true)}
            aria-label="Open navigation"
            aria-expanded={menu}
            aria-haspopup="dialog"
            aria-controls={drawerId}
          >
            <Icon name="menu" />
          </Button>
          <div className="shell-context">
            <div className="organization-control">{organizationControl}</div>
            <span className="shell-page-name">{pageName}</span>
          </div>
          <div className="top-actions">
            <Tutorial
              userId={userId}
              organizationId={organizationId}
              role={role}
            />
            <Button
              variant="secondary"
              className="search-trigger"
              onClick={(event) => openPalette(event.currentTarget)}
              aria-label="Search workspace commands"
            >
              <Icon name="search" size={18} />
              <span className="search-label">Go to a page…</span>
              <kbd>Ctrl K</kbd>
            </Button>
            <ThemeControl />
            <Button
              variant="secondary"
              aria-label="Open notifications"
              onClick={() => setNotifications(true)}
            >
              <Icon name="bell" />
            </Button>
            <a
              className="avatar"
              href="/account"
              aria-label={`Account for ${name}`}
            >
              {name.slice(0, 1).toUpperCase()}
            </a>
          </div>
        </header>
        <main
          ref={main}
          id="main-content"
          tabIndex={-1}
          className="workspace-content"
        >
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <a href="/">Workspace</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{pageName}</span>
          </nav>
          {children}
        </main>
      </div>
      <Modal
        open={menu}
        onClose={() => setMenu(false)}
        title="Navigation"
        id={drawerId}
        className="navigation-drawer"
        drawer
        dismissOnBackdrop
        trapFocus
      >
        {menu && (
          <>
            {organizationName && (
              <p className="sidebar-organization">{organizationName}</p>
            )}
            {navigation}
          </>
        )}
      </Modal>
      <Modal
        open={notifications}
        onClose={() => setNotifications(false)}
        title="Notifications"
        drawer
      >
        {notifications && <PersonalFeed transport={transport} notifications />}
      </Modal>
      <Modal
        open={palette}
        onClose={() => setPalette(false)}
        title="Workspace commands"
        closeOnEscape
        returnFocusTo={paletteOrigin}
      >
        <p className="muted">
          Search available pages, or find permitted projects, work, risks and
          assessments below.
        </p>
        <label className="field">
          Find a page
          <input
            data-autofocus="true"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                document
                  .querySelector<HTMLAnchorElement>(
                    "dialog[open] .command-results a",
                  )
                  ?.focus();
              }
            }}
          />
        </label>
        <nav
          className="command-results"
          aria-label="Available commands"
          onKeyDown={(e) => {
            const links = Array.from(e.currentTarget.querySelectorAll("a"));
            const index = links.indexOf(
              document.activeElement as HTMLAnchorElement,
            );
            if (["ArrowDown", "ArrowUp"].includes(e.key)) {
              e.preventDefault();
              links[
                (index + (e.key === "ArrowDown" ? 1 : -1) + links.length) %
                  links.length
              ]?.focus();
            }
          }}
        >
          {results.map((d) => (
            <a key={d.href} href={d.href} onClick={() => setPalette(false)}>
              {d.name}
              <span aria-hidden="true">↗</span>
            </a>
          ))}
        </nav>
        {results.length === 0 && <p>No available pages match your search.</p>}
        {palette && <RecordSearch transport={transport} />}
        <p className="muted">↑ ↓ to move · Enter to open · Esc to close</p>
      </Modal>
    </div>
  );
}

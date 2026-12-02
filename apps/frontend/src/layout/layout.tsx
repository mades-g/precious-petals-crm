import { useEffect, useRef, type ReactNode } from "react";
import { ChevronDownIcon } from "@radix-ui/react-icons";
import { Theme, Flex, Spinner, Button, DropdownMenu, Text } from "@radix-ui/themes";
import { useIsFetching } from "@tanstack/react-query";
import { Link, useLocation, useMatch } from "react-router";
import { useAuth } from "@/auth/hooks/use-auth";

import styles from "./worklist-layout.module.css";

const staffContentId = "staff-content";

const focusStaffContent = (content: HTMLDivElement | null) => {
  const main = content?.querySelector<HTMLElement>('main[tabindex="-1"]');
  (main ?? content)?.focus();
};

export default function Layout({ children }: { children: ReactNode }) {
  const isLoading = useIsFetching() > 0;
  const { logout, isAuthed, isAdmin, user } = useAuth();
  const { pathname } = useLocation();
  const isLogin = useMatch({ path: "/login", end: true });
  const isWorklist = useMatch({ path: "/", end: true });
  const isOrderDetail = useMatch({ path: "/order/:orderId", end: true });
  const isInvoicePreview = useMatch({ path: "/invoice-preview", end: true });
  const isMemberPasswords = useMatch({ path: "/admin/member-passwords", end: true });
  const isStaffWorkspace = Boolean(
    isAuthed && (isWorklist || isOrderDetail || isInvoicePreview || (isAdmin && isMemberPasswords)),
  );
  const contentRef = useRef<HTMLDivElement>(null);
  const previousPath = useRef(pathname);
  const accountMenuPath = useRef(pathname);

  useEffect(() => {
    if (previousPath.current !== pathname && isStaffWorkspace) {
      focusStaffContent(contentRef.current);
    }
    previousPath.current = pathname;
  }, [pathname, isStaffWorkspace]);

  if (isLogin) {
    return (
      <Theme accentColor="grass" grayColor="sand">
        <div className={styles.signInShell}>{children}</div>
      </Theme>
    );
  }

  if (isStaffWorkspace) {
    const name = typeof user?.name === "string" ? user.name.trim() : "";
    const accountName = name || "Studio account";
    const initials = accountName.split(/\s+/).slice(0, 2).map((name) => name[0]).join("");

    return (
      <Theme accentColor="grass" grayColor="sand">
        <div className={styles.shell}>
          <a
            className={styles.skipLink}
            href={`#${staffContentId}`}
            onClick={(event) => {
              event.preventDefault();
              focusStaffContent(contentRef.current);
            }}
          >
            Skip to main content
          </a>
          <header className={styles.header}>
            <div className={styles.headerContent}>
              <Link to="/" className={styles.wordmark} aria-label="Precious Petals orders">
                <span className={styles.brandMark} aria-hidden="true">✿</span>
                Precious Petals
              </Link>
              <DropdownMenu.Root onOpenChange={(open) => {
                if (open) accountMenuPath.current = pathname;
              }}>
                <DropdownMenu.Trigger>
                  <button type="button" className={styles.account} aria-label={`Account menu for ${accountName}`}>
                    <span className={styles.initials} aria-hidden="true">{initials}</span>
                    <span className={styles.accountName}>{accountName}</span>
                    <ChevronDownIcon aria-hidden="true" />
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Content
                  align="end"
                  onCloseAutoFocus={(event) => {
                    if (accountMenuPath.current === previousPath.current) return;
                    event.preventDefault();
                    focusStaffContent(contentRef.current);
                  }}
                >
                  {isAdmin && (
                    <DropdownMenu.Item asChild>
                      <Link to="/admin/member-passwords">Member passwords</Link>
                    </DropdownMenu.Item>
                  )}
                  <DropdownMenu.Item onSelect={() => void logout()}>Sign out</DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Root>
            </div>
          </header>
          <div
            className={styles.content}
            id={staffContentId}
            key={pathname}
            ref={contentRef}
            tabIndex={-1}
          >
            {children}
          </div>
        </div>
      </Theme>
    );
  }

  return (
    <Theme>
      <Flex direction="column" height="100vh" width="100vw" position="relative">
        {isAuthed && (
          <Flex
            height="60px"
            px="4"
            align="center"
            justify="between"
            style={{
              borderBottom: "1px solid var(--gray-5)",
              backgroundColor: "var(--gray-2)",
            }}
          >
            <Text size="4" weight="bold">
              Precious petals
            </Text>
            <Flex gap="3" justify="center" align="center">
              {isAdmin && (
                <Button asChild variant="soft">
                  <Link to="/admin/member-passwords">Member passwords</Link>
                </Button>
              )}
              <Text>Hello, {user?.name}</Text>
              <Button variant="solid" color="red" onClick={logout}>
                Logout
              </Button>
            </Flex>
          </Flex>
        )}
        <Flex flexGrow="1" style={{ overflow: "auto" }} px="4" py="4">
          {children}
        </Flex>
        {isLoading && (
          <Flex
            height="100%"
            width="100%"
            position="absolute"
            top="0"
            left="0"
            align="center"
            justify="center"
            style={{
              background: "rgba(255, 255, 255, 0.4)",
              backdropFilter: "blur(2px)",
            }}
          >
            <Spinner size="3" />
          </Flex>
        )}
      </Flex>
    </Theme>
  );
}

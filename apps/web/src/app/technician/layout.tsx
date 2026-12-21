import { Role } from "@fixflow/shared";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { type ReactNode, Suspense } from "react";

import { AreaSkeleton } from "@/features/auth/components/area-skeleton";
import { AreaUnavailablePage } from "@/features/auth/components/area-unavailable";
import { NoAccessPage } from "@/features/auth/components/no-access";
import { SessionKeepAlive } from "@/features/auth/components/session-keep-alive";
import { UserMenu } from "@/features/auth/components/user-menu";
import { DemoBanner } from "@/features/marketing/components/demo-banner";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { TechnicianShell } from "@/features/technician/components/technician-shell";
import { TECHNICIAN_PROFILE_PATH } from "@/features/technician/lib/jobs";
import { isServiceProblem } from "@/lib/api/errors";
import { currentPath } from "@/lib/auth/current-path";
import { loginUrl, roleHomePath } from "@/lib/auth/paths";
import { getSession, type SessionState } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/demo-mode";

export const metadata: Metadata = {
  title: { default: "My jobs", template: "%s · Technician · FixFlow" },
  robots: { index: false, follow: false },
};

export default function TechnicianLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<AreaSkeleton />}>
      <TechnicianGate>{children}</TechnicianGate>
    </Suspense>
  );
}

/**
 * Technician area (`/technician/*`, T28, D-120). A visitor with a stale session goes to sign-in, an
 * admin to their dashboard and a customer to their portal; a technician gets their jobs. The API
 * scopes every record to the signed-in technician, so this gate decides only what to render.
 */
async function TechnicianGate({ children }: { children: ReactNode }) {
  let session: SessionState;
  try {
    session = await getSession();
  } catch (error) {
    // The API did not answer (a cold start, an outage): say so, with a retry (T25).
    if (isServiceProblem(error)) {
      return (
        <AreaUnavailablePage
          retryHref={(await currentPath()) ?? roleHomePath(Role.TECHNICIAN)}
          requestId={error.requestId}
        />
      );
    }
    throw error;
  }

  if (session.status === "signed-out") {
    redirect(loginUrl(await currentPath()));
  }
  if (session.status === "no-access") {
    return <NoAccessPage />;
  }
  if (session.user.role !== Role.TECHNICIAN) {
    redirect(roleHomePath(session.user.role));
  }

  const { user } = session;
  return (
    <TechnicianShell
      homeHref={roleHomePath(user.role)}
      banner={isDemoMode() ? <DemoBanner /> : undefined}
      notifications={<NotificationBell />}
      userMenu={
        <UserMenu
          name={user.name}
          avatarUrl={user.avatarUrl}
          roleLabel="Technician"
          accountHref={TECHNICIAN_PROFILE_PATH}
        />
      }
    >
      <SessionKeepAlive />
      {children}
    </TechnicianShell>
  );
}

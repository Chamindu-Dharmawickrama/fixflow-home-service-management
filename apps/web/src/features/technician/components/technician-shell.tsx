import type { ReactNode } from "react";

import { PortalShell } from "@/components/layout/portal-shell";
import { NAVIGATION } from "@/config/navigation";

export interface TechnicianShellProps {
  homeHref?: string | undefined;
  notifications?: ReactNode;
  userMenu?: ReactNode;
  banner?: ReactNode;
  children: ReactNode;
}

/**
 * The technician area's frame (D-120): the calm top-bar layout the customer portal uses, with the
 * technician's own navigation. A technician comes to check today's visits on a phone between jobs,
 * so a single column of cards suits them better than the admin's sidebar.
 */
export function TechnicianShell({
  homeHref,
  notifications,
  userMenu,
  banner,
  children,
}: TechnicianShellProps) {
  return (
    <PortalShell
      navigation={NAVIGATION.technician}
      homeHref={homeHref}
      notifications={notifications}
      userMenu={userMenu}
      banner={banner}
    >
      {children}
    </PortalShell>
  );
}

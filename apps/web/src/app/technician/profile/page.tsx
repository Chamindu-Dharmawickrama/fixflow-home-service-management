import type { TechnicianProfileDto } from "@fixflow/shared";
import type { Metadata } from "next";
import { Suspense } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { PageHeader } from "@/components/ui/page-header";
import { SpecialtyTags } from "@/features/admin/components/specialty-tags";
import { PageSkeleton } from "@/features/auth/components/area-skeleton";
import { ChangePasswordForm } from "@/features/auth/components/change-password-form";
import { loadErrorState } from "@/features/catalogue/components/load-error";
import { TECHNICIAN_PROFILE_PATH } from "@/features/technician/lib/jobs";
import { serverApiGet } from "@/lib/api/server";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Profile" };

/**
 * Opted out of instant-navigation validation: the area layout redirects a request that has no
 * session, and the validator renders without one, so it is turned away before it reaches this page
 * and can never inspect it. The page still reads its data behind its own `<Suspense>` boundary.
 */
export const instant = false;

/**
 * The technician's own profile (T28, D-120): the details the business keeps for them, how they sign
 * in, their job counts, and a way to change the temporary password the business gave them. The
 * details are the business's to edit, so the page says whom to ask.
 */
export default function TechnicianProfilePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProfileContent />
    </Suspense>
  );
}

async function ProfileContent() {
  let profile: TechnicianProfileDto;
  let hasPassword: boolean;
  try {
    const [loaded, me] = await Promise.all([
      serverApiGet<TechnicianProfileDto>("/technician/profile"),
      getCurrentUser(),
    ]);
    if (me === null) {
      return null; // The layout has already redirected a visitor without a session.
    }
    profile = loaded;
    hasPassword = me.user.hasPassword;
  } catch (error) {
    return loadErrorState({
      error,
      title: "We couldn't load your profile",
      retryHref: TECHNICIAN_PROFILE_PATH,
    });
  }

  return (
    <>
      <PageHeader title="Your profile" description="Your details, your work and how you sign in." />

      <Card>
        <CardHeader>
          <CardTitle as="h2">Details</CardTitle>
          <CardDescription>
            The business keeps these. Ask the business to change anything that is wrong.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DescriptionList>
            <DescriptionItem term="Name">{profile.name}</DescriptionItem>
            <DescriptionItem term="Phone">
              {profile.phone ?? <span className="text-ink-secondary">Not added</span>}
            </DescriptionItem>
            <DescriptionItem term="Contact email">
              {profile.email === null ? (
                <span className="text-ink-secondary">Not added</span>
              ) : (
                <span className="break-all">{profile.email}</span>
              )}
            </DescriptionItem>
            <DescriptionItem term="Specialties">
              {profile.specialties.length === 0 ? (
                <span className="text-ink-secondary">None added</span>
              ) : (
                <SpecialtyTags tags={profile.specialties} />
              )}
            </DescriptionItem>
            <DescriptionItem term="New jobs">
              {profile.isActive
                ? "The business can book new jobs with you."
                : "The business is not booking new jobs with you at the moment."}
            </DescriptionItem>
          </DescriptionList>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2">Your work</CardTitle>
        </CardHeader>
        <CardContent>
          <DescriptionList>
            <DescriptionItem term="Assigned now">
              {profile.assignedJobCount === 1
                ? "1 job"
                : `${String(profile.assignedJobCount)} jobs`}
            </DescriptionItem>
            <DescriptionItem term="Completed">
              {profile.completedJobCount === 1
                ? "1 job"
                : `${String(profile.completedJobCount)} jobs`}
            </DescriptionItem>
          </DescriptionList>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2">Sign-in</CardTitle>
          <CardDescription>
            You sign in with {profile.signInEmail}. If the business gave you a temporary password,
            choose your own here. Changing it signs you out of your other devices.
          </CardDescription>
        </CardHeader>
        <div className="border-t border-border p-5 sm:p-6">
          <ChangePasswordForm hasPassword={hasPassword} />
        </div>
      </Card>
    </>
  );
}

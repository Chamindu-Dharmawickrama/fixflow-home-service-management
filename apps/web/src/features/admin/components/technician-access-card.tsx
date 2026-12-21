"use client";

import {
  type AdminTechnicianDto,
  type GrantTechnicianAccessBody,
  LIMITS,
  type SetTechnicianPasswordBody,
  TECHNICIAN_SIGN_IN_LABELS,
  TechnicianAction,
} from "@fixflow/shared";
import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound, LogIn, UserCheck, UserX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { FormAlert } from "@/components/forms/form-alert";
import { applyApiFieldErrors } from "@/components/forms/form-errors";
import { FormField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DateTimeText } from "@/components/ui/date-time-text";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { PasswordInput } from "@/features/auth/components/password-input";
import { apiFetch, describeApiError, isApiError } from "@/lib/api";

import { firstNameOf } from "../lib/technicians";

export interface TechnicianAccessCardProps {
  technician: AdminTechnicianDto;
  /** The business time zone (IANA), for the last sign-in. */
  timeZone: string;
}

const PASSWORD_HELP = `At least ${String(LIMITS.password.minLength)} characters. Give it to them in person or by phone; they can change it on their profile.`;

const passwordRule = z
  .string()
  .min(LIMITS.password.minLength, `Use at least ${String(LIMITS.password.minLength)} characters.`)
  .max(
    LIMITS.password.maxLength,
    `Use no more than ${String(LIMITS.password.maxLength)} characters.`,
  );

const grantSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter the email address they will sign in with.")
    .pipe(z.email("Enter a valid email address, like name@example.com.")),
  password: passwordRule,
});
const passwordSchema = z.object({ password: passwordRule });

type GrantValues = z.input<typeof grantSchema>;
type PasswordValues = z.input<typeof passwordSchema>;

/**
 * A technician's sign-in, on their page (D-120). The admin gives a technician sign-in access with
 * an email address and a temporary password, sets a new temporary password when one is forgotten,
 * and turns access off and on. The card lists only what the server allows (\`availableActions\`)
 * and says what each step means for the technician and their jobs. Nothing is announced as done
 * until the server has said so; a password is never shown back.
 */
export function TechnicianAccessCard({ technician, timeZone }: TechnicianAccessCardProps) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"grant" | "password" | null>(null);
  const [confirmingDisable, setConfirmingDisable] = useState(false);
  const [enabling, setEnabling] = useState(false);
  const can = (action: TechnicianAction) => technician.availableActions.includes(action);
  const first = firstNameOf(technician.name);
  const { access } = technician;

  const disable = async () => {
    try {
      await apiFetch<AdminTechnicianDto>(`/admin/technicians/${technician.id}/access/disable`, {
        method: "POST",
      });
    } catch (caught) {
      if (isApiError(caught) && caught.status === 404) router.refresh();
      throw new Error(describeApiError(caught));
    }
    toast.success(`${first} can no longer sign in`, {
      description: "They were signed out everywhere. Their jobs stay assigned to them.",
    });
    router.refresh();
  };

  const enable = async () => {
    setEnabling(true);
    try {
      await apiFetch<AdminTechnicianDto>(`/admin/technicians/${technician.id}/access/enable`, {
        method: "POST",
      });
      toast.success(`${first} can sign in again`);
      router.refresh();
    } catch (caught) {
      toast.error("We couldn't turn their sign-in back on", {
        description: describeApiError(caught),
      });
    } finally {
      setEnabling(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2">Sign-in</CardTitle>
        <CardDescription className="[overflow-wrap:anywhere]">
          With sign-in access {first} sees the jobs you give them, starts and completes them, and
          reports progress and issues. Only technicians who can sign in can be given jobs.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {access === null ? (
          <p className="text-sm text-ink-secondary [overflow-wrap:anywhere]">
            {first} has no sign-in yet, so they cannot be given jobs.
          </p>
        ) : (
          <DescriptionList>
            <DescriptionItem term="Status">
              {TECHNICIAN_SIGN_IN_LABELS[technician.signIn]}
            </DescriptionItem>
            <DescriptionItem term="Signs in with">
              <span className="[overflow-wrap:anywhere]">{access.email}</span>
            </DescriptionItem>
            <DescriptionItem term="Last sign-in">
              {access.lastSignInAt === null ? (
                <span className="text-ink-secondary">Never</span>
              ) : (
                <DateTimeText value={access.lastSignInAt} timeZone={timeZone} />
              )}
            </DescriptionItem>
          </DescriptionList>
        )}

        <div className="flex flex-wrap gap-3">
          {can(TechnicianAction.GRANT_ACCESS) ? (
            <Button onClick={() => setDialog("grant")}>
              <LogIn aria-hidden="true" />
              Give sign-in access
            </Button>
          ) : null}
          {can(TechnicianAction.SET_PASSWORD) ? (
            <Button variant="outline" onClick={() => setDialog("password")}>
              <KeyRound aria-hidden="true" />
              Set a new password
            </Button>
          ) : null}
          {can(TechnicianAction.DISABLE_ACCESS) ? (
            <Button variant="outline" onClick={() => setConfirmingDisable(true)}>
              <UserX aria-hidden="true" />
              Turn off sign-in
            </Button>
          ) : null}
          {can(TechnicianAction.ENABLE_ACCESS) ? (
            <Button
              variant="outline"
              loading={enabling}
              loadingText="Turning sign-in on…"
              onClick={() => {
                void enable();
              }}
            >
              <UserCheck aria-hidden="true" />
              Turn sign-in back on
            </Button>
          ) : null}
        </div>
      </CardContent>

      <AccessDialog
        mode={dialog}
        technician={technician}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        onSaved={() => {
          setDialog(null);
          router.refresh();
        }}
      />

      <ConfirmDialog
        open={confirmingDisable}
        onOpenChange={setConfirmingDisable}
        title={`Turn off sign-in for ${technician.name}?`}
        consequence={
          <div className="flex flex-col gap-2">
            <p>
              {first} is signed out everywhere and cannot sign in until you turn it back on. Their
              jobs stay assigned to them, but nobody can start or complete those jobs meanwhile:
              reschedule them with someone else if the work cannot wait.
            </p>
            <p>They are not offered for new jobs while their sign-in is off.</p>
          </div>
        }
        confirmLabel="Turn off sign-in"
        destructive
        onConfirm={disable}
      />
    </Card>
  );
}

function AccessDialog({
  mode,
  technician,
  onOpenChange,
  onSaved,
}: {
  mode: "grant" | "password" | null;
  technician: AdminTechnicianDto;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  // A save in flight cannot be dismissed: Escape, a click outside and the close button all wait.
  const [pending, setPending] = useState(false);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const open = mode !== null;
  // The content is unmounted when the dialog closes, so focus is handed back here.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) {
      returnFocusRef.current?.focus({ preventScroll: true });
    }
    wasOpen.current = open;
  }, [open]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && pending) return;
        onOpenChange(next);
      }}
    >
      {mode === "grant" ? (
        <GrantContent
          technician={technician}
          onPendingChange={setPending}
          returnFocusRef={returnFocusRef}
          onSaved={onSaved}
        />
      ) : null}
      {mode === "password" ? (
        <PasswordContent
          technician={technician}
          onPendingChange={setPending}
          returnFocusRef={returnFocusRef}
          onSaved={onSaved}
        />
      ) : null}
    </Dialog>
  );
}

interface ContentProps {
  technician: AdminTechnicianDto;
  onPendingChange: (pending: boolean) => void;
  returnFocusRef: { current: HTMLElement | null };
  onSaved: () => void;
}

function rememberFocus(returnFocusRef: { current: HTMLElement | null }) {
  returnFocusRef.current =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
}

function GrantContent({ technician, onPendingChange, returnFocusRef, onSaved }: ContentProps) {
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<GrantValues>({
    resolver: zodResolver(grantSchema),
    defaultValues: { email: technician.email ?? "", password: "" },
    mode: "onTouched",
    shouldFocusError: true,
  });
  const { isSubmitting } = form.formState;
  const first = firstNameOf(technician.name);

  const submit = form.handleSubmit(async (values) => {
    setFormError(null);
    onPendingChange(true);
    const body: GrantTechnicianAccessBody = {
      email: values.email.trim(),
      password: values.password,
    };
    try {
      await apiFetch<AdminTechnicianDto>(`/admin/technicians/${technician.id}/access`, {
        method: "POST",
        body,
      });
      toast.success(`${first} can now sign in`, {
        description: `Give them their email address and the temporary password. They sign in on the usual sign-in page.`,
      });
      onSaved();
    } catch (caught) {
      if (isApiError(caught) && caught.fieldErrors !== undefined) {
        applyApiFieldErrors(form.setError, caught.fieldErrors);
      } else {
        setFormError(describeApiError(caught));
      }
    } finally {
      onPendingChange(false);
    }
  });

  return (
    <DialogContent
      hideCloseButton={isSubmitting}
      onOpenAutoFocus={() => rememberFocus(returnFocusRef)}
    >
      <DialogHeader>
        <DialogTitle className="break-words">Give {technician.name} sign-in access</DialogTitle>
        <DialogDescription className="break-words">
          {first} will sign in with this email address and password, then see the jobs you give
          them. Nobody else can sign in as a technician.
        </DialogDescription>
      </DialogHeader>
      <form
        noValidate
        onSubmit={(event) => {
          void submit(event);
        }}
        className="flex flex-col gap-4"
      >
        {formError !== null ? <FormAlert tone="error">{formError}</FormAlert> : null}
        <FormField control={form.control} name="email" label="Sign-in email" required>
          {(field) => (
            <Input
              {...field}
              type="email"
              autoComplete="off"
              maxLength={LIMITS.email.maxLength}
              disabled={isSubmitting}
            />
          )}
        </FormField>
        <FormField
          control={form.control}
          name="password"
          label="Temporary password"
          description={PASSWORD_HELP}
          required
        >
          {(field) => (
            <PasswordInput
              {...field}
              autoComplete="new-password"
              maxLength={LIMITS.password.maxLength}
              disabled={isSubmitting}
            />
          )}
        </FormField>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline" disabled={isSubmitting}>
              Cancel
            </Button>
          </DialogClose>
          <Button type="submit" loading={isSubmitting} loadingText="Giving access…">
            Give access
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

function PasswordContent({ technician, onPendingChange, returnFocusRef, onSaved }: ContentProps) {
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { password: "" },
    mode: "onTouched",
    shouldFocusError: true,
  });
  const { isSubmitting } = form.formState;
  const first = firstNameOf(technician.name);

  const submit = form.handleSubmit(async (values) => {
    setFormError(null);
    onPendingChange(true);
    const body: SetTechnicianPasswordBody = { password: values.password };
    try {
      await apiFetch<AdminTechnicianDto>(`/admin/technicians/${technician.id}/access/password`, {
        method: "POST",
        body,
      });
      toast.success(`${first} has a new temporary password`, {
        description: "They were signed out everywhere. Give them the new password.",
      });
      onSaved();
    } catch (caught) {
      if (isApiError(caught) && caught.fieldErrors !== undefined) {
        applyApiFieldErrors(form.setError, caught.fieldErrors);
      } else {
        setFormError(describeApiError(caught));
      }
    } finally {
      onPendingChange(false);
    }
  });

  return (
    <DialogContent
      hideCloseButton={isSubmitting}
      onOpenAutoFocus={() => rememberFocus(returnFocusRef)}
    >
      <DialogHeader>
        <DialogTitle className="break-words">New password for {technician.name}</DialogTitle>
        <DialogDescription className="break-words">
          {first}&apos;s old password stops working and they are signed out on every device.
        </DialogDescription>
      </DialogHeader>
      <form
        noValidate
        onSubmit={(event) => {
          void submit(event);
        }}
        className="flex flex-col gap-4"
      >
        {formError !== null ? <FormAlert tone="error">{formError}</FormAlert> : null}
        <FormField
          control={form.control}
          name="password"
          label="Temporary password"
          description={PASSWORD_HELP}
          required
        >
          {(field) => (
            <PasswordInput
              {...field}
              autoComplete="new-password"
              maxLength={LIMITS.password.maxLength}
              disabled={isSubmitting}
            />
          )}
        </FormField>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline" disabled={isSubmitting}>
              Cancel
            </Button>
          </DialogClose>
          <Button type="submit" loading={isSubmitting} loadingText="Saving the password…">
            Set password
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

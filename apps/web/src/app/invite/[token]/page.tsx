import { getInvitationForToken } from "@svp/db";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EntrySheet } from "@/components/shell/entry-sheet";
import { buttonVariants } from "@/components/ui/button";
import { capitalize, maskEmail } from "@/lib/format";
import { getDb } from "@/server/db";
import { getSession } from "@/server/session";
import { AcceptForm } from "./accept-form";
import { inviteErrorMessage } from "./messages";

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const UNUSABLE_TITLES = { invalid_invite: "Invite link not valid", invite_expired: "Invite expired", invite_used: "Invite already used" } as const;

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const session = await getSession();
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`);

  const invite = TOKEN.test(token) ? await getInvitationForToken(getDb(), token) : null;
  if (!invite || invite.status !== "valid") {
    const code = !invite ? "invalid_invite" : invite.status === "expired" ? "invite_expired" : "invite_used";
    return (
      <EntrySheet title={UNUSABLE_TITLES[code]} lede={inviteErrorMessage(code)}>
        <Link href="/app" className={buttonVariants({ intent: "secondary", size: "lg", className: "w-full" })}>Go to the app</Link>
      </EntrySheet>
    );
  }

  // Don't reveal the workspace to a different signed-in account; show only a masked address.
  if (invite.email !== (session.email ?? "").toLowerCase()) {
    return (
      <EntrySheet
        title="Wrong account"
        lede={`This invite is for ${maskEmail(invite.email)}. You're signed in as ${session.email ?? "another account"}.`}
        footnote="Sign out, open the invite link again, and sign in with the invited address."
      >
        <form action="/auth/sign-out" method="post">
          <button type="submit" className={buttonVariants({ size: "lg", className: "w-full" })}>Sign out</button>
        </form>
      </EntrySheet>
    );
  }

  return (
    <EntrySheet
      title={`Join ${invite.workspaceName}`}
      lede={`You've been invited as ${capitalize(invite.role)}.`}
      footnote="You can belong to several workspaces and switch between them."
    >
      <AcceptForm token={token} />
    </EntrySheet>
  );
}

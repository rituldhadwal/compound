import { auth, clerkClient } from "@clerk/nextjs/server";
import { AppShell } from "@/components/AppShell";
import type { PortalState } from "@/lib/sarvam";

export const dynamic = "force-dynamic";

export default async function CompoundPage() {
  let initialSignedIn = false;
  let initialPortal: PortalState | null = null;
  let initialFirstName: string | null = null;

  try {
    const { userId } = await auth();
    if (userId) {
      initialSignedIn = true;
      const client = await clerkClient();
      const user = await client.users.getUser(userId);
      initialFirstName = user.firstName;
      const stored = (user.publicMetadata as { compound?: PortalState } | undefined)?.compound;
      if (stored?.onboarded) {
        initialPortal = stored;
      }
    }
  } catch {
    initialSignedIn = false;
  }

  return (
    <AppShell
      initialSignedIn={initialSignedIn}
      initialPortal={initialPortal}
      initialFirstName={initialFirstName}
    />
  );
}

"use client";

import { useEffect, useState } from "react";
import { GoogleOneTap, useUser } from "@clerk/nextjs";
import { LandingView } from "@/components/LandingView";
import { OnboardingFlow } from "@/components/OnboardingFlow";
import { PortalView } from "@/components/PortalView";
import type { PortalState } from "@/lib/sarvam";

interface AppShellProps {
  initialSignedIn: boolean;
  initialPortal: PortalState | null;
  initialFirstName: string | null;
}

export function AppShell({
  initialSignedIn,
  initialPortal,
  initialFirstName,
}: AppShellProps) {
  const { user, isLoaded } = useUser();
  const [portal, setPortal] = useState<PortalState | null>(initialPortal);
  const [checkingClientPortal, setCheckingClientPortal] = useState(false);

  const signedIn = isLoaded ? Boolean(user) : initialSignedIn;
  const activeFirstName = user?.firstName ?? initialFirstName;

  // If user signed in client-side after SSR (e.g. Google One-Tap), fetch real portal state
  useEffect(() => {
    if (!isLoaded) return;
    if (!user?.id) {
      setPortal(null);
      setCheckingClientPortal(false);
      return;
    }
    if (initialSignedIn && portal) return;

    let cancelled = false;
    setCheckingClientPortal(true);

    const fetchPortal = async () => {
      try {
        const res = await fetch("/api/portal", { cache: "no-store" });
        if (res.ok) {
          const json = (await res.json()) as { portal?: PortalState | null };
          if (!cancelled) setPortal(json.portal ?? null);
          return;
        }
      } catch {
        // Fallback to Clerk publicMetadata if fetch fails transiently
      }
      const metaPortal = (
        user.publicMetadata as { compound?: PortalState } | undefined
      )?.compound;
      if (!cancelled) setPortal(metaPortal?.onboarded ? metaPortal : null);
    };

    fetchPortal().finally(() => {
      if (!cancelled) setCheckingClientPortal(false);
    });

    return () => {
      cancelled = true;
    };
  }, [isLoaded, user?.id, user?.publicMetadata, initialSignedIn, portal]);

  if (!signedIn) {
    return (
      <>
        <GoogleOneTap signInForceRedirectUrl="/" signUpForceRedirectUrl="/" />
        <LandingView />
      </>
    );
  }

  if (checkingClientPortal) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center px-5 bg-[var(--bg-black)] text-center space-y-3">
        <div className="h-7 w-7 rounded-full border-2 border-white/15 border-t-[var(--lime-safe)] animate-spin" />
        <p className="text-xs text-[var(--ink-muted)] tracking-wide">
          Loading your Compound account...
        </p>
      </main>
    );
  }

  if (!portal || !portal.onboarded) {
    return (
      <OnboardingFlow
        firstName={activeFirstName}
        onComplete={(created) => setPortal(created)}
      />
    );
  }

  return (
    <PortalView
      portal={portal}
      onPortalUpdate={(next) => setPortal(next)}
      onResetRequested={() => setPortal(null)}
    />
  );
}

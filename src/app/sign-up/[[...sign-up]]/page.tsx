import Link from "next/link";
import { GoogleOneTap, SignUp } from "@clerk/nextjs";

export default function SignUpPage() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-5 py-10 bg-[var(--bg-black)]">
      <div className="w-full max-w-md flex items-center justify-between mb-6">
        <Link
          href="/"
          className="text-lg font-semibold tracking-tight text-[var(--ink)] no-underline"
        >
          Compound
        </Link>
        <Link
          href="/"
          className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] no-underline"
        >
          Back to app
        </Link>
      </div>
      <GoogleOneTap signInForceRedirectUrl="/" signUpForceRedirectUrl="/" />
      <SignUp />
    </main>
  );
}

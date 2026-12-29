import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";

export const metadata: Metadata = {
  title: "Compound — Missed today?",
  description:
    "Resolutions don't die from laziness — they die on the first missed day. We'll shrink the day instead of cancelling it.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <ClerkProvider
          signInUrl="/sign-in"
          signUpUrl="/sign-up"
          signInFallbackRedirectUrl="/"
          signUpFallbackRedirectUrl="/"
          localization={{
            signIn: {
              start: {
                title: "Sign in to Compound",
                titleCombined: "Sign in to Compound",
              },
            },
            signUp: {
              start: {
                title: "Create your Compound account",
                titleCombined: "Create your Compound account",
              },
            },
          }}
          appearance={{
            variables: {
              colorPrimary: "#C4FA4F",
              colorPrimaryForeground: "#09090B",
              colorBackground: "#111114",
              colorInput: "#18181D",
              colorInputForeground: "#FAFAFA",
              colorForeground: "#FAFAFA",
              colorMutedForeground: "#84848E",
              colorBorder: "rgba(255, 255, 255, 0.12)",
            },
            elements: {
              card: {
                border: "1px solid rgba(255, 255, 255, 0.1)",
              },
              socialButtonsBlockButton: {
                backgroundColor: "#FAFAFA",
                color: "#09090B",
                borderColor: "#FAFAFA",
              },
              socialButtonsBlockButtonText: {
                color: "#09090B",
                fontWeight: "600",
              },
            },
          }}
        >
          {children}
        </ClerkProvider>
      </body>
    </html>
  );
}

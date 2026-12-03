import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AuthSplit } from "@/components/auth/auth-split";
import { SignInForm } from "@/components/auth/sign-in-form";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { safeRedirectPath } from "@/lib/safe-redirect";

// Reasons the Google callback sends people back here (see GoogleController::callback).
const OAUTH_ERRORS: Record<string, string> = {
  google: "Google sign-in didn't complete. Please try again.",
  google_no_email: "Your Google account didn't share an email address, so we couldn't sign you in.",
  suspended: "This account has been suspended. Contact support if you think this is a mistake.",
};

export function SignIn() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const next = safeRedirectPath(params.get("next") ?? undefined);
  // Keep the option visible if the config probe is blocked by hosting CORS;
  // the OAuth endpoint itself is the source of truth when the user clicks it.
  const [google, setGoogle] = useState(true);
  const oauthError = OAUTH_ERRORS[params.get("error") ?? ""] ?? null;

  useEffect(() => {
    api.get<{ google: boolean }>("/auth/config").then((c) => setGoogle(c.google)).catch(() => {});
  }, []);
  useEffect(() => {
    if (!loading && user) navigate(next, { replace: true });
  }, [loading, user, next, navigate]);

  return (
    <AuthSplit
      title="Sign In"
      subtitle="Welcome back to PryntKit. Pick up where you left off."
      switchText="New here?"
      switchLabel="Create an account"
      switchTo={`/sign-up?next=${encodeURIComponent(next)}`}
      panelHeading="Welcome back!"
      panelMessage="Your saved designs are right where you left them."
    >
      {oauthError && (
        <p role="alert" className="mb-6 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{oauthError}</p>
      )}
      <SignInForm next={next} google={google} />
    </AuthSplit>
  );
}

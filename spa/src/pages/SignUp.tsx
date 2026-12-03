import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AuthSplit } from "@/components/auth/auth-split";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { safeRedirectPath } from "@/lib/safe-redirect";

export function SignUp() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const raw = params.get("next") ?? undefined;
  const next = raw ? safeRedirectPath(raw) : undefined;
  // Keep Google sign-up visible if the config probe is blocked by hosting CORS.
  const [google, setGoogle] = useState(true);

  useEffect(() => {
    api.get<{ google: boolean }>("/auth/config").then((c) => setGoogle(c.google)).catch(() => {});
  }, []);
  useEffect(() => {
    if (!loading && user) navigate(next ?? "/dashboard", { replace: true });
  }, [loading, user, next, navigate]);

  return (
    <AuthSplit
      title="Sign Up"
      subtitle="Create ready-made designs, made yours in minutes."
      switchText="Already a member?"
      switchLabel="Sign in"
      switchTo={next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in"}
    >
      <SignUpForm next={next} google={google} />
    </AuthSplit>
  );
}

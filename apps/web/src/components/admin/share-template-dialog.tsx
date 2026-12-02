"use client";

import { Button } from "@pryntkit/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@pryntkit/ui/components/dialog";
import { Input } from "@pryntkit/ui/components/input";
import { cn } from "@pryntkit/ui/lib/utils";
import { Check, Copy, Loader2, UserPlus, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

interface Share {
  id: string;
  email: string;
  permission: "VIEW" | "USE";
  expiresAt: string | null;
  createdAt: string;
  invitedBy: string | null;
  status: "active" | "revoked" | "expired";
}

const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" });

/** Invite people by email to a private template, see who has access, revoke and copy the link. */
export function ShareTemplateDialog({ templateId, slug, title, isPrivate }: { templateId: string; slug: string; title: string; isPrivate: boolean }) {
  const [open, setOpen] = useState(false);
  const [shares, setShares] = useState<Share[] | null>(null);
  const [email, setEmail] = useState("");
  const [permission, setPermission] = useState<"VIEW" | "USE">("USE");
  const [expires, setExpires] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const link = typeof window !== "undefined" ? `${window.location.origin}/shared/${slug}` : `/shared/${slug}`;

  const load = useCallback(async () => {
    try {
      setShares((await apiFetch<{ data: Share[] }>(`/admin/templates/${templateId}/shares`)).data);
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    }
  }, [templateId]);

  useEffect(() => {
    if (open && isPrivate) void load();
  }, [open, isPrivate, load]);

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setNotice({ kind: "error", text: "Enter a valid email address." });
    setBusy(true);
    try {
      const res = await apiFetch<{ emailSent: boolean }>(`/admin/templates/${templateId}/shares`, {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), permission, expiresAt: expires ? new Date(`${expires}T23:59:59+03:00`).toISOString() : null }),
      });
      setNotice({
        kind: "ok",
        text: res.emailSent ? `Invitation sent to ${email.trim()}.` : `Access granted, but the email couldn't be sent. Copy the link and send it yourself.`,
      });
      setEmail("");
      setExpires("");
      await load();
    } catch (err) {
      setNotice({ kind: "error", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setNotice(null);
    try {
      await apiFetch(`/admin/templates/${templateId}/shares/${id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="secondary">
          Share
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Share “{title}”</DialogTitle>
          <DialogDescription>
            {isPrivate
              ? "Invite people by email. They sign in with that address to open it. Premium pricing still applies."
              : "Only private templates can be shared by invitation. Edit the template and turn on “Private (invite only)” first."}
          </DialogDescription>
        </DialogHeader>

        {isPrivate && (
          <div className="grid gap-5">
            <form onSubmit={invite} className="grid gap-3 rounded-2xl border bg-surface/60 p-4">
              <Input type="email" placeholder="client@example.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email to invite" />
              <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                <div className="flex rounded-full border bg-white p-1" role="radiogroup" aria-label="Permission">
                  {(["USE", "VIEW"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      role="radio"
                      aria-checked={permission === p}
                      onClick={() => setPermission(p)}
                      className={cn("h-8 flex-1 rounded-full px-3 text-xs font-medium transition-colors", permission === p ? "bg-primary text-primary-foreground" : "hover:text-primary")}
                    >
                      {p === "USE" ? "View & use" : "View only"}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  Expires
                  <Input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} className="h-10 w-40" aria-label="Expiry date (optional)" />
                </label>
              </div>
              <Button type="submit" loading={busy}>
                <UserPlus /> Send invitation
              </Button>
            </form>

            {notice && <p className={cn("text-sm", notice.kind === "ok" ? "text-success" : "text-destructive")}>{notice.text}</p>}

            <div className="flex items-center gap-2 rounded-full border bg-white py-1 pr-1 pl-4 text-xs">
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{link}</span>
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  await navigator.clipboard.writeText(link);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy link"}
              </Button>
            </div>

            <div className="grid gap-2">
              <p className="text-xs font-medium tracking-[0.15em] text-muted-foreground uppercase">People with access</p>
              {shares === null ? (
                <Loader2 className="size-4 animate-spin text-muted-foreground" />
              ) : shares.length === 0 ? (
                <p className="text-sm text-muted-foreground">No one has been invited yet.</p>
              ) : (
                <ul className="grid max-h-64 gap-1 overflow-y-auto">
                  {shares.map((s) => (
                    <li key={s.id} className={cn("flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm", s.status !== "active" && "opacity-60")}>
                      <div className="min-w-0">
                        <p className="truncate font-medium">{s.email}</p>
                        <p className="text-xs text-muted-foreground">
                          {s.permission === "USE" ? "View & use" : "View only"}
                          {s.expiresAt && ` · until ${dateFormat.format(new Date(s.expiresAt))}`}
                          {s.status !== "active" && ` · ${s.status}`}
                        </p>
                      </div>
                      {s.status === "active" && (
                        <Button size="sm" variant="ghost" onClick={() => revoke(s.id)} aria-label={`Revoke access for ${s.email}`}>
                          <X /> Revoke
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

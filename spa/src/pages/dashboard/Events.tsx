import { Badge } from "@pryntkit/ui/components/primitives";
import { Button } from "@pryntkit/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@pryntkit/ui/components/dialog";
import { Input, Textarea } from "@pryntkit/ui/components/input";
import { Label } from "@pryntkit/ui/components/primitives";
import { Check, Copy, Share2, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface Campaign {
  id: string;
  slug: string;
  title: string;
  status: string;
  accessMode: string;
  invitedEmails: string[];
  capacity: number | null;
  used: number;
  participants: number;
  shareUrl: string;
  embedUrl: string;
}

interface UsableTemplate {
  id: string;
  title: string;
}

const MODE: Record<string, string> = {
  LINK: "Anyone with the link",
  INVITE: "Invited emails only",
};

export function DashboardEvents() {
  const { user } = useAuth();
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [templates, setTemplates] = useState<UsableTemplate[]>([]);
  const [creating, setCreating] = useState(false);
  const [sharing, setSharing] = useState<Campaign | null>(null);
  const [participants, setParticipants] = useState<{ campaign: Campaign; list: any[] } | null>(null);

  const load = useCallback(() => {
    api.get<Campaign[]>("/organizer/campaigns").then(setCampaigns).catch(() => setCampaigns([]));
  }, []);

  useEffect(() => {
    load();
    api.get<UsableTemplate[]>("/organizer/usable-templates").then(setTemplates).catch(() => {});
  }, [load]);

  if (user && user.accountType !== "creator" && !user.isStaff) {
    return (
      <div className="mx-auto grid max-w-lg justify-items-center gap-4 rounded-[1.75rem] border bg-surface/60 px-6 py-12 text-center">
        <h1 className="text-2xl font-medium tracking-tight">Event tools are for creator accounts</h1>
        <p className="text-sm text-muted-foreground">Run a poster campaign for your event — share a link and attendees make their own poster.</p>
        <Button asChild>
          <Link to="/dashboard/settings">Switch to a creator account</Link>
        </Button>
      </div>
    );
  }

  async function setStatus(c: Campaign, status: string) {
    await api.patch(`/organizer/campaigns/${c.id}`, { status });
    load();
  }
  async function openParticipants(c: Campaign) {
    setParticipants({ campaign: c, list: await api.get(`/organizer/campaigns/${c.id}/participants`) });
  }

  return (
    <>
      <PageHeading title="Event posters" description="Let attendees create “I will be attending” posters from your template — for everyone with a link, or only for invited emails.">
        <Button onClick={() => setCreating(true)}>New campaign</Button>
      </PageHeading>

      {campaigns === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : campaigns.length === 0 ? (
        <EmptyState title="No campaigns yet" body="Create a campaign from one of our templates, then share its link with your attendees." />
      ) : (
        <ul className="divide-y border-y">
          {campaigns.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-4 py-4">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{c.title}</p>
                <p className="text-xs text-muted-foreground">
                  {MODE[c.accessMode] ?? c.accessMode}
                  {c.accessMode === "INVITE" && ` (${c.invitedEmails.length})`} · {c.participants} made ·{" "}
                  {c.capacity === null ? "unlimited" : `${c.used}/${c.capacity}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => setSharing(c)}>
                  <Share2 className="size-3.5" /> Share
                </Button>
                {c.status !== "ACTIVE" && (
                  <Button size="sm" onClick={() => setStatus(c, "ACTIVE")}>
                    Activate link
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => openParticipants(c)}>
                  <Users className="size-3.5" /> Participants
                </Button>
                {c.status === "ACTIVE" && (
                  <Button size="sm" variant="secondary" onClick={() => setStatus(c, "PAUSED")}>
                    Pause
                  </Button>
                )}
                <Badge variant={c.status === "ACTIVE" ? "success" : "secondary"}>{c.status.toLowerCase()}</Badge>
              </div>
            </li>
          ))}
        </ul>
      )}

      {creating && (
        <CreateCampaign
          templates={templates}
          onClose={() => setCreating(false)}
          onDone={(c) => {
            setCreating(false);
            load();
            setSharing(c);
          }}
        />
      )}
      {sharing && <ShareDialog campaign={sharing} onClose={() => setSharing(null)} />}
      {participants && (
        <Dialog open onOpenChange={(o) => !o && setParticipants(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Participants — {participants.campaign.title}</DialogTitle>
            </DialogHeader>
            {participants.list.length === 0 ? (
              <p className="text-sm text-muted-foreground">No participants yet.</p>
            ) : (
              <div className="grid max-h-80 gap-1 overflow-y-auto text-sm">
                {participants.list.map((p) => (
                  <div key={p.id} className="flex justify-between border-b py-1.5">
                    <span>
                      {p.name ?? "Anonymous"} {p.email ? `· ${p.email}` : ""}
                    </span>
                    <span className="text-xs text-muted-foreground">{p.status}</span>
                  </div>
                ))}
              </div>
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex gap-2">
        <Input readOnly value={value} className="flex-1 text-xs" onFocus={(e) => e.target.select()} />
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            navigator.clipboard?.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

function ShareDialog({ campaign, onClose }: { campaign: Campaign; onClose: () => void }) {
  const origin = window.location.origin;
  const link = origin + campaign.shareUrl;
  const embed = `<iframe src="${origin + campaign.embedUrl}" width="100%" height="720" style="border:0;border-radius:16px" title="${campaign.title}"></iframe>`;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share this event</DialogTitle>
          <DialogDescription>
            Access: {campaign.accessMode === "INVITE" ? "invited emails only." : "anyone with the link can create and edit their poster."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          {campaign.status !== "ACTIVE" && (
            <p className="rounded-md bg-surface px-3 py-2 text-xs text-foreground/80">
              Heads up: this campaign is <b>{campaign.status.toLowerCase()}</b>. Activate it so the link works for attendees.
            </p>
          )}
          <CopyRow label="Share link" value={link} />
          <CopyRow label="Embed on your website" value={embed} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CreateCampaign({ templates, onClose, onDone }: { templates: UsableTemplate[]; onClose: () => void; onDone: (c: Campaign) => void }) {
  const [form, setForm] = useState({ template_id: templates[0]?.id ?? "", title: "", description: "", capacity: "", access_mode: "LINK", emails: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        template_id: form.template_id,
        title: form.title,
        description: form.description,
        capacity: form.capacity ? Number(form.capacity) : null,
        access_mode: form.access_mode,
      };
      if (form.access_mode === "INVITE") body.invited_emails = form.emails.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
      const c = await api.post<Campaign>("/organizer/campaigns", body);
      onDone(c);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't create the campaign.");
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New event campaign</DialogTitle>
          <DialogDescription>Pick a published template and choose who can make a poster.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="campaign-template">Template</Label>
            <select
              id="campaign-template"
              value={form.template_id}
              onChange={(e) => setForm({ ...form, template_id: e.target.value })}
              className="h-10 rounded-md bg-secondary px-3 text-sm"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="campaign-title">Event title</Label>
            <Input id="campaign-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="campaign-description">Description</Label>
            <Input id="campaign-description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>

          <div className="grid gap-2">
            <Label>Who can make a poster?</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                ["LINK", "Anyone with the link", "Open to everyone you share it with"],
                ["INVITE", "Invited emails only", "Only people you list below"],
              ].map(([val, title, body]) => (
                <button
                  type="button"
                  key={val}
                  onClick={() => setForm({ ...form, access_mode: val })}
                  className={`grid content-start gap-1 rounded-2xl border p-3 text-left transition-colors ${form.access_mode === val ? "border-primary bg-secondary/70" : "hover:border-primary/40"}`}
                >
                  <span className="text-sm font-medium">{title}</span>
                  <span className="text-xs text-muted-foreground">{body}</span>
                </button>
              ))}
            </div>
          </div>
          {form.access_mode === "INVITE" && (
            <div className="grid gap-2">
              <Label htmlFor="campaign-emails">Invited emails (one per line or comma-separated)</Label>
              <Textarea id="campaign-emails" rows={3} value={form.emails} onChange={(e) => setForm({ ...form, emails: e.target.value })} placeholder="guest@example.com" />
            </div>
          )}
          <div className="grid gap-2">
            <Label htmlFor="campaign-capacity">Capacity (blank = unlimited)</Label>
            <Input id="campaign-capacity" type="number" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="secondary">
              Cancel
            </Button>
          </DialogClose>
          <Button onClick={create} loading={busy} disabled={!form.template_id || !form.title.trim()}>
            Create &amp; get link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

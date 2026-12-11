import { Alert, AlertDescription } from "@pryntkit/ui/components/alert";
import { Button } from "@pryntkit/ui/components/button";
import { Input, Textarea } from "@pryntkit/ui/components/input";
import { Label } from "@pryntkit/ui/components/primitives";
import { ImagePlus, LifeBuoy, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { PageHeading } from "@/components/dashboard/empty-state";
import { ApiError, apiUpload } from "@/lib/api";
import { prepareImageUpload } from "@/lib/image-upload";

type MessageType = "ENQUIRY" | "REQUEST" | "COMPLAINT";

export function Support() {
  const [type, setType] = useState<MessageType>("ENQUIRY");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [emailSent, setEmailSent] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!attachment) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(attachment);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [attachment]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const data = new FormData();
    data.append("type", type);
    data.append("subject", subject.trim());
    data.append("message", message.trim());
    if (attachment) data.append("attachment", attachment);

    try {
      const result = await apiUpload<{ ok: boolean; emailSent: boolean }>("/support/messages", data);
      setEmailSent(result.emailSent);
      setSent(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "We couldn’t send your message. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function chooseAttachment(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      setAttachment(await prepareImageUpload(file, { maxDimension: 1800, targetBytes: 1_500_000, maxUploadBytes: 7_500_000 }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not prepare that image.");
    }
  }

  return (
    <div className="grid gap-6">
      <PageHeading title="Help & support" description="Send us an enquiry, request or complaint. Our team will reply by email." />

      {sent ? (
        <Alert variant={emailSent ? "success" : "destructive"}>
          <LifeBuoy className="size-4" aria-hidden />
          <AlertDescription>
            {emailSent
              ? "Thanks, your message has been received. We’ll get back to you as soon as possible at your account email."
              : "Your message was saved, but the support email could not be sent. Please contact support directly or try again later."}
          </AlertDescription>
        </Alert>
      ) : (
        <form onSubmit={submit} className="grid gap-5 rounded-3xl border border-[#e8eaf2] bg-white p-5 sm:p-7">
          {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

          <div className="grid gap-2">
            <Label htmlFor="support-type">What can we help with?</Label>
            <select id="support-type" value={type} onChange={(event) => setType(event.target.value as MessageType)} className="h-11 rounded-xl border border-border bg-white px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20">
              <option value="ENQUIRY">Enquiry</option>
              <option value="REQUEST">Request</option>
              <option value="COMPLAINT">Complaint</option>
            </select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="support-subject">Subject</Label>
            <Input id="support-subject" value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={60} required placeholder="Briefly describe the issue" />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="support-message">Message</Label>
            <Textarea id="support-message" value={message} onChange={(event) => setMessage(event.target.value)} minLength={10} maxLength={4000} rows={6} required placeholder="Include the details our support team needs." />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="support-image">Attach an image (optional)</Label>
            <label htmlFor="support-image" className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground transition hover:border-primary/50 hover:text-primary-text">
              <ImagePlus className="size-4" aria-hidden />
              {attachment ? attachment.name : "Choose JPG, PNG or WebP image"}
            </label>
            <input id="support-image" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => { void chooseAttachment(event.target.files?.[0]); event.target.value = ""; }} />
            {preview && attachment && (
              <div className="relative mt-1 w-fit">
                <img src={preview} alt="Attachment preview" className="max-h-48 max-w-full rounded-xl border object-contain" />
                <button type="button" onClick={() => setAttachment(null)} aria-label="Remove attachment" className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full bg-white text-foreground shadow ring-1 ring-black/10"><X className="size-4" /></button>
              </div>
            )}
          </div>

          <p className="text-xs text-muted-foreground">The image is included with your complaint in the admin inbox and support email.</p>
          <Button type="submit" loading={busy} className="justify-self-start">Send to support</Button>
        </form>
      )}
    </div>
  );
}

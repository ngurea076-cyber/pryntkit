import { Alert, AlertDescription } from "@pryntkit/ui/components/alert";
import { Button } from "@pryntkit/ui/components/button";
import { Input, Textarea } from "@pryntkit/ui/components/input";
import { Label } from "@pryntkit/ui/components/primitives";
import { ImagePlus, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { EmptyState, PageHeading } from "@/components/dashboard/empty-state";
import { ApiError, api, apiUpload } from "@/lib/api";
import { prepareImageUpload } from "@/lib/image-upload";

type PrintStatus = "REQUESTED" | "QUOTED" | "PAYMENT_PENDING" | "IN_PRODUCTION" | "READY_FOR_DELIVERY" | "COMPLETED" | "CANCELLED";
interface PrintOrder {
  id: string;
  reference: string;
  designTitle: string | null;
  printSize: string;
  quantity: number;
  instructions: string | null;
  status: PrintStatus;
  quoteCents: number | null;
  staffNote: string | null;
  createdAt: string;
  updatedAt: string;
}

const steps: { status: PrintStatus; label: string }[] = [
  { status: "REQUESTED", label: "Request received" },
  { status: "QUOTED", label: "Quote prepared" },
  { status: "IN_PRODUCTION", label: "Printing" },
  { status: "READY_FOR_DELIVERY", label: "Ready" },
  { status: "COMPLETED", label: "Completed" },
];
const kes = new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 0 });
const dateFormat = new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" });

function progressIndex(status: PrintStatus) {
  if (status === "PAYMENT_PENDING") return 1;
  if (status === "CANCELLED") return -1;
  return steps.findIndex((step) => step.status === status);
}

export function PrintOrders() {
  const [orders, setOrders] = useState<PrintOrder[] | null>(null);
  const [designTitle, setDesignTitle] = useState("");
  const [printSize, setPrintSize] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [instructions, setInstructions] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [emailSent, setEmailSent] = useState(true);

  useEffect(() => {
    if (!attachment) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(attachment);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [attachment]);

  async function load() {
    try {
      setOrders(await api.get<PrintOrder[]>("/me/print-orders"));
    } catch {
      setOrders([]);
    }
  }

  useEffect(() => { void load(); }, []);

  async function chooseAttachment(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      setAttachment(await prepareImageUpload(file, { maxDimension: 1800, targetBytes: 1_500_000, maxUploadBytes: 7_500_000 }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not prepare that image.");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const formData = new FormData();
      formData.append("designTitle", designTitle.trim());
      formData.append("printSize", printSize.trim());
      formData.append("quantity", quantity);
      formData.append("instructions", instructions.trim());
      if (attachment) formData.append("attachment", attachment);
      const result = await apiUpload<{ order: PrintOrder; emailSent: boolean }>("/me/print-orders", formData);
      setOrders((current) => [result.order, ...(current ?? [])]);
      setDesignTitle("");
      setPrintSize("");
      setQuantity("1");
      setInstructions("");
      setAttachment(null);
      setEmailSent(result.emailSent);
      setNotice(result.emailSent
        ? "Thanks! Your print request has been received. We’ll get back to you as soon as possible. You can track its progress below."
        : "Your request is saved, but the support email could not be sent. Our team can still see it in the admin panel.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not submit the print request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-7">
      <PageHeading title="Print orders" description="Request printed copies and track each order as it moves through production." />

      <form onSubmit={submit} className="grid gap-4 rounded-3xl border border-[#e8eaf2] bg-white p-5 sm:p-6">
        <div>
          <h2 className="font-semibold">Request a print</h2>
          <p className="mt-1 text-sm text-muted-foreground">We’ll review the details and add a quote and progress updates here.</p>
        </div>
        {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
        {notice && <Alert variant={emailSent ? "success" : "destructive"}><AlertDescription>{notice}</AlertDescription></Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="print-design">Design or order name (optional)</Label>
            <Input id="print-design" value={designTitle} onChange={(event) => setDesignTitle(event.target.value)} maxLength={150} placeholder="e.g. Amina’s birthday invitation" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="print-size">Print size</Label>
            <Input id="print-size" value={printSize} onChange={(event) => setPrintSize(event.target.value)} maxLength={80} required placeholder="e.g. A4, A3 or 90 × 50 mm" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="print-quantity">Quantity</Label>
            <Input id="print-quantity" type="number" min={1} max={5000} step={1} value={quantity} onChange={(event) => setQuantity(event.target.value)} required />
          </div>
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="print-instructions">Finishing or delivery details</Label>
            <Textarea id="print-instructions" value={instructions} onChange={(event) => setInstructions(event.target.value)} maxLength={2000} rows={3} placeholder="Paper, finish, collection or delivery preferences" />
          </div>
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="print-attachment">Attach a reference image (optional)</Label>
            <label htmlFor="print-attachment" className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground transition hover:border-primary/50 hover:text-primary-text">
              <ImagePlus className="size-4" aria-hidden />{attachment ? attachment.name : "Choose JPG, PNG or WebP"}
            </label>
            <input id="print-attachment" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => { void chooseAttachment(event.target.files?.[0]); event.target.value = ""; }} />
            {preview && attachment && <div className="relative mt-1 w-fit"><img src={preview} alt="Print request attachment preview" className="max-h-48 max-w-full rounded-xl border object-contain" /><button type="button" onClick={() => setAttachment(null)} aria-label="Remove attachment" className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full bg-white text-foreground shadow ring-1 ring-black/10"><X className="size-4" /></button></div>}
        </div>
        </div>
        <Button type="submit" loading={busy} className="justify-self-start">Submit print request</Button>
      </form>

      <section className="grid gap-4">
        <h2 className="text-lg font-semibold">Your requests</h2>
        {orders === null ? (
          <p className="text-sm text-muted-foreground">Loading requests…</p>
        ) : orders.length === 0 ? (
          <EmptyState title="No print requests yet" body="Requests you submit will appear here with their latest progress." action={{ href: "/dashboard/support", label: "Ask support a question" }} />
        ) : (
          <ul className="grid gap-4">
            {orders.map((order) => {
              const currentStep = progressIndex(order.status);
              return (
                <li key={order.id} className="grid gap-4 rounded-3xl border border-[#e8eaf2] bg-white p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{order.designTitle || "Print request"}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{order.reference} · {dateFormat.format(new Date(order.createdAt))}</p>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${order.status === "CANCELLED" ? "bg-rose-50 text-rose-700" : order.status === "COMPLETED" ? "bg-emerald-50 text-emerald-700" : "bg-sky-50 text-sky-800"}`}>
                      {order.status.replaceAll("_", " ").toLowerCase()}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">{order.printSize} · {order.quantity} {order.quantity === 1 ? "copy" : "copies"}</p>
                  {currentStep < 0 ? (
                    <p className="text-sm text-destructive">This request was cancelled. <Link to="/dashboard/support" className="underline underline-offset-4">Contact support</Link></p>
                  ) : (
                    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                      {steps.map((step, index) => (
                        <li key={step.status} className="flex items-center gap-2 text-xs">
                          <span className={`grid size-6 shrink-0 place-items-center rounded-full text-[10px] font-semibold ${index <= currentStep ? "bg-primary text-primary-foreground" : "bg-slate-100 text-slate-400"}`}>{index + 1}</span>
                          <span className={index <= currentStep ? "font-medium text-foreground" : "text-muted-foreground"}>{step.label}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                  {(order.quoteCents !== null || order.staffNote) && (
                    <div className="grid gap-1 rounded-2xl bg-slate-50 p-4 text-sm">
                      {order.quoteCents !== null && <p><span className="font-medium">Quote:</span> {kes.format(order.quoteCents / 100)}</p>}
                      {order.staffNote && <p className="text-muted-foreground">{order.staffNote}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

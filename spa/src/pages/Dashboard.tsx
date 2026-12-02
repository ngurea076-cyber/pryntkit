import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle } from "lucide-react";
import { api, formatKsh } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { TemplateCardData } from "../lib/types";
import { TemplateCard } from "../components/TemplateCard";
import { Uploads } from "../components/Uploads";
import { Button, Card, Section, Spinner } from "../components/ui";

interface DesignSummary {
  id: string;
  title: string;
  revision: number;
  updatedAt: string;
  template: { slug: string; title: string; access: string } | null;
}
interface Order {
  id: string;
  kind: string;
  status: string;
  totalCents: number;
  createdAt: string;
}

export function Dashboard() {
  const { user, loading, setAccountType } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [designs, setDesigns] = useState<DesignSummary[] | null>(null);
  const [recent, setRecent] = useState<TemplateCardData[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [switching, setSwitching] = useState(false);

  useEffect(() => {
    if (!loading && !user) navigate("/sign-in?next=/dashboard");
  }, [loading, user, navigate]);

  useEffect(() => {
    if (!user) return;
    api.get<DesignSummary[]>("/me/designs").then(setDesigns);
    api.get<TemplateCardData[]>("/me/recently-viewed").then(setRecent);
    api.get<Order[]>("/me/orders").then(setOrders);
  }, [user]);

  if (loading || !user) return <Spinner />;

  return (
    <Section className="py-8">
      {params.get("verified") === "1" && (
        <div className="mb-5 flex items-center gap-2 rounded-xl bg-success/10 px-4 py-3 text-sm text-success">
          <CheckCircle className="size-4" /> Your email address is verified. Welcome to PryntKit!
        </div>
      )}

      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Hi, {user.name.split(" ")[0]}</h1>
          <p className="text-sm text-muted-foreground">Your designs, purchases and account.</p>
        </div>
        <div className="flex gap-4">
          {(user.accountType === "creator" || user.isStaff) && <Link to="/dashboard/events" className="text-sm font-medium text-primary hover:underline">Event campaigns →</Link>}
          {user.isStaff && <Link to="/admin" className="text-sm font-medium text-primary hover:underline">Admin panel →</Link>}
        </div>
      </div>

      {/* My designs */}
      <h2 className="mb-3 text-lg font-medium">My designs</h2>
      {!designs ? <Spinner /> : designs.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          You haven't created any designs yet. <Link to="/templates" className="font-medium text-primary hover:underline">Browse templates</Link>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {designs.map((d) => (
            <Link key={d.id} to={`/designs/${d.id}`} className="rounded-2xl border border-border bg-card p-4 shadow-card hover:shadow-float">
              <p className="font-medium">{d.title}</p>
              <p className="text-xs text-muted-foreground">{d.template?.title} · edited {new Date(d.updatedAt).toLocaleDateString()}</p>
            </Link>
          ))}
        </div>
      )}

      {/* Recently viewed */}
      {recent.length > 0 && (
        <>
          <h2 className="mb-3 mt-10 text-lg font-medium">Recently viewed</h2>
          <div className="flex gap-4 overflow-x-auto pb-2">
            {recent.map((t) => <div key={t.id} className="w-40 shrink-0"><TemplateCard template={t} /></div>)}
          </div>
        </>
      )}

      {/* Orders */}
      {orders.length > 0 && (
        <>
          <h2 className="mb-3 mt-10 text-lg font-medium">Purchases</h2>
          <Card className="divide-y divide-border">
            {orders.map((o) => (
              <div key={o.id} className="flex items-center justify-between px-5 py-3 text-sm">
                <span>{o.kind === "BUNDLE" ? "Bundle" : "Template"} · {new Date(o.createdAt).toLocaleDateString()}</span>
                <span className="flex items-center gap-3">
                  <span>{formatKsh(o.totalCents)}</span>
                  <span className={o.status === "PAID" ? "text-success" : "text-muted-foreground"}>{o.status}</span>
                </span>
              </div>
            ))}
          </Card>
        </>
      )}

      {/* Brand uploads */}
      <div className="mt-10"><Uploads /></div>

      {/* Account type */}
      <h2 className="mb-3 mt-10 text-lg font-medium">Account type</h2>
      <Card className="flex items-center justify-between p-5">
        <div>
          <p className="font-medium capitalize">{user.accountType} account</p>
          <p className="text-sm text-muted-foreground">
            {user.accountType === "creator" ? "You have event poster tools." : "Switch to a creator account for event poster campaigns."}
          </p>
        </div>
        <Button
          variant="outline"
          disabled={switching}
          onClick={async () => {
            setSwitching(true);
            await setAccountType(user.accountType === "creator" ? "personal" : "creator");
            setSwitching(false);
          }}
        >
          {user.accountType === "creator" ? "Switch to personal" : "Become a creator"}
        </Button>
      </Card>
    </Section>
  );
}

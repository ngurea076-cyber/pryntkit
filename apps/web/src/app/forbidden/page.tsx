import { Button } from "@pryntkit/ui/components/button";
import { ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Access denied", robots: { index: false } };

export default function ForbiddenPage() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-24 text-center">
      <ShieldAlert className="size-10 text-destructive" aria-hidden />
      <h1 className="text-2xl font-medium">You don&apos;t have access to this page</h1>
      <p className="text-muted-foreground">
        If you think you should, ask a Super Admin to update your role.
      </p>
      <Button asChild>
        <Link href="/">Go to homepage</Link>
      </Button>
    </div>
  );
}

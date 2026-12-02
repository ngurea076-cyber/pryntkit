"use client";

import { Button } from "@pryntkit/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@pryntkit/ui/components/dialog";
import { Input } from "@pryntkit/ui/components/input";
import { Label } from "@pryntkit/ui/components/primitives";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { SettingsSection } from "./section";

export function DeleteAccountSection() {
  const [password, setPassword] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function requestDeletion() {
    setState("sending");
    // Better Auth emails a confirmation link; the account is only deleted when that link is opened.
    const { error } = await authClient.deleteUser({ password, callbackURL: "/?account=deleted" });
    setState(error ? "error" : "sent");
  }

  return (
    <SettingsSection
      tone="danger"
      title="Delete account"
      description="Permanently delete your account and saved designs. Order, payment and invoice records are kept as required by law."
    >
      {state === "sent" ? (
        <p className="text-sm">
          We emailed you a confirmation link. Your account will be deleted only after you open that link.
        </p>
      ) : (
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="destructive">Delete my account</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete your account?</DialogTitle>
              <DialogDescription>
                Enter your password to continue. We&apos;ll email a confirmation link. This cannot be undone once confirmed.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor="delete-password">Password</Label>
              <Input
                id="delete-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {state === "error" && (
                <p className="text-sm text-destructive">Incorrect password or too many attempts. Try again later.</p>
              )}
            </div>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">Cancel</Button>
              </DialogClose>
              <Button
                variant="destructive"
                disabled={!password}
                loading={state === "sending"}
                onClick={() => void requestDeletion()}
              >
                Send confirmation email
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </SettingsSection>
  );
}

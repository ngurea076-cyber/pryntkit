import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@pryntkit/ui/components/card";
import type { ReactNode } from "react";

export function SettingsSection({
  title,
  description,
  children,
  tone,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  tone?: "danger";
}) {
  return (
    <Card className={tone === "danger" ? "border-destructive/40" : undefined}>
      <CardHeader>
        <CardTitle className={tone === "danger" ? "text-destructive" : undefined}>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

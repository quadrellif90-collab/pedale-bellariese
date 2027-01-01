"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { cn } from "@/lib/utils";

export function SubmitButton({
  children,
  variant = "primary",
  className,
  name,
  value,
  title,
  pendingLabel = "Invio…",
}: {
  children: ReactNode;
  variant?: "primary" | "dark" | "outline" | "light" | "danger" | "ghost";
  className?: string;
  name?: string;
  value?: string;
  title?: string;
  pendingLabel?: string;
}) {
  const { pending } = useFormStatus();
  const variantClass =
    variant === "primary" ? "btn-primary"
    : variant === "dark" ? "btn-dark"
    : variant === "outline" ? "btn-outline"
    : variant === "light" ? "btn-light"
    : variant === "danger" ? "btn-danger"
    : "btn-ghost";
  return (
    <button type="submit" name={name} value={value} title={title} disabled={pending} aria-busy={pending} className={cn(variantClass, className, pending && "opacity-60")}>
      {pending ? pendingLabel : children}
    </button>
  );
}

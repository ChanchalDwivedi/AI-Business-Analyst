import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function ActionLink({ className, ...props }: ComponentProps<typeof Link>) {
  return <Link className={cn("primary-action", className)} {...props} />;
}

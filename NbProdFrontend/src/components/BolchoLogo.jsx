import { cn } from "@/lib/utils";
import { APP_NAME } from "@/lib/brand";

// Kept under the legacy component name to avoid changing imports across the app.
export function BolchoLogo({ size = 24, className }) {
  return <span className={cn("inline-flex items-center font-semibold tracking-tight text-foreground", className)} style={{ fontSize: Math.max(15, size * 0.78) }}>{APP_NAME}</span>;
}

export function BolchoMark({ size = 28, className }) {
  return <span aria-hidden="true" className={cn("inline-flex items-center justify-center rounded-md bg-primary font-bold text-primary-foreground", className)} style={{ width: size, height: size, fontSize: size * 0.56 }}>C</span>;
}

export default BolchoLogo;

import type { ReactNode } from "react";
import { AdminShell } from "../../components/layout/admin-shell";
import { ProtectedGate } from "../../components/auth/protected-page";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <ProtectedGate area="admin"><AdminShell>{children}</AdminShell></ProtectedGate>;
}

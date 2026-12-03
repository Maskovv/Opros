import { AccountDashboard } from "../../components/auth/account-dashboard";
import { ProtectedGate } from "../../components/auth/protected-page";

export default function AccountPage() {
  return <ProtectedGate area="account"><AccountDashboard /></ProtectedGate>;
}

import { ProtectedPage } from "../../components/auth/protected-page";
import { authText } from "../../content/auth";
export default function AccountPage() {
  return <ProtectedPage area="account" heading={authText.account} status={authText.accountStatus} />;
}

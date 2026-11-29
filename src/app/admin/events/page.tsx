import { ProtectedPage } from "../../../components/auth/protected-page";
import { authText } from "../../../content/auth";
export default function EventsPage() {
  return <ProtectedPage area="admin" heading={authText.events} status={authText.eventsStatus} />;
}

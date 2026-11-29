import { Suspense } from "react";
import { EventFormEditor } from "../../../../../components/admin/event-form-editor";
import { adminText } from "../../../../../content/admin-events";

export const instant = false;

async function EventFormRoute({ params }: Pick<PageProps<"/admin/events/[id]/form">, "params">) {
  const { id } = await params;
  return <EventFormEditor key={id} id={id} />;
}

export default function EventFormPage({ params }: PageProps<"/admin/events/[id]/form">) {
  return (
    <Suspense fallback={<p role="status">{adminText.loading}</p>}>
      <EventFormRoute params={params} />
    </Suspense>
  );
}

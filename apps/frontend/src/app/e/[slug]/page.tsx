import { Suspense } from "react";
import { EventRegistration } from "../../../components/registration/event-registration-form";
import { registrationText } from "../../../content/registration";

export default function EventPage({ params, searchParams }: PageProps<"/e/[slug]">) {
  return (
    <Suspense fallback={<section className="panel" role="status">{registrationText.loading}</section>}>
      <EventRoute params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function EventRoute({ params, searchParams }: PageProps<"/e/[slug]">) {
  const [{ slug }, { preview }] = await Promise.all([params, searchParams]);
  return <EventRegistration key={slug} slug={slug} preview={preview === "events"} />;
}

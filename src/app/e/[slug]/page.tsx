import { Suspense } from "react";
import { EventRegistration } from "../../../components/registration/event-registration-form";
import { registrationText } from "../../../content/registration";

export default function EventPage({ params }: PageProps<"/e/[slug]">) {
  return (
    <Suspense fallback={<section className="panel" role="status">{registrationText.loading}</section>}>
      <EventRoute params={params} />
    </Suspense>
  );
}

async function EventRoute({ params }: Pick<PageProps<"/e/[slug]">, "params">) {
  const { slug } = await params;
  return <EventRegistration key={slug} slug={slug} />;
}

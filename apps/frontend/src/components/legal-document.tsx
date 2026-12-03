import { BackLink } from "./admin/back-link";
import { legalReturnPath } from "../config/legal-navigation";
import { common } from "../content/common";
import { legal } from "../content/legal";

export async function LegalDocument({ title, searchParams }: {
  title: string;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { from } = await searchParams;
  const href = legalReturnPath(from);
  return <article className="panel">
    <BackLink href={href}>{href === "/" ? common.home : common.back}</BackLink>
    <h1>{title}</h1><p>{legal.placeholder}</p>
  </article>;
}

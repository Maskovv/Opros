import { BackLink } from "./admin/back-link";
import { legalReturnPath } from "../config/legal-navigation";
import { common } from "../content/common";
import type { LegalDocumentContent } from "../content/legal";

export async function LegalDocument({ document, searchParams }: {
  document: LegalDocumentContent;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { from } = await searchParams;
  const href = legalReturnPath(from);

  return (
    <article className="panel legal-document">
      <BackLink href={href}>{href === "/" ? common.home : common.back}</BackLink>
      <h1>{document.title}</h1>
      {document.blocks.map((block, index) => {
        switch (block.kind) {
          case "heading":
            return <h2 key={index}>{block.text}</h2>;
          case "paragraph":
            return <p key={index}>{block.text}</p>;
          case "list":
            return <ul key={index}>{block.items.map((item) => <li key={item}>{item}</li>)}</ul>;
          case "table":
            return (
              <div key={index} className="table-scroll" tabIndex={0} role="region" aria-label={block.columns.join(", ")}>
                <table>
                  <thead>
                    <tr>{block.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr>
                  </thead>
                  <tbody>
                    {block.rows.map(([heading, ...cells]) => (
                      <tr key={heading}>
                        <th scope="row">{heading}</th>
                        {cells.map((cell, column) => <td key={column}>{cell}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </article>
  );
}

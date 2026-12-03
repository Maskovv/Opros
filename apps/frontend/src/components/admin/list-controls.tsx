import { adminText as text } from "../../content/admin-events";

export function Pagination({ page, pageSize, total, onChange }: {
  page: number; pageSize: number; total: number; onChange(page: number): void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages === 1) return null;
  return (
    <div className="admin-pagination">
      <button className="btn-secondary" type="button" disabled={page <= 1} onClick={() => onChange(page - 1)}>{text.previous}</button>
      <span>{text.page(page, pages)}</span>
      <button className="btn-secondary" type="button" disabled={page >= pages} onClick={() => onChange(page + 1)}>{text.next}</button>
    </div>
  );
}

import { DEFAULT_ADMIN_PAGE_SIZE } from "../config/limits";

export const mockDelay = (delay: number) => new Promise<void>((resolve) => setTimeout(resolve, delay));

export function paginate<T>(items: T[], query: { page?: number; pageSize?: number }) {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? DEFAULT_ADMIN_PAGE_SIZE;
  const start = (page - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), total: items.length, page, pageSize };
}

export function compareListEntries(left: string, right: string, leftId: string, rightId: string, descending: boolean) {
  return left.localeCompare(right, "ru") * (descending ? -1 : 1) || leftId.localeCompare(rightId);
}

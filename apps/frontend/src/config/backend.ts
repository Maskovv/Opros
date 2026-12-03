const defaultBackend = "http://127.0.0.1:3000/api/v1";

export function backendOrigin(value = process.env.BACKEND_ORIGIN) {
  const url = new URL(value || defaultBackend);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error("Invalid BACKEND_ORIGIN");
  }
  return url.href.replace(/\/$/, "");
}

export function backendUrl(path: string) {
  return backendOrigin() + path.replace(/^\/api\//, "/");
}

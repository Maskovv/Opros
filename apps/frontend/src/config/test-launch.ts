import { ADMIN_TESTS_PATH } from "./results";

export function testLaunchPath(id: string) {
  return `${ADMIN_TESTS_PATH}/${encodeURIComponent(id)}/launch`;
}

export function isTestLaunchPath(pathname: string) {
  const [id, screen, extra] = pathname.slice(ADMIN_TESTS_PATH.length + 1).split("/");
  return pathname.startsWith(`${ADMIN_TESTS_PATH}/`) && Boolean(id) && screen === "launch" && extra === undefined;
}

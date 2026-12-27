type CaptureRequest = {
  userGesture: boolean;
  videoRequested: boolean;
  audioRequested: boolean;
  securityOrigin: string;
  topLevel: boolean;
  page: string;
};

export function canAskToCapture(request: CaptureRequest, allowed: readonly string[]) {
  if (
    !request.userGesture ||
    !request.videoRequested ||
    request.audioRequested ||
    !request.topLevel
  )
    return false;
  if (!URL.canParse(request.page) || !URL.canParse(request.securityOrigin)) return false;
  const page = new URL(request.page);
  const origin = new URL(request.securityOrigin);
  return (
    (page.protocol === "https:" || page.protocol === "http:") &&
    !page.username &&
    !page.password &&
    page.pathname === "/" &&
    allowed.includes(page.origin) &&
    origin.origin === page.origin
  );
}

export function chosenSource<T extends { display_id: string }>(
  sources: T[],
  requestedId: number,
  displayCount: number,
) {
  const matches = sources.filter((s) => s.display_id === String(requestedId));
  if (matches.length === 1) return matches[0];
  // 个别显示服务器不提供 display_id。只有单屏、单来源且无标识时才允许回退。
  if (displayCount === 1 && sources.length === 1 && !sources[0]?.display_id) return sources[0];
  return undefined;
}

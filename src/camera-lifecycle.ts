export type CameraFailureKind = 'permission-denied' | 'device-not-found' | 'device-busy' | 'unsupported' | 'unknown';

export function classifyCameraError(error: unknown): CameraFailureKind {
  const name = typeof error === 'object' && error !== null && 'name' in error
    ? String((error as { name?: unknown }).name) : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') return 'permission-denied';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'device-not-found';
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'device-busy';
  if (name === 'NotSupportedError') return 'unsupported';
  return 'unknown';
}

export function stopMediaResources(resources: Array<(() => void) | null | undefined>): void {
  for (const stop of resources) {
    if (!stop) continue;
    try { stop(); } catch { /* Continue releasing the remaining resources. */ }
  }
}

export function cameraFailureMessage(kind: CameraFailureKind): string {
  const messages: Record<CameraFailureKind, string> = {
    'permission-denied': 'Доступ к камере запрещён. Разрешите доступ в настройках браузера.',
    'device-not-found': 'Камера не найдена. Подключите камеру и повторите попытку.',
    'device-busy': 'Камера занята другим приложением. Закройте его и повторите попытку.',
    unsupported: 'Браузер не поддерживает запуск камеры.',
    unknown: 'Камера недоступна. Проверьте разрешение браузера и HTTPS/localhost.',
  };
  return messages[kind];
}

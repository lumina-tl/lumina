let _rotating = false;
let _consumed = false;
let _lastRotateEndAt = 0;

export function markRotateStart(): void {
  _rotating = true;
  _consumed = false;
  _lastRotateEndAt = 0;
}

export function markRotateEnd(): void {
  _rotating = false;
  if (!_consumed) _lastRotateEndAt = performance.now();
}

export function consumeRotateClick(): boolean {
  if (_rotating && !_consumed) {
    _consumed = true;
    return true;
  }
  if (_lastRotateEndAt && performance.now() - _lastRotateEndAt <= 250) {
    _lastRotateEndAt = 0;
    return true;
  }
  _lastRotateEndAt = 0;
  return false;
}

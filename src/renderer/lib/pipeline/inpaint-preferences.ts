import * as storage from "../storage";

const RETRY_VARIANT_COUNT_KEY = "lumina-inpaint-retry-count";
const DEFAULT_RETRY_VARIANT_COUNT = 3;
const MIN_RETRY_VARIANT_COUNT = 2;
const MAX_RETRY_VARIANT_COUNT = 6;

export function getRetryVariantCount(): number {
  const saved = Number(storage.getItem(RETRY_VARIANT_COUNT_KEY));
  return Number.isInteger(saved) &&
    saved >= MIN_RETRY_VARIANT_COUNT &&
    saved <= MAX_RETRY_VARIANT_COUNT
    ? saved
    : DEFAULT_RETRY_VARIANT_COUNT;
}

export function setRetryVariantCount(count: number): void {
  if (
    !Number.isInteger(count) ||
    count < MIN_RETRY_VARIANT_COUNT ||
    count > MAX_RETRY_VARIANT_COUNT
  ) {
    throw new RangeError("Inpaint retry variants must be between 2 and 6");
  }
  storage.setItem(RETRY_VARIANT_COUNT_KEY, String(count));
}

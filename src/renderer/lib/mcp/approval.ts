export function completeApproval<T>(options: {
  isBusy: () => boolean;
  approve: () => boolean;
  begin: () => T;
  reset: () => void;
}): T {
  try {
    if (options.isBusy()) throw new Error("busy: Lumina operation is active");
    if (!options.approve()) throw new Error("approval cancelled");
    return options.begin();
  } catch (error) {
    options.reset();
    throw error;
  }
}

export function assertAvailableForApproval(isBusy: boolean): void {
  if (isBusy) throw new Error("busy: Lumina operation is active");
}

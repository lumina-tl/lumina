export type ApprovalState = "idle" | "pending" | "active";

export class McpSessionLifecycle {
  private state: ApprovalState = "idle";
  private epoch = 0;
  private cancelApproval: (() => void) | null = null;

  get status(): ApprovalState { return this.state; }
  get locked(): boolean { return this.state !== "idle"; }
  get active(): boolean { return this.state === "active"; }
  get currentEpoch(): number { return this.epoch; }

  requestApproval(cancel: () => void): number {
    if (this.state !== "idle") throw new Error("busy: MCP session or approval already active");
    this.state = "pending";
    this.cancelApproval = cancel;
    return ++this.epoch;
  }

  approve(expectedEpoch: number): boolean {
    if (this.state !== "pending" || expectedEpoch !== this.epoch) return false;
    this.state = "active";
    this.cancelApproval = null;
    return true;
  }

  stop(): void {
    if (this.state === "pending") this.cancelApproval?.();
    this.cancelApproval = null;
    this.state = "idle";
    this.epoch++;
  }

  acceptsResult(expectedEpoch: number): boolean {
    return this.state === "active" && expectedEpoch === this.epoch;
  }

  bridgeDisconnected(sessionSocket: boolean): boolean {
    if (!sessionSocket || this.state === "idle") return false;
    this.stop();
    return true;
  }
}

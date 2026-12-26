export class RequestRegistry<T> {
  private readonly requests = new Map<string, { owner: object; resolve: (value: T) => void }>();

  add(id: string, owner: object, resolve: (value: T) => void): void {
    this.requests.set(id, { owner, resolve });
  }

  resolve(id: string, value: T): void {
    const request = this.requests.get(id);
    if (!request) return;
    this.requests.delete(id);
    request.resolve(value);
  }

  cancelOwner(owner: object, value: T): void {
    for (const [id, request] of this.requests) {
      if (request.owner !== owner) continue;
      this.requests.delete(id);
      request.resolve(value);
    }
  }

  cancelAll(value: T): void {
    for (const [id, request] of this.requests) {
      this.requests.delete(id);
      request.resolve(value);
    }
  }
}

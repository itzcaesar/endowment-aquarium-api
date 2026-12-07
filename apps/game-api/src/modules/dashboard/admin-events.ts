export interface AdminUpdateEvent {
  type: string;
  reason?: string;
  at: string;
}

export type AdminEventListener = (event: AdminUpdateEvent) => void;

export class AdminEventBus {
  private readonly listeners = new Set<AdminEventListener>();

  public subscribe(listener: AdminEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public emit(type: string, reason?: string): void {
    if (this.listeners.size === 0) return;
    const event: AdminUpdateEvent = {
      type,
      ...(reason ? { reason } : {}),
      at: new Date().toISOString(),
    };
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}

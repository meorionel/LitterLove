/** Tracks authenticated upload sockets after their first valid batch. */
export class CollectorPresence {
  private readonly bySocket = new Map<string, Set<string>>();

  mark(socketId: string, collectorId: string) {
    const ids = this.bySocket.get(socketId) ?? new Set<string>();
    ids.add(collectorId);
    this.bySocket.set(socketId, ids);
  }

  forget(socketId: string) { this.bySocket.delete(socketId); }

  connectedIds() {
    return new Set([...this.bySocket.values()].flatMap(ids => [...ids]));
  }
}

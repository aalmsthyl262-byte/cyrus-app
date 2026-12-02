import type { Response } from 'express';

type Client = { id: string; res: Response };

const clientsByUser = new Map<string, Map<string, Client>>();

export function addClient(userId: string, res: Response): () => void {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let bucket = clientsByUser.get(userId);
  if (!bucket) {
    bucket = new Map();
    clientsByUser.set(userId, bucket);
  }
  bucket.set(id, { id, res });
  return () => {
    const current = clientsByUser.get(userId);
    if (!current) return;
    current.delete(id);
    if (!current.size) clientsByUser.delete(userId);
  };
}

export function emitToUser(userId: string, event: string, data: unknown): number {
  const bucket = clientsByUser.get(userId);
  if (!bucket) return 0;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  let sent = 0;
  for (const client of bucket.values()) {
    try {
      client.res.write(payload);
      sent += 1;
    } catch {
      bucket.delete(client.id);
    }
  }
  return sent;
}

export function connectedUserIds(): string[] {
  return [...clientsByUser.keys()];
}

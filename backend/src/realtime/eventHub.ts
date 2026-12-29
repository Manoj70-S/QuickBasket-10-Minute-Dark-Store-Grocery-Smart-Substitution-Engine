import type { Response } from 'express';
import type { UserRole } from '../config/constants.js';

export type RealtimeEventType =
  | 'order.updated'
  | 'substitution.proposed'
  | 'substitution.resolved';

export interface RealtimeEventPayload {
  type: RealtimeEventType;
  orderId: number;
  ownerUserId: number;
  data: Record<string, unknown>;
  timestamp: string;
}

interface Subscriber {
  id: number;
  userId: number;
  role: UserRole;
  res: Response;
}

export class EventHub {
  private nextId = 1;
  private subscribers = new Map<number, Subscriber>();
  private historyListeners = new Set<(event: RealtimeEventPayload) => void>();

  subscribe(userId: number, role: UserRole, res: Response): () => void {
    const id = this.nextId++;
    this.subscribers.set(id, { id, userId, role, res });
    return () => {
      this.subscribers.delete(id);
    };
  }

  onEvent(listener: (event: RealtimeEventPayload) => void): () => void {
    this.historyListeners.add(listener);
    return () => {
      this.historyListeners.delete(listener);
    };
  }

  emit(event: RealtimeEventPayload): void {
    for (const listener of this.historyListeners) {
      listener(event);
    }

    const frame = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
    for (const sub of this.subscribers.values()) {
      // Strictly isolate SHOPPER streams to their own orders; PICKER/ADMIN see dark-store events.
      if (sub.role === 'SHOPPER' && sub.userId !== event.ownerUserId) {
        continue;
      }
      if (!sub.res.writableEnded) {
        sub.res.write(frame);
      }
    }
  }
}

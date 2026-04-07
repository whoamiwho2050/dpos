import { useEffect, useCallback } from 'react';
import { useSocket as useSocketContext } from '@/contexts/SocketContext';

type EventHandler = (...args: any[]) => void;

/**
 * Subscribe to a socket event with automatic cleanup on unmount.
 */
export function useSocketEvent(event: string, handler: EventHandler) {
  const { socket } = useSocketContext();

  useEffect(() => {
    if (!socket) return;

    socket.on(event, handler);
    return () => {
      socket.off(event, handler);
    };
  }, [socket, event, handler]);
}

/**
 * Emit a socket event, returns a stable emit function.
 */
export function useSocketEmit() {
  const { socket } = useSocketContext();

  const emit = useCallback(
    (event: string, ...args: any[]) => {
      if (!socket?.connected) {
        console.warn(`[Socket] Cannot emit "${event}" — not connected`);
        return;
      }
      socket.emit(event, ...args);
    },
    [socket]
  );

  return emit;
}

import React, { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { AppState } from 'react-native';
import { config } from '@/lib/config';
import { useAuth } from './AuthContext';

interface SocketContextType {
  socket: Socket | null;
  isConnected: boolean;
}

const SocketContext = createContext<SocketContextType>({
  socket: null,
  isConnected: false,
});

export function useSocket(): SocketContextType {
  return useContext(SocketContext);
}

export function SocketProvider({ children }: { children: ReactNode }) {
  const { token, terminal } = useAuth();
  const socketRef = useRef<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    if (!token) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setIsConnected(false);
      }
      return;
    }

    const socket = io(config.socketUrl, {
      auth: { token },
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });

    socket.on('connect', () => {
      setIsConnected(true);

      if (terminal?.id) {
        socket.emit('terminal:join', {
          terminalId: terminal.id,
          terminalCode: terminal.code,
        });
      }
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    socket.on('connect_error', (err) => {
      if (config.isDev) {
        console.warn('[Socket] Connection error:', err.message);
      }
    });

    socketRef.current = socket;

    // Handle app state changes: reconnect when foregrounded
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && !socket.connected) {
        socket.connect();
      }
    });

    return () => {
      subscription.remove();
      socket.disconnect();
      socketRef.current = null;
      setIsConnected(false);
    };
  }, [token, terminal?.id]);

  return (
    <SocketContext.Provider value={{ socket: socketRef.current, isConnected }}>
      {children}
    </SocketContext.Provider>
  );
}

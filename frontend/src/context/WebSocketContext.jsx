import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
} from 'react';
import toast from 'react-hot-toast';
import { useAuth } from './AuthContext';

const WS_BASE = import.meta.env.VITE_WS_URL || 'ws://localhost:8000';

const WebSocketContext = createContext(null);

export function WebSocketProvider({ children }) {
  const { user, isAuthenticated } = useAuth();
  const wsRef = useRef(null);
  const listenersRef = useRef({});
  const activeRoomsRef = useRef(new Set());
  const reconnectTimerRef = useRef(null);
  const [connected, setConnected] = useState(false);

  const emitLocal = useCallback((eventType, payload) => {
    const handlers = listenersRef.current[eventType];
    if (handlers) {
      handlers.forEach((fn) => {
        try {
          fn(payload);
        } catch (err) {
          console.error('WS listener error:', err);
        }
      });
    }
  }, []);

  const connect = useCallback(() => {
    if (!isAuthenticated || !user?.id) return;
    const token = localStorage.getItem('access_token');
    if (!token) return;

    const url = `${WS_BASE}/ws/${user.id}?token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      activeRoomsRef.current.forEach((productId) => {
        ws.send(JSON.stringify({ action: 'join_bidding', product_id: productId }));
      });
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data?.type) {
          emitLocal(data.type, data);
          if (data.type === 'notification' && data.notification) {
            toast(data.notification.title, {
              icon: '🔔',
              duration: 4500,
            });
          }
        }
      } catch {
        // Ignore malformed frames
      }
    };

    ws.onclose = () => {
      setConnected(false);
      wsRef.current = null;
      if (isAuthenticated) {
        reconnectTimerRef.current = setTimeout(connect, 3000);
      }
    };

    ws.onerror = () => {
      ws.close();
    };
  }, [isAuthenticated, user?.id, emitLocal]);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [connect]);

  const sendMessage = useCallback((payload) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const joinBiddingRoom = useCallback(
    (productId) => {
      if (!productId) return;
      activeRoomsRef.current.add(productId);
      sendMessage({ action: 'join_bidding', product_id: productId });
    },
    [sendMessage]
  );

  const leaveBiddingRoom = useCallback(
    (productId) => {
      if (!productId) return;
      activeRoomsRef.current.delete(productId);
      sendMessage({ action: 'leave_bidding', product_id: productId });
    },
    [sendMessage]
  );

  const subscribe = useCallback((eventType, handler) => {
    if (!listenersRef.current[eventType]) {
      listenersRef.current[eventType] = new Set();
    }
    listenersRef.current[eventType].add(handler);
    return () => {
      listenersRef.current[eventType]?.delete(handler);
    };
  }, []);

  return (
    <WebSocketContext.Provider
      value={{ connected, joinBiddingRoom, leaveBiddingRoom, subscribe, sendMessage }}
    >
      {children}
    </WebSocketContext.Provider>
  );
}

export function useWebSocket() {
  const ctx = useContext(WebSocketContext);
  if (!ctx) throw new Error('useWebSocket must be used inside WebSocketProvider');
  return ctx;
}

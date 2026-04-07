import { io } from 'socket.io-client';
import { WS_URL } from './config';
import terminalManager from './utils/terminalManager';

const socket = io(WS_URL, {
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionAttempts: 5,
});

// On every (re)connect, announce this terminal to the server so it joins
// the right Socket.IO rooms for leader election and P2P signaling.
socket.on('connect', () => {
  const { terminalId, terminalCode } = terminalManager.getTerminalInfo();
  if (terminalId && terminalCode) {
    socket.emit('terminal:join', { terminalId, terminalCode });
  }
});

export default socket;

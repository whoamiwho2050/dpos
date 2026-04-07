/**
 * Peer Network — WebRTC DataChannel + BroadcastChannel
 *
 * Two transport layers:
 *   1. BroadcastChannel  — zero-latency, same browser/origin (tabs on same device)
 *   2. WebRTC DataChannel — cross-device on local LAN; uses Socket.IO as signaling relay
 *
 * Message format: { type, data, from, ts }
 *
 * Message types used by the app:
 *   'order:created'   — new order from a peer terminal
 *   'order:updated'   — order status change
 *   'sync:request'    — leader asks for peer's offline queue
 *   'sync:response'   — peer sends its offline queue to leader
 *   'ping' / 'pong'   — liveness check
 *
 * Usage:
 *   import peerNetwork from './peerNetwork';
 *   peerNetwork.init(socket, terminalCode);
 *   peerNetwork.on('order:created', (data, fromCode) => { ... });
 *   peerNetwork.broadcast('order:created', orderData);
 */

const BROADCAST_CHANNEL = 'tkawa_peer_network';
const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];

class PeerNetwork {
  constructor() {
    this.terminalCode = null;
    this.socket = null;
    /** @type {Map<string, RTCPeerConnection>} */
    this.peers = new Map();
    /** @type {Map<string, RTCDataChannel>} */
    this.dataChannels = new Map();
    /** @type {Map<string, Function[]>} */
    this.handlers = new Map();
    this.channel = null; // BroadcastChannel

    this._setupBroadcastChannel();
  }

  // ─── Init ─────────────────────────────────────────────────────────────────

  init(socket, terminalCode) {
    this.socket = socket;
    this.terminalCode = terminalCode;
    this._setupSocketSignaling();
  }

  // ─── BroadcastChannel ────────────────────────────────────────────────────

  _setupBroadcastChannel() {
    if (typeof BroadcastChannel === 'undefined') return;
    this.channel = new BroadcastChannel(BROADCAST_CHANNEL);
    this.channel.onmessage = (e) => {
      const msg = e.data;
      if (msg && msg.from !== this.terminalCode) {
        this._dispatch(msg);
      }
    };
  }

  // ─── WebRTC signaling via Socket.IO ──────────────────────────────────────

  _setupSocketSignaling() {
    if (!this.socket) return;

    // Incoming signaling message from a peer
    this.socket.on('terminal:peer-signal', async ({ from, signal }) => {
      try {
        await this._handleSignal(from, signal);
      } catch (err) {
        console.warn('[PeerNetwork] signal error:', err.message);
      }
    });

    // A new terminal came online → we (the existing terminal) initiate the connection
    this.socket.on('terminal:peer-joined', ({ terminalCode }) => {
      if (terminalCode && terminalCode !== this.terminalCode) {
        this._initiateConnection(terminalCode).catch((err) =>
          console.warn('[PeerNetwork] initiate error:', err.message)
        );
      }
    });

    // Peer disconnected → clean up
    this.socket.on('terminal:peer-left', ({ terminalCode }) => {
      this._removePeer(terminalCode);
    });
  }

  // ─── WebRTC: initiator side ───────────────────────────────────────────────

  async _initiateConnection(targetCode) {
    if (this.peers.has(targetCode)) return; // already connected

    const pc = this._createPC(targetCode);
    const dc = pc.createDataChannel('pos_sync', { ordered: true });
    this._attachDataChannel(targetCode, dc);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this._sendSignal(targetCode, { type: 'offer', sdp: offer });
  }

  // ─── WebRTC: responder side ───────────────────────────────────────────────

  async _handleSignal(fromCode, signal) {
    if (signal.type === 'offer') {
      let pc = this.peers.get(fromCode);
      if (!pc) pc = this._createPC(fromCode);

      pc.ondatachannel = (e) => this._attachDataChannel(fromCode, e.channel);

      await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this._sendSignal(fromCode, { type: 'answer', sdp: answer });

    } else if (signal.type === 'answer') {
      const pc = this.peers.get(fromCode);
      if (pc) await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));

    } else if (signal.type === 'ice') {
      const pc = this.peers.get(fromCode);
      if (pc && signal.candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
      }
    }
  }

  // ─── RTCPeerConnection factory ────────────────────────────────────────────

  _createPC(peerCode) {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.peers.set(peerCode, pc);

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this._sendSignal(peerCode, { type: 'ice', candidate: e.candidate });
      }
    };

    pc.onconnectionstatechange = () => {
      if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) {
        this._removePeer(peerCode);
      }
    };

    return pc;
  }

  _attachDataChannel(peerCode, dc) {
    this.dataChannels.set(peerCode, dc);
    dc.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        this._dispatch(msg);
      } catch (_) {}
    };
    dc.onclose = () => this.dataChannels.delete(peerCode);
    dc.onerror = (err) => console.warn('[PeerNetwork] DataChannel error:', err);
  }

  _removePeer(peerCode) {
    this.peers.get(peerCode)?.close();
    this.peers.delete(peerCode);
    this.dataChannels.delete(peerCode);
  }

  _sendSignal(targetCode, signal) {
    if (this.socket?.connected) {
      this.socket.emit('terminal:peer-signal', { to: targetCode, signal });
    }
  }

  // ─── Messaging ────────────────────────────────────────────────────────────

  /**
   * Broadcast a message to all peers (BroadcastChannel + open WebRTC channels).
   */
  broadcast(type, data) {
    const msg = { type, data, from: this.terminalCode, ts: Date.now() };

    // Same-browser tabs
    try { this.channel?.postMessage(msg); } catch (_) {}

    // Cross-device peers
    const raw = JSON.stringify(msg);
    for (const [, dc] of this.dataChannels) {
      if (dc.readyState === 'open') {
        try { dc.send(raw); } catch (_) {}
      }
    }
  }

  /**
   * Send a message to a specific peer only.
   */
  sendTo(targetCode, type, data) {
    const msg = { type, data, from: this.terminalCode, ts: Date.now() };
    const dc = this.dataChannels.get(targetCode);
    if (dc?.readyState === 'open') {
      try { dc.send(JSON.stringify(msg)); } catch (_) {}
    }
  }

  _dispatch(msg) {
    const handlers = this.handlers.get(msg.type) || [];
    handlers.forEach((fn) => {
      try { fn(msg.data, msg.from); } catch (_) {}
    });
  }

  // ─── Public API ───────────────────────────────────────────────────────────

  /** Listen for a message type. Returns unsubscribe fn. */
  on(type, handler) {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type).push(handler);
    return () => {
      const arr = this.handlers.get(type) || [];
      this.handlers.set(type, arr.filter((h) => h !== handler));
    };
  }

  /** Returns list of peer terminal codes with open DataChannels. */
  getConnectedPeers() {
    return Array.from(this.dataChannels.entries())
      .filter(([, dc]) => dc.readyState === 'open')
      .map(([code]) => code);
  }

  isConnectedTo(peerCode) {
    return this.dataChannels.get(peerCode)?.readyState === 'open';
  }
}

const peerNetwork = new PeerNetwork();
export default peerNetwork;

/**
 * Peer Network — WebRTC DataChannel + BroadcastChannel (TypeScript port)
 *
 * Two transport layers:
 *   1. BroadcastChannel  — zero-latency, same browser/origin (tabs on same device)
 *      Created conditionally (unavailable in React Native).
 *   2. WebRTC DataChannel — cross-device on local LAN; uses Socket.IO as signaling relay
 *      RTCPeerConnection is accepted as an optional dependency for platform flexibility.
 *
 * Message format: { type, data, from, ts }
 */

import type { Socket } from 'socket.io-client';
import type { PeerMessage } from './types';

const BROADCAST_CHANNEL_NAME = 'tkawa_peer_network';
const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type MessageHandler = (data: any, fromCode: string) => void;

export interface PeerNetworkConfig {
  /** Provide a custom RTCPeerConnection constructor (for React Native or testing) */
  RTCPeerConnection?: typeof RTCPeerConnection;
  RTCSessionDescription?: typeof RTCSessionDescription;
  RTCIceCandidate?: typeof RTCIceCandidate;
}

interface SignalMessage {
  type: 'offer' | 'answer' | 'ice';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

// ---------------------------------------------------------------------------
// Class
// ---------------------------------------------------------------------------

export class PeerNetwork {
  private terminalCode: string | null = null;
  private socket: Socket | null = null;
  private peers = new Map<string, RTCPeerConnection>();
  private dataChannels = new Map<string, RTCDataChannel>();
  private handlers = new Map<string, MessageHandler[]>();
  private channel: BroadcastChannel | null = null;

  // Platform-injected WebRTC constructors (optional)
  private _RTCPeerConnection: typeof RTCPeerConnection | undefined;
  private _RTCSessionDescription: typeof RTCSessionDescription | undefined;
  private _RTCIceCandidate: typeof RTCIceCandidate | undefined;

  constructor(config?: PeerNetworkConfig) {
    this._RTCPeerConnection = config?.RTCPeerConnection;
    this._RTCSessionDescription = config?.RTCSessionDescription;
    this._RTCIceCandidate = config?.RTCIceCandidate;
    this._setupBroadcastChannel();
  }

  // -- Init -----------------------------------------------------------------

  init(socket: Socket, terminalCode: string): void {
    this.socket = socket;
    this.terminalCode = terminalCode;
    this._setupSocketSignaling();
  }

  // -- BroadcastChannel -----------------------------------------------------

  private _setupBroadcastChannel(): void {
    if (typeof BroadcastChannel === 'undefined') return;
    this.channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    this.channel.onmessage = (e: MessageEvent<PeerMessage>) => {
      const msg = e.data;
      if (msg && msg.from !== this.terminalCode) {
        this._dispatch(msg);
      }
    };
  }

  // -- WebRTC signaling via Socket.IO ---------------------------------------

  private _setupSocketSignaling(): void {
    if (!this.socket) return;

    this.socket.on(
      'terminal:peer-signal',
      async ({ from, signal }: { from: string; signal: SignalMessage }) => {
        try {
          await this._handleSignal(from, signal);
        } catch (err: any) {
          console.warn('[PeerNetwork] signal error:', err.message);
        }
      },
    );

    this.socket.on(
      'terminal:peer-joined',
      ({ terminalCode }: { terminalCode: string }) => {
        if (terminalCode && terminalCode !== this.terminalCode) {
          this._initiateConnection(terminalCode).catch((err: any) =>
            console.warn('[PeerNetwork] initiate error:', err.message),
          );
        }
      },
    );

    this.socket.on(
      'terminal:peer-left',
      ({ terminalCode }: { terminalCode: string }) => {
        this._removePeer(terminalCode);
      },
    );
  }

  // -- WebRTC: initiator side -----------------------------------------------

  private async _initiateConnection(targetCode: string): Promise<void> {
    if (this.peers.has(targetCode)) return;

    const RTC = this._getRTCPeerConnection();
    if (!RTC) return; // WebRTC not available on this platform

    const pc = this._createPC(targetCode);
    const dc = pc.createDataChannel('pos_sync', { ordered: true });
    this._attachDataChannel(targetCode, dc);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this._sendSignal(targetCode, { type: 'offer', sdp: offer });
  }

  // -- WebRTC: responder side -----------------------------------------------

  private async _handleSignal(
    fromCode: string,
    signal: SignalMessage,
  ): Promise<void> {
    const RTC = this._getRTCPeerConnection();
    if (!RTC) return;

    if (signal.type === 'offer') {
      let pc = this.peers.get(fromCode);
      if (!pc) pc = this._createPC(fromCode);

      pc.ondatachannel = (e) => this._attachDataChannel(fromCode, e.channel);

      const SDP = this._RTCSessionDescription ?? globalThis.RTCSessionDescription;
      await pc.setRemoteDescription(new SDP(signal.sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this._sendSignal(fromCode, { type: 'answer', sdp: answer });
    } else if (signal.type === 'answer') {
      const pc = this.peers.get(fromCode);
      if (pc) {
        const SDP = this._RTCSessionDescription ?? globalThis.RTCSessionDescription;
        await pc.setRemoteDescription(new SDP(signal.sdp));
      }
    } else if (signal.type === 'ice') {
      const pc = this.peers.get(fromCode);
      if (pc && signal.candidate) {
        const ICE = this._RTCIceCandidate ?? globalThis.RTCIceCandidate;
        await pc.addIceCandidate(new ICE(signal.candidate));
      }
    }
  }

  // -- RTCPeerConnection factory --------------------------------------------

  private _getRTCPeerConnection(): (typeof RTCPeerConnection) | undefined {
    return (
      this._RTCPeerConnection ??
      (typeof globalThis.RTCPeerConnection !== 'undefined'
        ? globalThis.RTCPeerConnection
        : undefined)
    );
  }

  private _createPC(peerCode: string): RTCPeerConnection {
    const RTC = this._getRTCPeerConnection()!;
    const pc = new RTC({ iceServers: ICE_SERVERS });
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

  private _attachDataChannel(peerCode: string, dc: RTCDataChannel): void {
    this.dataChannels.set(peerCode, dc);
    dc.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data as string) as PeerMessage;
        this._dispatch(msg);
      } catch {
        // malformed message — ignore
      }
    };
    dc.onclose = () => this.dataChannels.delete(peerCode);
    dc.onerror = (err) => console.warn('[PeerNetwork] DataChannel error:', err);
  }

  private _removePeer(peerCode: string): void {
    this.peers.get(peerCode)?.close();
    this.peers.delete(peerCode);
    this.dataChannels.delete(peerCode);
  }

  private _sendSignal(targetCode: string, signal: SignalMessage): void {
    if (this.socket?.connected) {
      this.socket.emit('terminal:peer-signal', { to: targetCode, signal });
    }
  }

  // -- Messaging ------------------------------------------------------------

  /** Broadcast a message to all peers (BroadcastChannel + open WebRTC channels). */
  broadcast(type: string, data: any): void {
    const msg: PeerMessage = {
      type,
      data,
      from: this.terminalCode!,
      timestamp: Date.now(),
    };

    // Same-browser tabs
    try {
      this.channel?.postMessage(msg);
    } catch {
      // BroadcastChannel unavailable
    }

    // Cross-device peers
    const raw = JSON.stringify(msg);
    for (const [, dc] of this.dataChannels) {
      if (dc.readyState === 'open') {
        try {
          dc.send(raw);
        } catch {
          // channel closing — ignore
        }
      }
    }
  }

  /** Send a message to a specific peer only. */
  sendTo(targetCode: string, type: string, data: any): void {
    const msg: PeerMessage = {
      type,
      data,
      from: this.terminalCode!,
      timestamp: Date.now(),
    };
    const dc = this.dataChannels.get(targetCode);
    if (dc?.readyState === 'open') {
      try {
        dc.send(JSON.stringify(msg));
      } catch {
        // channel closing
      }
    }
  }

  private _dispatch(msg: PeerMessage): void {
    const handlers = this.handlers.get(msg.type) ?? [];
    for (const fn of handlers) {
      try {
        fn(msg.data, msg.from);
      } catch {
        // handler threw — swallow
      }
    }
  }

  // -- Public API -----------------------------------------------------------

  /** Listen for a message type. Returns unsubscribe fn. */
  on(type: string, handler: MessageHandler): () => void {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type)!.push(handler);
    return () => {
      const arr = this.handlers.get(type) ?? [];
      this.handlers.set(type, arr.filter((h) => h !== handler));
    };
  }

  /** Returns list of peer terminal codes with open DataChannels. */
  getConnectedPeers(): string[] {
    return Array.from(this.dataChannels.entries())
      .filter(([, dc]) => dc.readyState === 'open')
      .map(([code]) => code);
  }

  isConnectedTo(peerCode: string): boolean {
    return this.dataChannels.get(peerCode)?.readyState === 'open' ?? false;
  }

  destroy(): void {
    try {
      this.channel?.close();
    } catch {
      // ignore
    }
    this.channel = null;

    for (const [, pc] of this.peers) {
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
    this.peers.clear();
    this.dataChannels.clear();
    this.handlers.clear();
  }
}

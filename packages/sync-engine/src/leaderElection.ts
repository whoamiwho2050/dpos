/**
 * Leader Election — Bully Algorithm (TypeScript port)
 *
 * Topology:
 *   - Online  -> coordinates via Socket.IO (server relays messages)
 *   - Offline -> coordinates via BroadcastChannel (same browser/origin)
 *                BroadcastChannel is unavailable in React Native, so the
 *                local channel is created conditionally.
 *
 * Priority rule: lower terminal ID wins (older terminals are more stable).
 */

import type { Socket } from 'socket.io-client';

const ELECTION_TIMEOUT_MS = 1500;
const CHANNEL_NAME = 'tkawa_leader_election';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface LeaderState {
  isLeader: boolean;
  leaderId: number | null;
  leaderCode: string | null;
  terminalId: number | null;
}

interface ElectionMessage {
  type: 'ELECTION' | 'VICTORY';
  from?: number;
  fromCode?: string;
  id?: number;
  code?: string;
}

type LeaderChangeHandler = (state: LeaderState) => void;

// ---------------------------------------------------------------------------
// Class
// ---------------------------------------------------------------------------

export class LeaderElection {
  private terminalId: number | null = null;
  private terminalCode: string | null = null;
  private _isLeader = false;
  private currentLeaderId: number | null = null;
  private currentLeaderCode: string | null = null;
  private electionTimer: ReturnType<typeof setTimeout> | null = null;
  private socket: Socket | null = null;
  private channel: BroadcastChannel | null = null;
  private listeners: LeaderChangeHandler[] = [];

  constructor() {
    this._setupBroadcastChannel();
  }

  /**
   * Call once after terminal is registered and socket is ready.
   */
  init(terminalId: number, terminalCode: string, socket: Socket): void {
    this.terminalId = terminalId;
    this.terminalCode = terminalCode;
    this.socket = socket;
    this._setupSocketEvents();
  }

  // -- BroadcastChannel (offline / same origin) -----------------------------

  private _setupBroadcastChannel(): void {
    if (typeof BroadcastChannel === 'undefined') return;
    this.channel = new BroadcastChannel(CHANNEL_NAME);
    this.channel.onmessage = (e: MessageEvent<ElectionMessage>) =>
      this._handleMessage(e.data);
  }

  // -- Socket.IO (online) ---------------------------------------------------

  private _setupSocketEvents(): void {
    if (!this.socket) return;

    this.socket.on(
      'terminal:leader-elected',
      ({ leaderId, leaderCode }: { leaderId: number; leaderCode: string }) => {
        this._applyLeader(leaderId, leaderCode);
      },
    );

    this.socket.on('terminal:start-election', () => {
      this.startElection();
    });

    this.socket.on('terminal:election-msg', (msg: ElectionMessage) => {
      this._handleMessage(msg);
    });
  }

  // -- Core election logic --------------------------------------------------

  /**
   * Kick off a Bully election.
   * Any terminal that hasn't heard a VICTORY within ELECTION_TIMEOUT_MS
   * assumes it has the highest priority and claims leadership.
   */
  startElection(): void {
    if (this.terminalId == null) return;
    if (this.electionTimer) clearTimeout(this.electionTimer);

    const msg: ElectionMessage = {
      type: 'ELECTION',
      from: this.terminalId,
      fromCode: this.terminalCode!,
    };
    this._send(msg);

    // Wait for a higher-priority terminal to respond
    this.electionTimer = setTimeout(() => {
      this._claimLeadership();
    }, ELECTION_TIMEOUT_MS);
  }

  private _handleMessage(msg: ElectionMessage): void {
    if (this.terminalId == null) return;

    switch (msg.type) {
      case 'ELECTION': {
        // If we have higher priority (lower ID), override the election
        if (this.terminalId < msg.from!) {
          if (this.electionTimer) clearTimeout(this.electionTimer);
          const response: ElectionMessage = {
            type: 'ELECTION',
            from: this.terminalId,
            fromCode: this.terminalCode!,
          };
          this._send(response);
          this.electionTimer = setTimeout(
            () => this._claimLeadership(),
            ELECTION_TIMEOUT_MS,
          );
        }
        break;
      }

      case 'VICTORY': {
        if (this.electionTimer) clearTimeout(this.electionTimer);
        this._applyLeader(msg.id!, msg.code!);
        break;
      }
    }
  }

  private _claimLeadership(): void {
    this._isLeader = true;
    this.currentLeaderId = this.terminalId;
    this.currentLeaderCode = this.terminalCode;

    const victory: ElectionMessage = {
      type: 'VICTORY',
      id: this.terminalId!,
      code: this.terminalCode!,
    };
    this._send(victory);

    // Also tell server so it can update the DB and relay to other devices
    if (this.socket?.connected) {
      this.socket.emit('terminal:leader-claim', {
        terminalId: this.terminalId,
        terminalCode: this.terminalCode,
      });
    }

    this._notify();
  }

  private _applyLeader(leaderId: number, leaderCode: string): void {
    if (this.electionTimer) clearTimeout(this.electionTimer);
    const wasLeader = this._isLeader;
    this._isLeader = leaderId === this.terminalId;
    this.currentLeaderId = leaderId;
    this.currentLeaderCode = leaderCode;

    if (wasLeader !== this._isLeader) {
      this._notify();
    }
  }

  // -- Messaging helpers ----------------------------------------------------

  private _send(msg: ElectionMessage): void {
    // BroadcastChannel covers same-browser tabs
    try {
      this.channel?.postMessage(msg);
    } catch {
      // BroadcastChannel unavailable or closed
    }

    // Socket.IO covers cross-device (server relays to tenant room)
    if (this.socket?.connected) {
      this.socket.emit('terminal:election-msg', msg);
    }
  }

  // -- Public API -----------------------------------------------------------

  /** Subscribe to leader changes. Returns unsubscribe fn. */
  onChange(fn: LeaderChangeHandler): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  /** Alias for onChange, matches SyncEventType naming */
  on(_event: 'leader-elected', handler: LeaderChangeHandler): () => void {
    return this.onChange(handler);
  }

  isLeader(): boolean {
    return this._isLeader;
  }

  getLeaderId(): number | null {
    return this.currentLeaderId;
  }

  getState(): LeaderState {
    return {
      isLeader: this._isLeader,
      leaderId: this.currentLeaderId,
      leaderCode: this.currentLeaderCode,
      terminalId: this.terminalId,
    };
  }

  destroy(): void {
    if (this.electionTimer) clearTimeout(this.electionTimer);
    try {
      this.channel?.close();
    } catch {
      // ignore
    }
    this.channel = null;
    this.listeners = [];
  }

  private _notify(): void {
    const state = this.getState();
    for (const fn of this.listeners) {
      try {
        fn(state);
      } catch {
        // listener threw — swallow
      }
    }
  }
}

/**
 * Leader Election — Bully Algorithm
 *
 * Topology:
 *   - Online  → coordinates via Socket.IO (server relays messages)
 *   - Offline → coordinates via BroadcastChannel (same browser/origin)
 *
 * Priority rule: lower terminal ID wins (older terminals are more stable).
 *
 * Usage:
 *   import leaderElection from './leaderElection';
 *   leaderElection.init(terminalId, terminalCode, socket);
 *   leaderElection.onChange(({ isLeader, leaderId }) => { ... });
 *   leaderElection.startElection();
 */

const ELECTION_TIMEOUT_MS = 1500;
const CHANNEL_NAME = 'tkawa_leader_election';

class LeaderElection {
  constructor() {
    this.terminalId = null;
    this.terminalCode = null;
    this.isLeader = false;
    this.currentLeaderId = null;
    this.currentLeaderCode = null;
    this.electionTimer = null;
    this.socket = null;
    this.channel = null;
    this.listeners = [];

    this._setupBroadcastChannel();
  }

  /**
   * Call once after terminal is registered and socket is ready.
   */
  init(terminalId, terminalCode, socket) {
    this.terminalId = terminalId;
    this.terminalCode = terminalCode;
    this.socket = socket;
    this._setupSocketEvents();
  }

  // ─── BroadcastChannel (offline / same origin) ───────────────────────────

  _setupBroadcastChannel() {
    if (typeof BroadcastChannel === 'undefined') return;
    this.channel = new BroadcastChannel(CHANNEL_NAME);
    this.channel.onmessage = (e) => this._handleMessage(e.data);
  }

  // ─── Socket.IO (online) ──────────────────────────────────────────────────

  _setupSocketEvents() {
    if (!this.socket) return;

    // Server tells us who the current leader is
    this.socket.on('terminal:leader-elected', ({ leaderId, leaderCode }) => {
      this._applyLeader(leaderId, leaderCode);
    });

    // Server asks terminals to elect a new leader (e.g. old leader disconnected)
    this.socket.on('terminal:start-election', () => {
      this.startElection();
    });

    // Relay: another terminal's BroadcastChannel-style message forwarded via socket
    this.socket.on('terminal:election-msg', (msg) => {
      this._handleMessage(msg);
    });
  }

  // ─── Core election logic ─────────────────────────────────────────────────

  /**
   * Kick off a Bully election.
   * Any terminal that hasn't heard a VICTORY within ELECTION_TIMEOUT_MS
   * assumes it has the highest priority and claims leadership.
   */
  startElection() {
    if (!this.terminalId) return;
    clearTimeout(this.electionTimer);

    const msg = { type: 'ELECTION', from: this.terminalId, fromCode: this.terminalCode };
    this._send(msg);

    // Wait for a higher-priority terminal to respond
    this.electionTimer = setTimeout(() => {
      // No one outbid us — we win
      this._claimLeadership();
    }, ELECTION_TIMEOUT_MS);
  }

  _handleMessage(msg) {
    if (!this.terminalId) return;

    switch (msg.type) {
      case 'ELECTION': {
        // If I have higher priority (lower ID), override the election
        if (this.terminalId < msg.from) {
          clearTimeout(this.electionTimer);
          // Respond with our own election to suppress theirs
          const response = { type: 'ELECTION', from: this.terminalId, fromCode: this.terminalCode };
          this._send(response);
          // Then claim after timeout if no one beats us
          this.electionTimer = setTimeout(() => this._claimLeadership(), ELECTION_TIMEOUT_MS);
        }
        break;
      }

      case 'VICTORY': {
        clearTimeout(this.electionTimer);
        this._applyLeader(msg.id, msg.code);
        break;
      }

      default:
        break;
    }
  }

  _claimLeadership() {
    this.isLeader = true;
    this.currentLeaderId = this.terminalId;
    this.currentLeaderCode = this.terminalCode;

    const victory = { type: 'VICTORY', id: this.terminalId, code: this.terminalCode };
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

  _applyLeader(leaderId, leaderCode) {
    clearTimeout(this.electionTimer);
    const wasLeader = this.isLeader;
    this.isLeader = leaderId === this.terminalId;
    this.currentLeaderId = leaderId;
    this.currentLeaderCode = leaderCode;

    if (wasLeader !== this.isLeader) {
      this._notify();
    }
  }

  // ─── Messaging helpers ────────────────────────────────────────────────────

  _send(msg) {
    // BroadcastChannel covers same-browser tabs
    try { this.channel?.postMessage(msg); } catch (_) {}

    // Socket.IO covers cross-device (server relays to tenant room)
    if (this.socket?.connected) {
      this.socket.emit('terminal:election-msg', msg);
    }
  }

  // ─── Public API ───────────────────────────────────────────────────────────

  /** Subscribe to leader changes. Returns unsubscribe fn. */
  onChange(fn) {
    this.listeners.push(fn);
    return () => { this.listeners = this.listeners.filter((l) => l !== fn); };
  }

  getState() {
    return {
      isLeader: this.isLeader,
      leaderId: this.currentLeaderId,
      leaderCode: this.currentLeaderCode,
      terminalId: this.terminalId,
    };
  }

  _notify() {
    const state = this.getState();
    this.listeners.forEach((fn) => fn(state));
  }
}

const leaderElection = new LeaderElection();
export default leaderElection;

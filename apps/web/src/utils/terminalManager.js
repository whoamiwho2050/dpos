/**
 * Terminal Manager
 * Manages terminal registration, identification, heartbeat, and order-ID generation.
 *
 * Each terminal gets a short prefix (T1, T2 …) assigned by the server on registration.
 * Offline order IDs are built as: {prefix}-{YYYYMMDD}-{seq}  e.g. T1-20260406-003
 */

import api from '../api';
import leaderElection from './leaderElection';
import peerNetwork from './peerNetwork';

const HEARTBEAT_INTERVAL_MS = 10_000; // 10 s

class TerminalManager {
  constructor() {
    this.terminalCode  = localStorage.getItem('terminal_code') || null;
    this.deviceId      = this._getOrCreateDeviceId();
    this.terminalId    = parseInt(localStorage.getItem('terminal_id') || '0', 10) || null;
    this.orderPrefix   = localStorage.getItem('terminal_order_prefix') || null;
    this.registered    = false;
    this.isLeader      = false;
    this.peers         = []; // online peer terminals in the same tenant

    this._heartbeatTimer = null;
    this._orderSeq = parseInt(localStorage.getItem('terminal_order_seq') || '0', 10);
  }

  // ─── Device identity ───────────────────────────────────────────────────────

  _getOrCreateDeviceId() {
    let id = localStorage.getItem('device_id');
    if (!id) {
      id = `device_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      localStorage.setItem('device_id', id);
    }
    return id;
  }

  // ─── Registration ──────────────────────────────────────────────────────────

  async registerTerminal(tenantId, terminalName = null) {
    try {
      const { data } = await api.post('/terminals/register', {
        device_id:     this.deviceId,
        terminal_name: terminalName,
        tenant_id:     tenantId,
      });

      this._applyRegistration(data);
      return data;
    } catch (error) {
      console.error('[TerminalManager] Registration failed:', error);
      throw error;
    }
  }

  _applyRegistration(data) {
    if (data.terminal_code) {
      localStorage.setItem('terminal_code', data.terminal_code);
      this.terminalCode = data.terminal_code;
    }
    if (data.id) {
      localStorage.setItem('terminal_id', String(data.id));
      this.terminalId = data.id;
    }
    if (data.order_prefix) {
      localStorage.setItem('terminal_order_prefix', data.order_prefix);
      this.orderPrefix = data.order_prefix;
    }
    this.registered = true;
  }

  // ─── Heartbeat ─────────────────────────────────────────────────────────────

  /**
   * Start sending heartbeats to the server.
   * The server responds with the current list of online peers.
   * Pass a Socket.IO socket instance for full leader-election + P2P support.
   */
  startHeartbeat(socket = null) {
    if (this._heartbeatTimer) return; // already running

    if (socket && this.terminalId) {
      // Join terminal-specific socket room so server can relay P2P signals
      socket.emit('terminal:join', {
        terminalId:   this.terminalId,
        terminalCode: this.terminalCode,
      });

      // Wire leader election + peer network
      leaderElection.init(this.terminalId, this.terminalCode, socket);
      peerNetwork.init(socket, this.terminalCode);

      leaderElection.onChange(({ isLeader }) => {
        this.isLeader = isLeader;
      });
    }

    const beat = async () => {
      try {
        const { data } = await api.post('/terminals/heartbeat', {
          terminal_code: this.terminalCode,
          device_id:     this.deviceId,
        });

        this.peers = data.peers || [];

        // Assign values the server returned (first heartbeat after setup)
        if (data.terminal_id && !this.terminalId) {
          localStorage.setItem('terminal_id', String(data.terminal_id));
          this.terminalId = data.terminal_id;
        }
        if (data.terminal_code && !this.terminalCode) {
          localStorage.setItem('terminal_code', data.terminal_code);
          this.terminalCode = data.terminal_code;
        }
        if (data.order_prefix && !this.orderPrefix) {
          localStorage.setItem('terminal_order_prefix', data.order_prefix);
          this.orderPrefix = data.order_prefix;
        }
      } catch (_) {
        // Server unreachable — heartbeat silently fails
        // syncManager detects this via checkConnection()
      }
    };

    beat(); // immediate first beat
    this._heartbeatTimer = setInterval(beat, HEARTBEAT_INTERVAL_MS);
  }

  stopHeartbeat() {
    clearInterval(this._heartbeatTimer);
    this._heartbeatTimer = null;
  }

  // ─── Offline order ID generation ───────────────────────────────────────────

  /**
   * Generate a unique, terminal-scoped offline order ID.
   * Format: T1-20260406-001
   */
  generateOfflineOrderId() {
    this._orderSeq++;
    localStorage.setItem('terminal_order_seq', String(this._orderSeq));

    const prefix = this.orderPrefix || 'TX';
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const seq = String(this._orderSeq).padStart(3, '0');
    return `${prefix}-${date}-${seq}`;
  }

  // ─── Headers for API calls ──────────────────────────────────────────────────

  getHeaders() {
    const headers = {};
    if (this.terminalCode) headers['X-Terminal-Code'] = this.terminalCode;
    if (this.deviceId)     headers['X-Device-ID']     = this.deviceId;
    return headers;
  }

  // ─── State helpers ──────────────────────────────────────────────────────────

  isRegistered() {
    return this.registered || !!this.terminalCode;
  }

  clearRegistration() {
    localStorage.removeItem('terminal_code');
    localStorage.removeItem('terminal_id');
    localStorage.removeItem('terminal_order_prefix');
    this.terminalCode = null;
    this.terminalId   = null;
    this.orderPrefix  = null;
    this.registered   = false;
    this.stopHeartbeat();
  }

  getTerminalInfo() {
    return {
      terminalCode: this.terminalCode,
      terminalId:   this.terminalId,
      deviceId:     this.deviceId,
      orderPrefix:  this.orderPrefix,
      isRegistered: this.isRegistered(),
      isLeader:     this.isLeader,
      peers:        this.peers,
    };
  }
}

const terminalManager = new TerminalManager();
export default terminalManager;

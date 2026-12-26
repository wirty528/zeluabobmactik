/**
 * zeluabobmactik — WebRTC мультиплеер поверх PeerJS (бесплатный сигналинг).
 */
(function () {
  const PREFIX = 'zeluabobmactik-b1-';
  const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function makeCode() {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CHARS[Math.floor(Math.random() * CHARS.length)];
    }
    return code;
  }

  class NetClient {
    constructor(handlers = {}) {
      this.handlers = handlers;
      this.peer = null;
      this.conn = null;
      this.role = null;
      this.roomCode = '';
      this.connected = false;
      this.pingMs = 0;
      this._pingTimer = null;
      this._connectTimeout = null;
    }

    isAvailable() {
      return typeof window.Peer !== 'undefined';
    }

    createRoom(onCode, onError) {
      this.disconnect();
      if (!this.isAvailable()) {
        onError && onError('Модуль сети не загрузился. Проверь подключение к интернету.');
        return;
      }

      this.role = 'host';
      this.roomCode = makeCode();
      const peerId = PREFIX + this.roomCode;

      this.peer = new Peer(peerId, {
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:global.stun.twilio.com:3478' }
          ]
        }
      });

      this.peer.on('open', () => onCode && onCode(this.roomCode));
      this.peer.on('connection', (conn) => {
        if (this.conn && this.conn.open) { conn.close(); return; }
        this._attachConn(conn);
      });
      this.peer.on('error', (err) => {
        if (err && err.type === 'unavailable-id') {
          this.createRoom(onCode, onError);
          return;
        }
        onError && onError(this._formatErr(err));
      });
    }

    joinRoom(rawCode, onError) {
      this.disconnect();
      if (!this.isAvailable()) {
        onError && onError('Модуль сети не загрузился. Проверь подключение к интернету.');
        return;
      }

      const code = (rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
      if (code.length !== 4) {
        onError && onError('Введи 4 символа кода комнаты.');
        return;
      }

      this.role = 'guest';
      this.roomCode = code;

      this.peer = new Peer(undefined, {
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:global.stun.twilio.com:3478' }
          ]
        }
      });

      this.peer.on('open', () => {
        const conn = this.peer.connect(PREFIX + code, {
          reliable: false,
          serialization: 'json'
        });
        this._attachConn(conn);

        this._clearTimeout();
        this._connectTimeout = setTimeout(() => {
          if (!this.connected) {
            onError && onError('Не удалось подключиться. Проверь код или пересоздай комнату.');
            this.disconnect();
          }
        }, 10000);
      });

      this.peer.on('error', (err) => {
        this._clearTimeout();
        onError && onError(this._formatErr(err));
      });
    }

    _formatErr(err) {
      if (!err) return 'Ошибка сети.';
      if (err.type === 'peer-unavailable') return 'Комната не найдена. Проверь 4-значный код.';
      if (err.type === 'network' || err.type === 'server-error') return 'Нет связи с сигнальным сервером.';
      return 'Ошибка сети: ' + (err.type || err.message || 'неизвестно');
    }

    _attachConn(conn) {
      this.conn = conn;
      conn.on('open', () => {
        this._clearTimeout();
        this.connected = true;
        this._startPing();
        this.handlers.onConnect && this.handlers.onConnect(this.role);
      });
      conn.on('data', (data) => {
        if (!data || typeof data !== 'object') return;
        if (data.t === 'ping') { this.send({ t: 'pong', ts: data.ts }); return; }
        if (data.t === 'pong') {
          this.pingMs = Math.max(1, Math.round(performance.now() - data.ts));
          this.handlers.onPing && this.handlers.onPing(this.pingMs);
          return;
        }
        this.handlers.onData && this.handlers.onData(data);
      });
      conn.on('close', () => {
        const wasConnected = this.connected;
        this.connected = false;
        this._stopPing();
        if (wasConnected) this.handlers.onDisconnect && this.handlers.onDisconnect();
      });
      conn.on('error', () => {
        this.handlers.onError && this.handlers.onError('Потеряна связь с игроком.');
      });
    }

    send(obj) {
      if (this.conn && this.conn.open) {
        try { this.conn.send(obj); } catch (_) {}
      }
    }

    _startPing() {
      this._stopPing();
      this._pingTimer = setInterval(() => {
        if (this.connected) this.send({ t: 'ping', ts: performance.now() });
      }, 1500);
    }

    _stopPing() {
      if (this._pingTimer) { clearInterval(this._pingTimer); this._pingTimer = null; }
    }

    _clearTimeout() {
      if (this._connectTimeout) { clearTimeout(this._connectTimeout); this._connectTimeout = null; }
    }

    disconnect() {
      this._clearTimeout();
      this._stopPing();
      this.connected = false;
      if (this.conn) { try { this.conn.close(); } catch (_) {} this.conn = null; }
      if (this.peer) { try { this.peer.destroy(); } catch (_) {} this.peer = null; }
      this.role = null;
      this.roomCode = '';
    }
  }

  window.NetClient = NetClient;
})();

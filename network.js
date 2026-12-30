/**
 * zeluabobmactik — быстрый и стабильный мультиплеер поверх WebSocket (MQTT 3.1.1 over WSS).
 * - Работает без внешних библиотек (0 зависимостей, не зависит от unpkg.com и PeerJS).
 * - Пробивает любой мобильный интернет, раздачу с телефона и строгий NAT (порт 443/WSS).
 * - Автоматический перебор 3 бесплатных публичных брокеров (EMQX, HiveMQ, Mosquitto).
 * - Первый символ 4-значного кода кодирует выбранный брокер, чтобы друг подключился мгновенно.
 */
(function () {
  const BROKERS = [
    { name: 'HiveMQ',    url: 'wss://broker.hivemq.com:8884/mqtt',   firstChars: 'JKLMNPQR' },
    { name: 'EMQX',      url: 'wss://broker.emqx.io:8084/mqtt',      firstChars: 'ABCDEFGH' },
    { name: 'Mosquitto', url: 'wss://test.mosquitto.org:8081/mqtt',  firstChars: 'STUVWXYZ' }
  ];
  const BODY_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const TOPIC_ROOT = 'zeluabobmactik/v2/';

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  function makeCodeForBroker(brokerIdx) {
    const firstPool = BROKERS[brokerIdx].firstChars;
    let code = firstPool[Math.floor(Math.random() * firstPool.length)];
    for (let i = 0; i < 3; i++) {
      code += BODY_CHARS[Math.floor(Math.random() * BODY_CHARS.length)];
    }
    return code;
  }

  function brokerIndexFromCode(code) {
    const ch = (code || '')[0] || '';
    for (let i = 0; i < BROKERS.length; i++) {
      if (BROKERS[i].firstChars.includes(ch)) return i;
    }
    return 0;
  }

  function makeClientId() {
    return 'zb_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  // ==================== МИНИ-КЛИЕНТ MQTT 3.1.1 OVER WEBSOCKET ====================
  function encodeVarInt(n) {
    const out = [];
    do {
      let b = n % 128;
      n = Math.floor(n / 128);
      if (n > 0) b |= 0x80;
      out.push(b);
    } while (n > 0);
    return out;
  }

  function encodeStr(str) {
    const bytes = encoder.encode(str);
    const out = new Uint8Array(2 + bytes.length);
    out[0] = (bytes.length >> 8) & 0xff;
    out[1] = bytes.length & 0xff;
    out.set(bytes, 2);
    return out;
  }

  function concatBytes(parts) {
    let total = 0;
    for (const p of parts) total += p.length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const p of parts) {
      out.set(p, offset);
      offset += p.length;
    }
    return out;
  }

  function buildConnectPacket(clientId) {
    const vh = new Uint8Array([0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, 0x04, 0x02, 0x00, 0x3c]);
    const payload = encodeStr(clientId);
    const remLen = encodeVarInt(vh.length + payload.length);
    return concatBytes([new Uint8Array([0x10]), new Uint8Array(remLen), vh, payload]);
  }

  function buildSubscribePacket(packetId, topic) {
    const vh = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
    const tBytes = encodeStr(topic);
    const qos = new Uint8Array([0x00]);
    const remLen = encodeVarInt(vh.length + tBytes.length + 1);
    return concatBytes([new Uint8Array([0x82]), new Uint8Array(remLen), vh, tBytes, qos]);
  }

  function buildPublishPacket(topic, jsonStr) {
    const tBytes = encodeStr(topic);
    const pBytes = encoder.encode(jsonStr);
    const remLen = encodeVarInt(tBytes.length + pBytes.length);
    return concatBytes([new Uint8Array([0x30]), new Uint8Array(remLen), tBytes, pBytes]);
  }

  class MiniMqtt {
    constructor(url, clientId, { onReady, onMessage, onClose, onError }) {
      this.url = url;
      this.clientId = clientId;
      this.onReady = onReady;
      this.onMessage = onMessage;
      this.onClose = onClose;
      this.onError = onError;
      this.ws = null;
      this.ready = false;
      this.closed = false;
      this.buf = new Uint8Array(0);
      this.keepAliveTimer = null;
      this.packetId = 1;
      this._connect();
    }

    _connect() {
      try {
        this.ws = new WebSocket(this.url, 'mqtt');
        this.ws.binaryType = 'arraybuffer';
      } catch (e) {
        this.onError && this.onError(e);
        return;
      }

      this.ws.onopen = () => {
        if (this.closed) return;
        this.ws.send(buildConnectPacket(this.clientId));
      };

      this.ws.onmessage = (ev) => {
        if (this.closed || !(ev.data instanceof ArrayBuffer)) return;
        const chunk = new Uint8Array(ev.data);
        const merged = new Uint8Array(this.buf.length + chunk.length);
        merged.set(this.buf, 0);
        merged.set(chunk, this.buf.length);
        this.buf = merged;
        this._drain();
      };

      this.ws.onerror = () => {
        if (!this.closed) this.onError && this.onError(new Error('ws-error'));
      };

      this.ws.onclose = () => {
        this._stopKeepAlive();
        const wasReady = this.ready;
        this.ready = false;
        if (!this.closed) this.onClose && this.onClose(wasReady);
      };
    }

    _drain() {
      while (this.buf.length >= 2) {
        const headerByte = this.buf[0];
        let mult = 1;
        let remLen = 0;
        let idx = 1;
        let encodedByte = 0;
        let completeLen = false;

        while (idx < this.buf.length && idx <= 4) {
          encodedByte = this.buf[idx++];
          remLen += (encodedByte & 0x7f) * mult;
          mult *= 128;
          if ((encodedByte & 0x80) === 0) {
            completeLen = true;
            break;
          }
        }
        if (!completeLen) return;
        if (this.buf.length < idx + remLen) return;

        const body = this.buf.subarray(idx, idx + remLen);
        this.buf = this.buf.subarray(idx + remLen);

        const pktType = headerByte >> 4;
        if (pktType === 2) {
          // CONNACK
          if (body.length >= 2 && body[1] === 0) {
            this.ready = true;
            this._startKeepAlive();
            this.onReady && this.onReady();
          } else {
            this.onError && this.onError(new Error('connack-refused'));
          }
        } else if (pktType === 3) {
          // PUBLISH
          if (body.length >= 2) {
            const tLen = (body[0] << 8) | body[1];
            const qos = (headerByte >> 1) & 0x03;
            const payloadStart = 2 + tLen + (qos > 0 ? 2 : 0);
            if (payloadStart <= body.length) {
              const payloadStr = decoder.decode(body.subarray(payloadStart));
              this.onMessage && this.onMessage(payloadStr);
            }
          }
        }
      }
    }

    subscribe(topic) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(buildSubscribePacket(this.packetId++, topic));
      }
    }

    publish(topic, obj) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN && this.ready) {
        try {
          this.ws.send(buildPublishPacket(topic, JSON.stringify(obj)));
        } catch (_) {}
      }
    }

    _startKeepAlive() {
      this._stopKeepAlive();
      this.keepAliveTimer = setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          try { this.ws.send(new Uint8Array([0xc0, 0x00])); } catch (_) {}
        }
      }, 24000);
    }

    _stopKeepAlive() {
      if (this.keepAliveTimer) {
        clearInterval(this.keepAliveTimer);
        this.keepAliveTimer = null;
      }
    }

    close() {
      this.closed = true;
      this.ready = false;
      this._stopKeepAlive();
      if (this.ws) {
        try { this.ws.close(); } catch (_) {}
        this.ws = null;
      }
    }
  }

  // ==================== СЕТЕВОЙ КЛИЕНТ ИГРЫ ====================
  class NetClient {
    constructor(handlers = {}) {
      this.handlers = handlers;
      this.mqtt = null;
      this.role = null;
      this.roomCode = '';
      this.clientId = '';
      this.peerId = '';
      this.connected = false;
      this.pingMs = 0;
      this.pubTopic = '';
      this.subTopic = '';
      this._pingTimer = null;
      this._helloTimer = null;
      this._watchdogTimer = null;
      this._connectTimeout = null;
      this._lastRx = 0;
    }

    isAvailable() {
      return typeof window.WebSocket !== 'undefined';
    }

    createRoom(onCode, onError) {
      this.disconnect();
      if (!this.isAvailable()) {
        onError && onError('[ERR-01] Браузер не поддерживает WebSocket. Обнови Safari/Chrome.');
        return;
      }
      this.role = 'host';
      this.clientId = makeClientId();
      this._tryCreateOnBroker(0, onCode, onError);
    }

    _tryCreateOnBroker(idx, onCode, onError) {
      if (idx >= BROKERS.length) {
        onError && onError('[ERR-03] Ни один сервер (EMQX/HiveMQ/Mosquitto) не ответил. Проверь интернет или VPN.');
        return;
      }
      const broker = BROKERS[idx];
      const code = makeCodeForBroker(idx);
      let settled = false;

      const failAndNext = () => {
        if (settled) return;
        settled = true;
        this._clearTimeout();
        if (this.mqtt) { this.mqtt.close(); this.mqtt = null; }
        this._tryCreateOnBroker(idx + 1, onCode, onError);
      };

      this._connectTimeout = setTimeout(failAndNext, 4500);

      this.mqtt = new MiniMqtt(broker.url, this.clientId, {
        onReady: () => {
          if (settled) return;
          settled = true;
          this._clearTimeout();
          this.roomCode = code;
          this.pubTopic = TOPIC_ROOT + code + '/h2g';
          this.subTopic = TOPIC_ROOT + code + '/g2h';
          this.mqtt.subscribe(this.subTopic);
          onCode && onCode(code);
        },
        onMessage: (raw) => this._handleRaw(raw),
        onError: () => {
          if (!settled) failAndNext();
        },
        onClose: (wasReady) => {
          if (!settled) {
            failAndNext();
          } else if (wasReady && this.connected) {
            this._reconnectInMatch();
          }
        }
      });
    }

    joinRoom(rawCode, onError) {
      this.disconnect();
      if (!this.isAvailable()) {
        onError && onError('[ERR-01] Браузер не поддерживает WebSocket. Обнови Safari/Chrome.');
        return;
      }

      const code = (rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
      if (code.length !== 4) {
        onError && onError('[ERR-02] Введи ровно 4 символа кода комнаты.');
        return;
      }

      this.role = 'guest';
      this.roomCode = code;
      this.clientId = makeClientId();
      const broker = BROKERS[brokerIndexFromCode(code)];

      let opened = false;
      this._connectTimeout = setTimeout(() => {
        if (!this.connected) {
          onError && onError(opened
            ? '[ERR-05] Комната ' + code + ' не отвечает (' + broker.name + '). Проверь код или пересоздай комнату.'
            : '[ERR-04] Таймаут связи с сервером (' + broker.name + '). Проверь интернет или VPN.');
          this.disconnect();
        }
      }, 9000);

      this.mqtt = new MiniMqtt(broker.url, this.clientId, {
        onReady: () => {
          opened = true;
          this.pubTopic = TOPIC_ROOT + code + '/g2h';
          this.subTopic = TOPIC_ROOT + code + '/h2g';
          this.mqtt.subscribe(this.subTopic);

          // Шлём приветствие хосту каждые 500мс до ответа
          const sendHello = () => {
            if (!this.connected && this.mqtt && this.mqtt.ready) {
              this.mqtt.publish(this.pubTopic, { t: 'hello', cid: this.clientId });
            }
          };
          sendHello();
          this._helloTimer = setInterval(sendHello, 500);
        },
        onMessage: (raw) => this._handleRaw(raw),
        onError: (err) => {
          if (!this.connected) {
            const isRefused = err && err.message === 'connack-refused';
            onError && onError(isRefused
              ? '[ERR-07] Сервер ' + broker.name + ' отклонил вход. Попробуй пересоздать комнату.'
              : '[ERR-06] Ошибка WebSocket (' + broker.name + '). Проверь интернет, VPN или AdBlock.');
            this.disconnect();
          }
        },
        onClose: (wasReady) => {
          if (wasReady && this.connected) {
            this._reconnectInMatch();
          }
        }
      });
    }

    _handleRaw(raw) {
      let data;
      try { data = JSON.parse(raw); } catch (_) { return; }
      if (!data || typeof data !== 'object') return;

      this._lastRx = performance.now();

      if (this.role === 'host' && data.t === 'hello') {
        if (!this.connected) {
          this.peerId = data.cid || 'guest';
          this.connected = true;
          this.mqtt.publish(this.pubTopic, { t: 'welcome', cid: this.peerId });
          this._startTimers();
          this.handlers.onConnect && this.handlers.onConnect('host');
        } else if (data.cid === this.peerId) {
          this.mqtt.publish(this.pubTopic, { t: 'welcome', cid: this.peerId });
        }
        return;
      }

      if (this.role === 'guest' && data.t === 'welcome') {
        if (!this.connected && (!data.cid || data.cid === this.clientId)) {
          this._clearTimeout();
          if (this._helloTimer) { clearInterval(this._helloTimer); this._helloTimer = null; }
          this.connected = true;
          this._startTimers();
          this.handlers.onConnect && this.handlers.onConnect('guest');
        }
        return;
      }

      if (data.t === 'bye') {
        this._handleDrop('Соперник вышел из комнаты.');
        return;
      }

      if (data.t === 'ping') {
        this.send({ t: 'pong', ts: data.ts });
        return;
      }

      if (data.t === 'pong') {
        this.pingMs = Math.max(1, Math.round(performance.now() - data.ts));
        this.handlers.onPing && this.handlers.onPing(this.pingMs);
        return;
      }

      if (this.connected) {
        this.handlers.onData && this.handlers.onData(data);
      }
    }

    send(obj) {
      if (this.connected && this.mqtt && this.mqtt.ready) {
        this.mqtt.publish(this.pubTopic, obj);
      }
    }

    sendVolatile(obj) {
      if (
        this.connected &&
        this.mqtt &&
        this.mqtt.ready &&
        this.mqtt.ws &&
        this.mqtt.ws.bufferedAmount < 16384
      ) {
        this.mqtt.publish(this.pubTopic, obj);
      }
    }

    _reconnectInMatch() {
      if (!this.connected || !this.roomCode) return;
      const broker = BROKERS[brokerIndexFromCode(this.roomCode)];
      if (!broker) {
        this._handleDrop('[ERR-08] Связь с сервером разорвана.');
        return;
      }
      if (this.mqtt) {
        this.mqtt.close();
        this.mqtt = null;
      }
      this.clientId = makeClientId();
      this.mqtt = new MiniMqtt(broker.url, this.clientId, {
        onReady: () => {
          if (!this.connected) return;
          this.mqtt.subscribe(this.subTopic);
          this.send({ t: 'ping', ts: performance.now() });
        },
        onMessage: (raw) => this._handleRaw(raw),
        onError: () => {},
        onClose: (wasReady) => {
          if (wasReady && this.connected) {
            setTimeout(() => {
              if (this.connected && (!this.mqtt || !this.mqtt.ready)) {
                this._reconnectInMatch();
              }
            }, 900);
          }
        }
      });
    }

    _startTimers() {
      this._stopTimers();
      this._lastRx = performance.now();
      this._lastNudge = 0;
      this._pingTimer = setInterval(() => {
        if (this.connected) this.send({ t: 'ping', ts: performance.now() });
      }, 2000);
      this._watchdogTimer = setInterval(() => {
        if (!this.connected) return;
        const silentMs = performance.now() - this._lastRx;
        if (silentMs > 18000) {
          this._handleDrop('[ERR-08] Таймаут связи с соперником (18с).');
        } else if (silentMs > 5000 && performance.now() - this._lastNudge > 4500) {
          this._lastNudge = performance.now();
          if (this.mqtt && this.mqtt.ready) {
            this.mqtt.subscribe(this.subTopic);
            this.send({ t: 'ping', ts: performance.now() });
          } else {
            this._reconnectInMatch();
          }
        }
      }, 2500);
    }

    _stopTimers() {
      if (this._pingTimer) { clearInterval(this._pingTimer); this._pingTimer = null; }
      if (this._helloTimer) { clearInterval(this._helloTimer); this._helloTimer = null; }
      if (this._watchdogTimer) { clearInterval(this._watchdogTimer); this._watchdogTimer = null; }
    }

    _clearTimeout() {
      if (this._connectTimeout) { clearTimeout(this._connectTimeout); this._connectTimeout = null; }
    }

    _handleDrop(reason) {
      const was = this.connected;
      this.disconnect();
      if (was) {
        this.handlers.onDisconnect && this.handlers.onDisconnect(reason || '[ERR-08] Связь с соперником потеряна.');
      }
    }

    disconnect() {
      this._clearTimeout();
      this._stopTimers();
      if (this.connected && this.mqtt && this.mqtt.ready) {
        this.mqtt.publish(this.pubTopic, { t: 'bye' });
      }
      this.connected = false;
      if (this.mqtt) {
        this.mqtt.close();
        this.mqtt = null;
      }
      this.role = null;
      this.roomCode = '';
      this.peerId = '';
    }
  }

  window.NetClient = NetClient;
})();

// Zero-dependency MQTT v3.1.1 over WebSocket (WSS) client for browser Virtual LAN
// Supports multi-byte Remaining Length, UTF-8 strings, multi-packet frames, LWT, retain, and broker failover.

const te = new TextEncoder();
const td = new TextDecoder();

function encodeVarLen(n) {
  const out = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 128;
    out.push(b);
  } while (n > 0);
  return new Uint8Array(out);
}

function decodeVarLen(buf, offset) {
  let mult = 1;
  let val = 0;
  let idx = offset;
  for (let i = 0; i < 4; i++) {
    if (idx >= buf.length) return null;
    const byte = buf[idx++];
    val += (byte & 127) * mult;
    if ((byte & 128) === 0) return { length: val, bytes: idx - offset };
    mult *= 128;
  }
  throw new Error("Malformed MQTT remaining length");
}

function encStr(s) {
  const bytes = te.encode(String(s || ""));
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function concatBytes(...parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function buildPacket(headerByte, varHeader, payload = new Uint8Array(0)) {
  const rem = encodeVarLen(varHeader.length + payload.length);
  const out = new Uint8Array(1 + rem.length + varHeader.length + payload.length);
  out[0] = headerByte;
  out.set(rem, 1);
  out.set(varHeader, 1 + rem.length);
  out.set(payload, 1 + rem.length + varHeader.length);
  return out;
}

function pktConnect({ clientId, keepalive = 20, willTopic = "", willPayload = "", willRetain = false }) {
  const hasWill = !!willTopic;
  const flags = 0x02 | (hasWill ? 0x04 | (willRetain ? 0x20 : 0) : 0); // CleanSession=1
  const vh = concatBytes(
    encStr("MQTT"),
    new Uint8Array([4, flags, (keepalive >> 8) & 0xff, keepalive & 0xff])
  );
  const pl = hasWill
    ? concatBytes(encStr(clientId), encStr(willTopic), encStr(willPayload))
    : encStr(clientId);
  return buildPacket(0x10, vh, pl);
}

function pktSubscribe(pid, topics) {
  const vh = new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]);
  const parts = [];
  for (const t of topics) {
    parts.push(encStr(t), new Uint8Array([0])); // QoS 0
  }
  return buildPacket(0x82, vh, concatBytes(...parts));
}

function pktUnsubscribe(pid, topics) {
  const vh = new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]);
  const parts = topics.map((t) => encStr(t));
  return buildPacket(0xa2, vh, concatBytes(...parts));
}

function pktPublish(topic, payloadText, retain = false) {
  const vh = encStr(topic);
  const pl = te.encode(String(payloadText ?? ""));
  return buildPacket(retain ? 0x31 : 0x30, vh, pl);
}

export function createMqttVlanClient(opts = {}) {
  const urls = Array.isArray(opts.urls) && opts.urls.length
    ? opts.urls
    : ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt"];
  const clientId = String(opts.clientId || ("vlan_" + Math.random().toString(36).slice(2, 10)));
  const keepalive = opts.keepalive || 20;

  let ws = null;
  let urlIndex = 0;
  let closedByUser = false;
  let connected = false;
  let failCount = 0;
  let retryDelay = 1200;
  let reconnectTimer = null;
  let pingTimer = null;
  let pktIdSeq = 1;
  let recvBuf = new Uint8Array(0);
  const activeSubs = new Set();

  function nextPid() {
    pktIdSeq = (pktIdSeq % 65000) + 1;
    return pktIdSeq;
  }

  function sendRaw(bytes) {
    if (!ws || ws.readyState !== 1) return false;
    try {
      ws.send(bytes);
      return true;
    } catch (_e) {
      return false;
    }
  }

  function handleIncomingPackets(chunk) {
    recvBuf = concatBytes(recvBuf, chunk);
    while (recvBuf.length >= 2) {
      const lenInfo = decodeVarLen(recvBuf, 1);
      if (!lenInfo) return;
      const totalLen = 1 + lenInfo.bytes + lenInfo.length;
      if (recvBuf.length < totalLen) return;

      const pkt = recvBuf.subarray(0, totalLen);
      recvBuf = recvBuf.subarray(totalLen);

      const header = pkt[0];
      const pktType = header >> 4;
      const bodyStart = 1 + lenInfo.bytes;

      if (pktType === 2) {
        // CONNACK
        const rc = pkt[bodyStart + 1];
        if (rc === 0) {
          connected = true;
          failCount = 0;
          retryDelay = 1200;
          if (activeSubs.size > 0) {
            sendRaw(pktSubscribe(nextPid(), Array.from(activeSubs)));
          }
          clearInterval(pingTimer);
          pingTimer = setInterval(() => {
            sendRaw(new Uint8Array([0xc0, 0x00])); // PINGREQ
          }, keepalive * 1000);
          opts.onConnect?.(urls[urlIndex]);
        } else {
          try { ws?.close(); } catch (_e) {}
        }
      } else if (pktType === 3) {
        // PUBLISH (QoS 0 / QoS 1)
        const qos = (header >> 1) & 0x03;
        const retained = (header & 0x01) === 1;
        const tLen = (pkt[bodyStart] << 8) | pkt[bodyStart + 1];
        const tStart = bodyStart + 2;
        const topic = td.decode(pkt.subarray(tStart, tStart + tLen));
        let pStart = tStart + tLen;
        if (qos > 0) pStart += 2;
        const payloadText = td.decode(pkt.subarray(pStart));
        opts.onMessage?.(topic, payloadText, retained);
      }
    }
  }

  function scheduleReconnect(reason) {
    clearInterval(pingTimer);
    const wasConnected = connected;
    connected = false;
    recvBuf = new Uint8Array(0);
    if (wasConnected) opts.onDisconnect?.(reason);
    if (closedByUser) return;

    failCount++;
    if (failCount >= 2 && urls.length > 1) {
      urlIndex = (urlIndex + 1) % urls.length;
      failCount = 0;
    }
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => openSocket(), retryDelay);
    retryDelay = Math.min(8000, Math.round(retryDelay * 1.6));
  }

  function openSocket() {
    if (closedByUser) return;
    if (ws) {
      try { ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null; ws.close(); } catch (_e) {}
      ws = null;
    }
    recvBuf = new Uint8Array(0);
    const targetUrl = urls[urlIndex];
    const connWatch = setTimeout(() => {
      if (!connected && ws) {
        try { ws.close(); } catch (_e) {}
      }
    }, 6000);

    try {
      ws = new WebSocket(targetUrl, ["mqtt"]);
      ws.binaryType = "arraybuffer";
      ws.onopen = () => {
        sendRaw(pktConnect({
          clientId,
          keepalive,
          willTopic: opts.willTopic || "",
          willPayload: opts.willPayload || "",
          willRetain: !!opts.willRetain
        }));
      };
      ws.onmessage = (ev) => {
        if (ev.data instanceof ArrayBuffer) {
          handleIncomingPackets(new Uint8Array(ev.data));
        } else if (typeof Blob !== "undefined" && ev.data instanceof Blob) {
          ev.data.arrayBuffer().then((ab) => handleIncomingPackets(new Uint8Array(ab)));
        }
      };
      ws.onerror = () => {
        clearTimeout(connWatch);
      };
      ws.onclose = () => {
        clearTimeout(connWatch);
        scheduleReconnect("closed");
      };
    } catch (_e) {
      clearTimeout(connWatch);
      scheduleReconnect("exception");
    }
  }

  return {
    connect() {
      closedByUser = false;
      openSocket();
    },
    isConnected() {
      return connected;
    },
    getBrokerUrl() {
      return urls[urlIndex];
    },
    subscribe(topics) {
      const list = Array.isArray(topics) ? topics : [topics];
      const fresh = [];
      for (const t of list) {
        if (t && !activeSubs.has(t)) {
          activeSubs.add(t);
          fresh.push(t);
        }
      }
      if (connected && fresh.length) {
        sendRaw(pktSubscribe(nextPid(), fresh));
      }
    },
    unsubscribe(topics) {
      const list = (Array.isArray(topics) ? topics : [topics]).filter((t) => activeSubs.has(t));
      for (const t of list) activeSubs.delete(t);
      if (connected && list.length) {
        sendRaw(pktUnsubscribe(nextPid(), list));
      }
    },
    publish(topic, payload, retain = false) {
      if (!connected) return false;
      const body = typeof payload === "string" ? payload : JSON.stringify(payload);
      return sendRaw(pktPublish(topic, body, retain));
    },
    disconnect() {
      closedByUser = true;
      clearTimeout(reconnectTimer);
      clearInterval(pingTimer);
      if (connected) {
        if (opts.willTopic && opts.clearWillOnGraceful !== false) {
          sendRaw(pktPublish(opts.willTopic, opts.willPayload || "", !!opts.willRetain));
        }
        sendRaw(new Uint8Array([0xe0, 0x00])); // DISCONNECT
      }
      connected = false;
      try { ws?.close(); } catch (_e) {}
      ws = null;
    }
  };
}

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
    : [
        "wss://broker.emqx.io:8084/mqtt",
        "wss://broker.hivemq.com:8884/mqtt",
        "wss://test.mosquitto.org:8081/mqtt"
      ];
  const clientId = String(opts.clientId || ("vlan_" + Math.random().toString(36).slice(2, 10)));
  const keepalive = opts.keepalive || 20;

  let ws = null;
  let urlIndex = 0;
  let closedByUser = false;
  let connected = false;
  let retryDelay = 1000;
  let reconnectTimer = null;
  let pingTimer = null;
  let pktIdSeq = 1;
  let recvBuf = new Uint8Array(0);
  let activeRacers = [];
  const activeSubs = new Set();

  function nextPid() {
    pktIdSeq = (pktIdSeq % 65000) + 1;
    return pktIdSeq;
  }

  function sendOnSocket(sock, bytes) {
    if (!sock || sock.readyState !== 1) return false;
    try {
      sock.send(bytes);
      return true;
    } catch (_e) {
      return false;
    }
  }

  function sendRaw(bytes) {
    return sendOnSocket(ws, bytes);
  }

  function clearRacers(exceptCand = null) {
    for (const r of activeRacers) {
      clearTimeout(r.watch);
      if (r !== exceptCand && r.ws) {
        try {
          r.ws.onopen = r.ws.onmessage = r.ws.onerror = r.ws.onclose = null;
          r.ws.close();
        } catch (_e) {}
      }
    }
    activeRacers = [];
  }

  function dispatchPublish(header, pkt, bodyStart) {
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
      if (pktType === 3) dispatchPublish(header, pkt, bodyStart);
    }
  }

  function scheduleReconnect(reason) {
    clearInterval(pingTimer);
    clearRacers();
    const wasConnected = connected;
    connected = false;
    recvBuf = new Uint8Array(0);
    if (ws) {
      try { ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null; ws.close(); } catch (_e) {}
      ws = null;
    }
    if (wasConnected) opts.onDisconnect?.(reason);
    if (closedByUser) return;

    if (urls.length > 1) {
      urlIndex = (urlIndex + (urls.length >= 3 ? 2 : 1)) % urls.length;
    }
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => openSocket(), retryDelay);
    retryDelay = Math.min(6000, Math.round(retryDelay * 1.5));
  }

  function spawnRacer(idx) {
    const targetUrl = urls[idx];
    const racer = { idx, url: targetUrl, ws: null, buf: new Uint8Array(0), dead: false, watch: null };
    activeRacers.push(racer);

    const failRacer = () => {
      if (racer.dead) return;
      racer.dead = true;
      clearTimeout(racer.watch);
      if (racer.ws) {
        try { racer.ws.onopen = racer.ws.onmessage = racer.ws.onerror = racer.ws.onclose = null; racer.ws.close(); } catch (_e) {}
      }
      activeRacers = activeRacers.filter((r) => r !== racer);
      if (!connected && !closedByUser && activeRacers.length === 0) {
        scheduleReconnect("race_failed");
      }
    };

    racer.watch = setTimeout(failRacer, 3600);

    try {
      const sock = new WebSocket(targetUrl, ["mqtt"]);
      sock.binaryType = "arraybuffer";
      racer.ws = sock;

      sock.onopen = () => {
        if (closedByUser || connected || racer.dead) {
          try { sock.close(); } catch (_e) {}
          return;
        }
        sendOnSocket(sock, pktConnect({
          clientId,
          keepalive,
          willTopic: opts.willTopic || "",
          willPayload: opts.willPayload || "",
          willRetain: !!opts.willRetain
        }));
      };

      const onRacerBytes = (chunk) => {
        if (racer.dead || closedByUser) return;
        if (ws === sock && connected) {
          handleIncomingPackets(chunk);
          return;
        }
        racer.buf = concatBytes(racer.buf, chunk);
        while (racer.buf.length >= 2) {
          const lenInfo = decodeVarLen(racer.buf, 1);
          if (!lenInfo) return;
          const totalLen = 1 + lenInfo.bytes + lenInfo.length;
          if (racer.buf.length < totalLen) return;

          const pkt = racer.buf.subarray(0, totalLen);
          racer.buf = racer.buf.subarray(totalLen);
          const header = pkt[0];
          const pktType = header >> 4;
          const bodyStart = 1 + lenInfo.bytes;

          if (pktType === 2) {
            const rc = pkt[bodyStart + 1];
            if (rc === 0 && !connected && !closedByUser) {
              // This racer won the handshake race!
              clearTimeout(racer.watch);
              ws = sock;
              urlIndex = racer.idx;
              connected = true;
              retryDelay = 1000;
              recvBuf = racer.buf;
              clearRacers(racer);

              sock.onerror = () => {};
              sock.onclose = () => {
                if (ws === sock) scheduleReconnect("closed");
              };
              sock.onmessage = (ev2) => {
                if (ev2.data instanceof ArrayBuffer) handleIncomingPackets(new Uint8Array(ev2.data));
                else if (typeof Blob !== "undefined" && ev2.data instanceof Blob) {
                  ev2.data.arrayBuffer().then((ab) => handleIncomingPackets(new Uint8Array(ab)));
                }
              };

              if (activeSubs.size > 0) {
                sendRaw(pktSubscribe(nextPid(), Array.from(activeSubs)));
              }
              clearInterval(pingTimer);
              pingTimer = setInterval(() => {
                sendRaw(new Uint8Array([0xc0, 0x00]));
              }, keepalive * 1000);
              opts.onConnect?.(urls[urlIndex]);
              if (recvBuf.length >= 2) handleIncomingPackets(new Uint8Array(0));
              return;
            } else {
              failRacer();
              return;
            }
          }
        }
      };

      sock.onmessage = (ev) => {
        if (ev.data instanceof ArrayBuffer) onRacerBytes(new Uint8Array(ev.data));
        else if (typeof Blob !== "undefined" && ev.data instanceof Blob) {
          ev.data.arrayBuffer().then((ab) => onRacerBytes(new Uint8Array(ab)));
        }
      };
      sock.onerror = failRacer;
      sock.onclose = failRacer;
    } catch (_e) {
      failRacer();
    }
  }

  function openSocket() {
    if (closedByUser) return;
    clearTimeout(reconnectTimer);
    clearRacers();
    if (ws) {
      try { ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null; ws.close(); } catch (_e) {}
      ws = null;
    }
    connected = false;
    recvBuf = new Uint8Array(0);

    const firstIdx = urlIndex % urls.length;
    spawnRacer(firstIdx);
    if (urls.length >= 2) {
      const secondIdx = (firstIdx + 1) % urls.length;
      if (secondIdx !== firstIdx) spawnRacer(secondIdx);
    }
  }

  return {
    connect() {
      closedByUser = false;
      openSocket();
    },
    reconnectNow() {
      closedByUser = false;
      retryDelay = 1000;
      clearTimeout(reconnectTimer);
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

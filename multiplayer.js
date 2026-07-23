'use strict';

/* ═══════════════════════════════════════════════════════════════════════════
   2-PLAYER ONLINE RACING — peer-to-peer via PeerJS (WebRTC)

   No backend needed. One player HOSTS (gets a 4-letter room code) and the
   other JOINS with that code. Once the WebRTC data channel opens, each client
   streams its own car state (~25 Hz) and renders the other player's car as a
   live "ghost" rival on the same track.

   Driver-mode.js owns the 3D rendering of the opponent (it has the scene +
   car model); this module owns the networking and exposes the latest remote
   state on `window.MP.remote`. Sync points (track choice, race start) fire
   the window hooks: onMpConnect / onMpTrack / onMpStart / onMpDisconnect.
   ═══════════════════════════════════════════════════════════════════════════ */

const MP = {
  peer: null,          // PeerJS Peer instance
  conn: null,          // active DataConnection
  role: null,          // 'host' | 'join'
  code: null,          // room code (4 letters)
  status: 'off',       // 'off'|'hosting'|'waiting'|'connecting'|'connected'|'error'
  connected: false,
  remote: null,        // latest opponent state {x,y,a,sp,g,dr,l,p,t}
  opponentName: 'RIVAL',
  myName: 'YOU',
};
window.MP = MP;

const MP_PREFIX = 'f1sim-2p-';                 // namespace on the shared broker
const MP_CHARS  = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no confusable 0/O/1/I
let _mpSendGap  = 40;                            // ms between state sends (~25 Hz)
let _mpLastSend = 0;
let _mpHostRetries = 0;

function _mpRandCode() {
  let s = '';
  for (let i = 0; i < 4; i++) s += MP_CHARS[(Math.random() * MP_CHARS.length) | 0];
  return s;
}

function _mpSetStatus(status, detail) {
  MP.status = status;
  if (typeof window.onMpStatus === 'function') window.onMpStatus(status, detail);
}

// Guard: PeerJS present?
function _mpReady() {
  if (typeof Peer === 'undefined') {
    _mpSetStatus('error', 'Multiplayer library failed to load. Check your connection and reload.');
    return false;
  }
  return true;
}

// ── HOST a race ──────────────────────────────────────────────────────────────
function mpHost() {
  if (!_mpReady()) return;
  mpLeave();                                     // clean any prior session
  MP.role = 'host';
  MP.myName = 'P1';                              // host is Player 1
  _mpHostRetries = 0;
  _mpCreateHostPeer();
}

function _mpCreateHostPeer() {
  const code = _mpRandCode();
  MP.code = code;
  _mpSetStatus('hosting', code);
  const peer = new Peer(MP_PREFIX + code, { debug: 1 });
  MP.peer = peer;

  peer.on('open', () => {
    _mpSetStatus('waiting', code);               // show code, wait for Player 2
  });

  peer.on('connection', (conn) => {
    // Reject a second joiner — this is strictly 1v1
    if (MP.conn && MP.conn.open) { try { conn.close(); } catch (e) {} return; }
    MP.conn = conn;
    _mpWireConn(conn);
  });

  peer.on('error', (err) => {
    // Room code already taken on the broker → pick a new one and retry
    if (err && err.type === 'unavailable-id' && _mpHostRetries < 5) {
      _mpHostRetries++;
      try { peer.destroy(); } catch (e) {}
      _mpCreateHostPeer();
      return;
    }
    _mpSetStatus('error', _mpErrText(err));
  });
}

// ── JOIN a race ──────────────────────────────────────────────────────────────
function mpJoin(rawCode) {
  if (!_mpReady()) return;
  const code = String(rawCode || '').trim().toUpperCase();
  if (code.length !== 4) { _mpSetStatus('error', 'Enter the 4-letter code from Player 1.'); return; }
  mpLeave();
  MP.role = 'join';
  MP.myName = 'P2';                              // joiner is Player 2
  MP.code = code;
  _mpSetStatus('connecting', code);

  const peer = new Peer({ debug: 1 });           // random id for the joiner
  MP.peer = peer;

  peer.on('open', () => {
    const conn = peer.connect(MP_PREFIX + code, { metadata: { name: MP.myName } });
    MP.conn = conn;
    _mpWireConn(conn);
    // Safety timeout — if the host code is wrong/offline, don't hang forever
    setTimeout(() => {
      if (!MP.connected) _mpSetStatus('error', 'Could not find that race. Check the code and that Player 1 is hosting.');
    }, 12000);
  });

  peer.on('error', (err) => _mpSetStatus('error', _mpErrText(err)));
}

// ── Wire a DataConnection's lifecycle ────────────────────────────────────────
function _mpWireConn(conn) {
  conn.on('open', () => {
    MP.connected = true;
    _mpSetStatus('connected', MP.code);
    // Handshake: exchange names; host tells joiner which track we're on
    _mpSend({ t: 'hello', name: MP.myName });
    if (MP.role === 'host') {
      const trackKey = (document.getElementById('trackSelect') || {}).value || 'monza';
      _mpSend({ t: 'track', track: trackKey });
    }
    if (typeof window.onMpConnect === 'function') window.onMpConnect(MP.role);
  });

  conn.on('data', _mpHandleData);

  conn.on('close', () => _mpHandleClose());
  conn.on('error', () => _mpHandleClose());
}

function _mpHandleData(msg) {
  if (!msg || typeof msg !== 'object') return;
  switch (msg.t) {
    case 'hello':
      MP.opponentName = (msg.name || 'RIVAL').slice(0, 12);
      if (typeof window.onMpStatus === 'function') window.onMpStatus('connected', MP.code);
      break;
    case 'track':
      if (typeof window.onMpTrack === 'function') window.onMpTrack(msg.track);
      break;
    case 'start':
      if (typeof window.onMpStart === 'function') window.onMpStart();
      break;
    case 's':                                    // opponent car state
      MP.remote = msg;
      MP.remote.t = performance.now();
      break;
    case 'bye':
      _mpHandleClose();
      break;
  }
}

function _mpHandleClose() {
  if (!MP.connected && MP.status === 'off') return;
  const wasConnected = MP.connected;
  MP.connected = false;
  MP.remote = null;
  if (wasConnected) _mpSetStatus('off');
  if (typeof window.onMpDisconnect === 'function') window.onMpDisconnect();
}

// ── Broadcast helpers ────────────────────────────────────────────────────────
function _mpSend(obj) {
  if (MP.conn && MP.conn.open) {
    try { MP.conn.send(obj); } catch (e) {}
  }
}

// Called every frame by driver-mode.js while racing; throttled internally.
function mpSendState(state) {
  if (!MP.connected) return;
  const now = performance.now();
  if (now - _mpLastSend < _mpSendGap) return;
  _mpLastSend = now;
  _mpSend({
    t: 's',
    x: +state.x.toFixed(1), y: +state.y.toFixed(1),
    a: +state.a.toFixed(3), sp: +state.sp.toFixed(2),
    g: state.g, dr: state.dr ? 1 : 0,
    l: state.l | 0, p: +state.p.toFixed(4),
  });
}
window.mpSendState = mpSendState;

// Host broadcasts the synchronized race start (both countdown together).
function mpStartRaceSignal() {
  if (MP.role !== 'host' || !MP.connected) return false;
  _mpSend({ t: 'start' });
  return true;
}
window.mpStartRaceSignal = mpStartRaceSignal;

// ── Leave / teardown ─────────────────────────────────────────────────────────
function mpLeave() {
  try { _mpSend({ t: 'bye' }); } catch (e) {}
  if (MP.conn) { try { MP.conn.close(); } catch (e) {} }
  if (MP.peer) { try { MP.peer.destroy(); } catch (e) {} }
  MP.peer = null; MP.conn = null;
  MP.connected = false; MP.remote = null;
  MP.role = null; MP.code = null;
  MP.opponentName = 'RIVAL';
  _mpSetStatus('off');
  if (typeof window.onMpDisconnect === 'function') window.onMpDisconnect();
}
window.mpLeave = mpLeave;
window.mpHost  = mpHost;
window.mpJoin  = mpJoin;

function _mpErrText(err) {
  const type = err && err.type ? err.type : '';
  if (type === 'peer-unavailable') return 'Could not find that race. Double-check the code.';
  if (type === 'network')          return 'Network problem reaching the matchmaking server. Try again.';
  if (type === 'browser-incompatible') return 'This browser does not support online play.';
  if (type === 'unavailable-id')   return 'Room code clash — please try hosting again.';
  return 'Connection problem. Please try again.';
}

console.log('%c🌐 multiplayer.js v1 — P2P online racing (PeerJS/WebRTC), room-code matchmaking',
  'color:#fff;font-weight:800;background:#1e5bc6;padding:3px 8px;border-radius:4px');

// PiLua - multiplayer coding: connects PiLua windows on different computers straight to each other
// (WebRTC). There is no PiLua server: the host makes a join code, a friend pastes it and gets an
// answer code, the host pastes that, and they're connected. A free public STUN server (Google's) is
// only used so the two computers can find each other on the internet; the project itself goes
// straight from one computer to the other.
//
// The host is the hub: every guest connects to the host, and the host passes messages on.
(function (global) {
  'use strict';
  const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
  const COLORS = ['#f2902f', '#5ccf5a', '#3fa7e8', '#f28bb8', '#f7d64a', '#8c7bd8', '#e23b4b', '#f5c99b'];
  const rid = () => Math.random().toString(36).slice(2, 10);

  // join codes: JSON -> deflate -> base64url, so they're short enough to paste in a chat
  async function pack(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    let out = bytes;
    if (global.CompressionStream) {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      out = new Uint8Array(await new Response(stream).arrayBuffer());
    }
    let bin = '';
    for (let i = 0; i < out.length; i++) bin += String.fromCharCode(out[i]);
    return 'PILUA-' + (global.CompressionStream ? 'z' : 'j') + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function unpack(code) {
    const m = /PILUA-([zj])([A-Za-z0-9_-]+)/.exec(String(code).replace(/\s+/g, ''));
    if (!m) throw new Error("That doesn't look like a PiLua code (it starts with PILUA-).");
    let b64 = m[2].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = atob(b64);
    let bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (m[1] === 'z') {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  // wait until the browser has found all the ways it can be reached (so one code is enough)
  function gathered(pc) {
    return new Promise((res) => {
      if (pc.iceGatheringState === 'complete') return res();
      const t = setTimeout(res, 5000);
      pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
    });
  }

  class Session {
    // onMessage(msg, fromPeer): a message from someone; onChange(): the player list changed
    constructor(name, onMessage, onChange) {
      this.me = { id: rid(), name: name || 'Player', color: COLORS[0] };
      this.onMessage = onMessage; this.onChange = onChange;
      this.role = null;          // 'host' | 'guest'
      this.links = [];           // host: one per guest. guest: just the host. { pc, dc, peer }
      this.players = new Map();  // id -> { id, name, color }
      this.pending = null;       // host: the invite waiting for its answer code
    }
    get active() { return this.role !== null; }
    get connectedCount() { return this.links.filter(l => l.dc && l.dc.readyState === 'open').length; }

    _link(pc) {
      const link = { pc, dc: null, peer: null };
      pc.addEventListener('connectionstatechange', () => {
        if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) this._drop(link);
      });
      return link;
    }
    _wire(link, dc) {
      link.dc = dc;
      dc.onopen = () => this._send(link, { t: 'hello', id: this.me.id, name: this.me.name });
      dc.onmessage = (e) => {
        let msg; try { msg = JSON.parse(e.data); } catch (_) { return; }
        if (msg.t === 'hello') {
          link.peer = { id: msg.id, name: msg.name };
          if (this.role === 'host') {
            // give the new player a colour, tell everyone who's here
            const used = new Set([...this.players.values()].map(p => p.color));
            link.peer.color = COLORS.find(c => !used.has(c)) || COLORS[this.players.size % COLORS.length];
            this.players.set(msg.id, link.peer);
            this._roster();
          }
          this.onMessage({ t: 'joined', peer: link.peer }, link);
          return;
        }
        if (msg.t === 'roster' && this.role === 'guest') {
          this.players = new Map(msg.players.map(p => [p.id, p]));
          const me = this.players.get(this.me.id); if (me) this.me.color = me.color;
          this.onChange();
          return;
        }
        // the host passes everything a guest says on to the other guests
        if (this.role === 'host' && !msg.only) this.broadcast(msg, link);
        this.onMessage(msg, link);
      };
      dc.onclose = () => this._drop(link);
    }
    _drop(link) {
      if (!this.links.includes(link)) return;
      this.links = this.links.filter(l => l !== link);
      try { link.pc.close(); } catch (_) { }
      if (link.peer) {
        this.players.delete(link.peer.id);
        this.onMessage({ t: 'left', peer: link.peer }, link);
        if (this.role === 'host') this._roster();
      }
      if (this.role === 'guest' && !this.links.length) { this.role = null; this.players.clear(); }
      this.onChange();
    }
    _roster() {
      this.players.set(this.me.id, this.me);
      this.broadcast({ t: 'roster', players: [...this.players.values()] });
      this.onChange();
    }
    _send(link, msg) { if (link.dc && link.dc.readyState === 'open') link.dc.send(JSON.stringify(msg)); }
    // to everyone (except one link); messages carry who wrote them in `by`
    broadcast(msg, except) { if (!msg.by) msg.by = this.me.id; for (const l of this.links) if (l !== except) this._send(l, msg); }
    sendTo(link, msg) { if (!msg.by) msg.by = this.me.id; this._send(link, msg); }

    // ---- host
    async invite() {
      this.role = 'host';
      this.players.set(this.me.id, this.me);
      if (this.pending) { try { this.pending.pc.close(); } catch (_) { } }
      const pc = new RTCPeerConnection({ iceServers: ICE });
      const link = this._link(pc);
      this._wire(link, pc.createDataChannel('pilua', { ordered: true }));
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc);
      this.pending = link;
      return pack({ t: 'o', sdp: pc.localDescription.sdp, host: this.me.name });
    }
    async accept(code) {
      const a = await unpack(code);
      if (a.t !== 'a') throw new Error('Paste the code your friend sent BACK to you (their answer code), not your own.');
      if (!this.pending) throw new Error('Make an invite code first.');
      const link = this.pending; this.pending = null;
      await link.pc.setRemoteDescription({ type: 'answer', sdp: a.sdp });
      this.links.push(link);
      return a.name;
    }
    // ---- guest
    async join(code) {
      const o = await unpack(code);
      if (o.t !== 'o') throw new Error("That's an answer code. Paste the invite code the host sent you.");
      this.role = 'guest';
      const pc = new RTCPeerConnection({ iceServers: ICE });
      const link = this._link(pc);
      pc.ondatachannel = (e) => this._wire(link, e.channel);
      await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      this.links = [link];
      return { code: await pack({ t: 'a', sdp: pc.localDescription.sdp, name: this.me.name }), host: o.host };
    }
    leave() {
      for (const l of this.links) { try { l.dc && l.dc.close(); l.pc.close(); } catch (_) { } }
      if (this.pending) { try { this.pending.pc.close(); } catch (_) { } }
      this.links = []; this.pending = null; this.role = null; this.players.clear();
      this.onChange();
    }
  }

  global.PFMulti = { Session, pack, unpack, COLORS };
})(typeof window !== 'undefined' ? window : globalThis);

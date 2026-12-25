// Phones on one Wi-Fi or hotspot, joined without any internet: the two halves of a WebRTC handshake travel as QR codes.
// The host shows its half, the friend scans it and shows the other half, the host scans that. From then on the host
// introduces every newcomer to the others over the links that are already there, so everybody is connected directly.
import { Base, type PeerId } from './transport';

const b64 = (hex: string) => btoa(String.fromCharCode(...hex.split(':').map(h => parseInt(h, 16)))).replace(/=+$/, '');
const unb64 = (s: string) => [...atob(s)].map(c => c.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase()).join(':');
/** The few parts of a session description that differ from phone to phone, short enough for a QR code. */
export function shrink(sdp: string): string {
  const g = (r: RegExp) => r.exec(sdp)?.[1] ?? '', seen = new Set<string>();
  for (const m of sdp.matchAll(/a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gi)) seen.add(`${m[1]}_${m[2]}`);
  // plain Wi-Fi addresses first; a few are enough
  const c = [...seen].sort((a, b) => +a.includes(':') - +b.includes(':')).slice(0, 4); if (!c.length) throw new Error('no local address');
  return [g(/a=ice-ufrag:(\S+)/), g(/a=ice-pwd:(\S+)/), b64(g(/a=fingerprint:sha-256 (\S+)/i)), c.join(';')].join('~');
}
export function grow(s: string, setup: 'actpass' | 'active'): string {
  const [u, p, f, c] = s.split('~'); if (!/^[\w+/-]{4,256}$/.test(u) || !/^[\w+/-]{22,256}$/.test(p) || !/^[\w+/]{43}$/.test(f) || !/^[\w.:;-]+$/.test(c ?? '')) throw new Error('bad code');
  const cand = c.split(';').slice(0, 4).map((x, i) => { const k = x.lastIndexOf('_'); return `a=candidate:${i + 1} 1 udp ${2113937151 - i} ${x.slice(0, k)} ${parseInt(x.slice(k + 1))} typ host`; });
  return ['v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0', ...cand, `a=ice-ufrag:${u}`, `a=ice-pwd:${p}`, `a=fingerprint:sha-256 ${unb64(f)}`, `a=setup:${setup}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144', ''].join('\r\n');
}
interface Link { pc: RTCPeerConnection; ch: RTCDataChannel; id: PeerId }
interface Intro { k: 'offer' | 'answer'; to: PeerId; from: PeerId; s: string }
type Signal = { k: 'peers'; ids: PeerId[] } | Intro;

export class LanTransport extends Base {
  private links = new Map<PeerId, Link>(); private wait = new Map<string, Link>(); private shown: Promise<string> | null = null; private closed = false;
  /** the newest message for the screen, when a handshake fails */
  onTrouble?: () => void;

  private make(): Link {
    const pc = new RTCPeerConnection({ iceServers: [] }), ch = pc.createDataChannel('m', { negotiated: true, id: 0 }), l: Link = { pc, ch, id: '' };
    ch.onopen = () => { const old = this.links.get(l.id); if (old && old !== l) { this.links.delete(l.id); old.pc.close(); this.left(l.id); } this.links.set(l.id, l); this.joined(l.id); if (this.host.has(l)) this.put(l, { s: { k: 'peers', ids: [...this.links.keys()].filter(k => k !== l.id) } }); };
    ch.onmessage = e => { try { const m = JSON.parse(e.data); if (m.s) void this.signal(m.s).catch(x => console.warn('introduction failed', x)); else this.gotMessage(m.d, l.id); } catch { /* not ours */ } };
    const gone = () => { if (this.links.get(l.id) === l) { this.links.delete(l.id); this.left(l.id); } }; ch.onclose = gone;
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') { if (this.links.get(l.id) === l) { gone(); pc.close(); } else if (!this.closed) this.onTrouble?.(); } };
    return l;
  }
  private host = new WeakSet<Link>();
  private put(l: Link, m: unknown) { if (l.ch.readyState === 'open') try { l.ch.send(JSON.stringify(m)); } catch (e) { console.warn(e); } }
  /** Our half of the handshake, once every local address is known. */
  private async half(l: Link, d: RTCSessionDescriptionInit) {
    await l.pc.setLocalDescription(d);
    if (l.pc.iceGatheringState !== 'complete') await new Promise<void>(r => { const t = setTimeout(r, 2500); l.pc.addEventListener('icegatheringstatechange', () => { if (l.pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } }); });
    return shrink(l.pc.localDescription!.sdp);
  }
  /** What the next friend has to scan. Stays the same until somebody has used it. */
  offer(): Promise<string> {
    return (this.shown ??= (async () => { const l = this.make(), n = Math.random().toString(36).slice(2, 6); this.host.add(l); this.wait.set(n, l); return `L~${n}~${this.selfId}~${await this.half(l, await l.pc.createOffer())}`; })().catch(e => { this.shown = null; throw e; }));
  }
  /** On the friend's phone: take the scanned half, give back ours. */
  async accept(text: string): Promise<string> {
    const [k, n, id, ...s] = text.split('~'); if (k !== 'L' || !n || !/^[0-9a-f]{16}$/.test(id)) throw new Error('bad code');
    const l = this.make(); l.id = id; await l.pc.setRemoteDescription({ type: 'offer', sdp: grow(s.join('~'), 'actpass') }); return `M~${n}~${this.selfId}~${await this.half(l, await l.pc.createAnswer())}`;
  }
  /** Is this the answer to a code we are still showing? */
  expects(text: string) { return this.wait.has(text.split('~')[1]); }
  /** Back on the host: the friend's half closes the circle. */
  async finish(text: string): Promise<void> {
    const [k, n, id, ...s] = text.split('~'), l = this.wait.get(n); if (k !== 'M' || !l || !/^[0-9a-f]{16}$/.test(id)) throw new Error('bad code');
    const sdp = grow(s.join('~'), 'active'); this.wait.delete(n); this.shown = null; l.id = id; await l.pc.setRemoteDescription({ type: 'answer', sdp });
  }
  private async signal(m: Signal) {
    if (m.k === 'peers') { for (const id of m.ids.slice(0, 8)) if (id !== this.selfId && !this.links.has(id)) { const l = this.make(); l.id = id; this.wait.set(id, l); this.pass({ k: 'offer', to: id, from: this.selfId, s: await this.half(l, await l.pc.createOffer()) }); } return; }
    if (m.to !== this.selfId) return this.pass(m);
    if (m.k === 'offer') { const l = this.make(); l.id = m.from; await l.pc.setRemoteDescription({ type: 'offer', sdp: grow(m.s, 'actpass') }); this.pass({ k: 'answer', to: m.from, from: this.selfId, s: await this.half(l, await l.pc.createAnswer()) }); }
    else { const l = this.wait.get(m.from); this.wait.delete(m.from); await l?.pc.setRemoteDescription({ type: 'answer', sdp: grow(m.s, 'active') }); }
  }
  /** Straight there, or through whoever knows them (the host). */
  private pass(m: Intro) { const l = this.links.get(m.to); if (l) this.put(l, { s: m }); else for (const x of this.links.values()) if (x.id !== m.from) this.put(x, { s: m }); }

  send(msg: unknown, to?: PeerId) { for (const l of this.links.values()) if (!to || l.id === to) this.put(l, { d: msg }); }
  leave() { this.closed = true; for (const l of [...this.links.values(), ...this.wait.values()]) l.pc.close(); this.links.clear(); this.wait.clear(); }
}

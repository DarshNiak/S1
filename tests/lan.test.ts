import { expect, it } from 'vitest';
import { grow, shrink } from '../src/net/lan';

const fp = Array.from({ length: 32 }, (_, i) => (i * 7 + 3).toString(16).padStart(2, '0').toUpperCase()).join(':');
const sdp = ['v=0', 'a=candidate:1 1 udp 2113937151 192.168.1.5 50000 typ host generation 0', 'a=candidate:2 1 udp 2113939711 fe80::1 50001 typ host', 'a=candidate:3 1 tcp 1518280447 192.168.1.5 9 typ host tcptype active', 'a=ice-ufrag:ab+/', 'a=ice-pwd:abcdefghijklmnopqrstuv12', `a=fingerprint:sha-256 ${fp}`, ''].join('\r\n');
it('a handshake survives the trip through a QR code', () => {
  const s = shrink(sdp), back = grow(s, 'actpass'); expect(s.length).toBeLessThan(140);
  for (const x of ['a=ice-ufrag:ab+/', 'a=ice-pwd:abcdefghijklmnopqrstuv12', fp, '192.168.1.5 50000 typ host', 'fe80::1 50001 typ host', 'a=setup:actpass']) expect(back).toContain(x);
  expect(shrink(back)).toBe(s);
});
it('refuses codes that are not ours', () => { for (const x of ['', 'a~b~c~d', shrink(sdp) + '\r\na=evil', shrink(sdp).replace('192', '1 9')]) expect(() => grow(x, 'active')).toThrow(); });
it('says so when the phone is on no network', () => expect(() => shrink('v=0')).toThrow());

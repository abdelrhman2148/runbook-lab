// Pure IPv4 CIDR helpers (no dependencies, no network). Unit-tested in tests/cidr.test.ts.

export type Provider = 'generic' | 'azure' | 'aws' | 'gcp';

/** Addresses a provider reserves in every subnet (documented by each provider; verify in their docs). */
export const RESERVED: Record<Provider, number> = { generic: 2, azure: 5, aws: 5, gcp: 4 };

export function ipToInt(ip: string): number {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) throw new Error(`"${ip}" is not a valid IPv4 address`);
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) throw new Error(`"${ip}" is not a valid IPv4 address`);
    const v = Number(p);
    if (v > 255) throw new Error(`"${ip}": octet ${v} is greater than 255`);
    n = n * 256 + v;
  }
  return n;
}

export function intToIp(n: number): string {
  return [Math.floor(n / 16777216) % 256, Math.floor(n / 65536) % 256, Math.floor(n / 256) % 256, n % 256].join('.');
}

export function parseCidr(input: string): { base: number; prefix: number } {
  const m = input.trim().match(/^([\d.]+)\/(\d{1,2})$/);
  if (!m) throw new Error('Use the form 10.0.0.0/16');
  const prefix = Number(m[2]);
  if (prefix > 32) throw new Error('Prefix must be between 0 and 32');
  const ip = ipToInt(m[1]);
  const size = 2 ** (32 - prefix);
  const base = Math.floor(ip / size) * size; // snap to network address
  return { base, prefix };
}

export interface CidrInfo {
  cidr: string;
  inputWasNotNetworkAddress: boolean;
  network: string;
  broadcast: string;
  netmask: string;
  wildcard: string;
  total: number;
  usable: number;
  firstUsable: string;
  lastUsable: string;
  reserved: number;
}

export function cidrInfo(input: string, provider: Provider = 'generic'): CidrInfo {
  const { base, prefix } = parseCidr(input);
  const size = 2 ** (32 - prefix);
  const maskInt = 2 ** 32 - size; // e.g. /24 -> 2^32 - 256 = 255.255.255.0
  const reserved = RESERVED[provider];
  let usable: number;
  if (provider === 'generic') {
    usable = prefix === 32 ? 1 : prefix === 31 ? 2 : size - 2;
  } else {
    usable = Math.max(0, size - reserved);
  }
  const typedIp = ipToInt(input.trim().split('/')[0]);
  // [addresses reserved at the start, addresses reserved at the end]
  const edge: Record<Provider, [number, number]> = {
    generic: prefix >= 31 ? [0, 0] : [1, 1], // network + broadcast (RFC 3021 /31, /32 use all)
    azure: [4, 1], // .0 network, .1 gateway, .2/.3 Azure DNS, last = broadcast
    aws: [4, 1], // .0 network, .1 router, .2 DNS, .3 future use, last = broadcast
    gcp: [2, 2], // network + gateway at the start, second-to-last + broadcast at the end
  };
  const [head, tail] = edge[provider];
  return {
    cidr: `${intToIp(base)}/${prefix}`,
    inputWasNotNetworkAddress: typedIp !== base,
    network: intToIp(base),
    broadcast: intToIp(base + size - 1),
    netmask: intToIp(maskInt),
    wildcard: intToIp(size - 1),
    total: size,
    usable,
    firstUsable: usable > 0 ? intToIp(base + head) : '-',
    lastUsable: usable > 0 ? intToIp(base + size - 1 - tail) : '-',
    reserved: provider === 'generic' ? (prefix >= 31 ? 0 : 2) : reserved,
  };
}

export function splitCidr(input: string, newPrefix: number, limit = 256): string[] {
  const { base, prefix } = parseCidr(input);
  if (!Number.isInteger(newPrefix) || newPrefix < prefix || newPrefix > 32) {
    throw new Error(`New prefix must be between /${prefix} and /32`);
  }
  const count = 2 ** (newPrefix - prefix);
  const step = 2 ** (32 - newPrefix);
  const out: string[] = [];
  for (let i = 0; i < Math.min(count, limit); i++) out.push(`${intToIp(base + i * step)}/${newPrefix}`);
  return out;
}

export function subnetCount(input: string, newPrefix: number): number {
  const { prefix } = parseCidr(input);
  return 2 ** (newPrefix - prefix);
}

/** Smallest prefix (largest number) whose usable address count is >= hosts for a provider. */
export function prefixForHosts(hosts: number, provider: Provider = 'generic'): number {
  if (!Number.isInteger(hosts) || hosts < 1) throw new Error('Hosts must be a whole number of at least 1');
  for (let prefix = 32; prefix >= 0; prefix--) {
    const size = 2 ** (32 - prefix);
    const usable = provider === 'generic' ? (prefix === 32 ? 1 : prefix === 31 ? 2 : size - 2) : size - RESERVED[provider];
    if (usable >= hosts) return prefix;
  }
  throw new Error('Too many hosts for IPv4');
}

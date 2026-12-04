import type { NetworkInterfaceInfo } from "node:os";

type Interfaces = Record<string, NetworkInterfaceInfo[] | undefined>;

function isPrivateIPv4(address: string): boolean {
  const [a, b] = address.split(".").map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** IPv4 privadas (10/8, 172.16/12, 192.168/16) de las interfaces no internas, sin duplicados. */
export function privateIPv4s(interfaces: Interfaces): string[] {
  const out: string[] = [];
  for (const list of Object.values(interfaces)) {
    for (const i of list ?? []) {
      if (i.family === "IPv4" && !i.internal && isPrivateIPv4(i.address) && !out.includes(i.address)) {
        out.push(i.address);
      }
    }
  }
  return out;
}

export function lanUrls(ips: string[], port: number): string[] {
  return ips.map((ip) => `http://${ip}:${port}`);
}

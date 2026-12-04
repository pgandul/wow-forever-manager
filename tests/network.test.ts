import { describe, it, expect } from "vitest";
import type { NetworkInterfaceInfo } from "node:os";
import { privateIPv4s, lanUrls } from "@/lib/network";

const iface = (address: string, family: "IPv4" | "IPv6" = "IPv4", internal = false) =>
  ({ address, family, internal, netmask: "", mac: "", cidr: null }) as NetworkInterfaceInfo;

describe("privateIPv4s", () => {
  it("devuelve solo IPv4 privadas no internas, sin duplicados", () => {
    const ifaces = {
      lo0: [iface("127.0.0.1", "IPv4", true)],
      en0: [iface("192.168.0.37"), iface("fe80::1", "IPv6")],
      en1: [iface("10.0.0.5"), iface("192.168.0.37")],
      bridge: [iface("172.20.1.2")],
      public: [iface("8.8.8.8"), iface("172.32.0.1")],
      empty: undefined,
    };
    expect(privateIPv4s(ifaces)).toEqual(["192.168.0.37", "10.0.0.5", "172.20.1.2"]);
  });
});

describe("lanUrls", () => {
  it("construye las URLs con el puerto", () => {
    expect(lanUrls(["192.168.0.37"], 3000)).toEqual(["http://192.168.0.37:3000"]);
  });
});

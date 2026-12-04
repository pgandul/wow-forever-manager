import type { NextConfig } from "next";
import os from "node:os";
import { privateIPv4s } from "./lib/network";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["better-sqlite3"],
  // En `npm run dev`, permite abrir la app desde otros dispositivos de la red local
  // (por IP de este equipo o por nombre .local) sin que Next bloquee los recursos de desarrollo.
  allowedDevOrigins: [...privateIPv4s(os.networkInterfaces()), "*.local"],
};

export default nextConfig;

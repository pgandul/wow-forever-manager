// Muestra las URLs con las que abrir la app desde otros dispositivos de la red local.
import os from "node:os";
import { lanUrls, privateIPv4s } from "../lib/network.ts";

const port = Number(process.env.APP_PORT) || 3000;
const urls = lanUrls(privateIPv4s(os.networkInterfaces()), port);

if (urls.length === 0) {
  console.log("No se ha encontrado ninguna IP de red local en este equipo.");
} else {
  console.log("Abre la armería desde otro dispositivo de tu red con:");
  for (const url of urls) console.log(`  ${url}`);
}

import assert from "node:assert/strict";
import { mock, test } from "node:test";

mock.module("expo-speech", {
  namedExports: {
    VoiceQuality: { Default: "Default", Enhanced: "Enhanced" },
    getAvailableVoicesAsync: async () => [
      { identifier: "en-us-x-iob-network", name: "", quality: "Enhanced", language: "en-US" },
      { identifier: "en-us-x-sfg-local", name: "", quality: "Default", language: "en-US" },
    ],
  },
});

const { choisirVoix, ecarterVoix } = await import("../src/voix.ts");
const { byCode } = await import("../src/languages.ts");

test("la voix de l'appareil passe avant la voix réseau, et une voix qui s'est tue n'est plus choisie", async () => {
  const en = byCode("en");
  assert.equal(await choisirVoix(en), "en-us-x-sfg-local");

  ecarterVoix("en-us-x-sfg-local");

  assert.equal(await choisirVoix(en), "en-us-x-iob-network");
});

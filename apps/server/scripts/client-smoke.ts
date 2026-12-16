import { Client } from "@colyseus/sdk";
import { PRESET_HOUSES } from "@realms/shared";

// WORLD_SERVER_URL permet de viser un serveur de test (autre port) sans toucher à la partie en cours.
const client = new Client(process.env.WORLD_SERVER_URL ?? "ws://localhost:2567");
let failures = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "✔" : "✘"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};
const snapshot = () => (room.state as { toJSON(): Record<string, any> }).toJSON();
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const house = PRESET_HOUSES.find((h) => h.seatId === "east")!;

const room = await client.joinOrCreate("world", { house });
console.log("joined as", room.sessionId);

room.onMessage("event", (event) => console.log("event:", JSON.stringify(event)));

await new Promise((r) => setTimeout(r, 1500));
const state = (room.state as { toJSON(): Record<string, any> }).toJSON();
const me = state.lords[room.sessionId];
console.log("time", state.gameTimeMs, "lords", Object.keys(state.lords).length, "armies", Object.keys(state.armies).length);
console.log("me:", me.seatId, JSON.parse(me.houseJson).name, JSON.stringify(me.resources));

room.send("command", { type: "recruit", unit: "archer" });
room.send("command", { type: "recruit", unit: "dragon" });
await new Promise((r) => setTimeout(r, 800));
const after = (room.state as { toJSON(): Record<string, any> }).toJSON();
const mine = Object.values(after.armies).filter((a: any) => a.ownerId === room.sessionId);
console.log("my armies:", mine.length, "gold:", after.lords[room.sessionId].resources.gold);
console.log(
  "castles:",
  Object.values(after.castles)
    .map((c: any) => `${c.id}=${c.ownerId === room.sessionId ? "moi" : c.ownerId}(${Math.round(c.hp)}/${c.maxHp})`)
    .join(" "),
);

// Ordres invalides : château inconnu (ignoré), marche en mer (refusée avec un avis).
const army = mine[0] as { id: string };
room.send("command", { type: "siege", armyId: army.id, castleId: "atlantide" });
room.send("command", { type: "move", armyId: army.id, x: 0, z: 400 });
await new Promise((r) => setTimeout(r, 600));
const moved = (room.state as { toJSON(): Record<string, any> }).toJSON().armies[army.id];
console.log("after invalid orders: moving", moved.moving, "siegeTarget", JSON.stringify(moved.siegeTargetId));

/* ---------- Suite du Seigneur et garnison : synchronisation Colyseus ---------- */
{
  const state0 = snapshot();
  check("chaque régiment synchronisé porte un rôle (garnison par défaut)", Object.values(state0.armies).every((a: any) => a.role === "garrison"));
  check("le Seigneur synchronise sa cible (engagedId)", state0.heroes[room.sessionId]?.engagedId === "");

  // Ordres invalides : rôle inconnu, régiment d'autrui, appel sans régiment proche.
  const mine0 = Object.values(state0.armies).filter((a: any) => a.ownerId === room.sessionId) as { id: string }[];
  const foreign = Object.values(state0.armies).find((a: any) => a.ownerId !== room.sessionId) as { id: string };
  room.send("command", { type: "setRole", armyId: mine0[0].id, role: "general" });
  room.send("command", { type: "setRole", armyId: foreign.id, role: "escort" });
  await pause(400);
  const state1 = snapshot();
  check(
    "rôle inconnu et régiment d'autrui ignorés",
    state1.armies[mine0[0].id].role === "garrison" && state1.armies[foreign.id].role === "garrison",
  );

  // Recrute de quoi remplir la suite (5 régiments à portée), puis appelle la suite.
  for (let i = 0; i < 5; i++) room.send("command", { type: "recruit", unit: "infantry" });
  await pause(500);
  room.send("command", { type: "callEscort" });
  await pause(500);
  const state2 = snapshot();
  const mine = Object.values(state2.armies).filter((a: any) => a.ownerId === room.sessionId) as { id: string; role: string }[];
  const escorts = mine.filter((a) => a.role === "escort");
  check(`G : la suite synchronisée compte ${Math.min(4, mine.length)} régiments au plus`, escorts.length >= 1 && escorts.length <= 4, `${escorts.length} en suite sur ${mine.length}`);
  check("la garnison reste synchronisée en parallèle", mine.some((a) => a.role === "garrison") || mine.length <= 4);

  // La suite suit le Seigneur : on le fait marcher, les régiments doivent bouger (positions synchronisées).
  const hero0 = state2.heroes[room.sessionId];
  const before = Object.fromEntries(escorts.map((a: any) => [a.id, [state2.armies[a.id].x, state2.armies[a.id].z]]));
  const toCenter = Math.hypot(hero0.x, hero0.z) || 1;
  room.send("command", { type: "heroMove", x: hero0.x - (hero0.x / toCenter) * 45, z: hero0.z - (hero0.z / toCenter) * 45 });
  await pause(9500);
  const state3 = snapshot();
  const heroNow = state3.heroes[room.sessionId];
  const moved = escorts.filter((a: any) => Math.hypot(state3.armies[a.id].x - before[a.id][0], state3.armies[a.id].z - before[a.id][1]) > 1);
  const close = escorts.filter((a: any) => Math.hypot(state3.armies[a.id].x - heroNow.x, state3.armies[a.id].z - heroNow.z) < 45);
  check(
    "la suite suit le Seigneur en marche (positions synchronisées)",
    moved.length >= escorts.length - 1 && close.length === escorts.length,
    `${moved.length} déplacés, ${close.length}/${escorts.length} à moins de 45 pas du Seigneur`,
  );

  // « Renvoyer au château » : tous les rôles repassent en garnison.
  room.send("command", { type: "dismissEscort" });
  await pause(500);
  const state4 = snapshot();
  check("renvoyer au château : plus aucune escorte synchronisée", Object.values(state4.armies).every((a: any) => a.role === "garrison"));

  // Plafond côté serveur : 5 régiments, 4 acceptés.
  for (const army of mine) room.send("command", { type: "setRole", armyId: army.id, role: "escort" });
  await pause(500);
  const state5 = snapshot();
  const capped = Object.values(state5.armies).filter((a: any) => a.ownerId === room.sessionId && a.role === "escort").length;
  check("plafond de 4 régiments en escorte imposé par le serveur", capped === Math.min(4, mine.length), String(capped));
}

try {
  await client.joinOrCreate("world", { house: { ...house, id: "custom", isCustom: true, name: "x".repeat(80), primaryColor: "red" } });
  console.log("invalid house accepted?!");
} catch (error) {
  console.log("invalid house rejected:", (error as Error).message);
}

await room.leave();
console.log(failures === 0 ? "\nSynchronisation Colyseus : tout passe." : `\n${failures} échec(s).`);
process.exit(failures === 0 ? 0 : 1);

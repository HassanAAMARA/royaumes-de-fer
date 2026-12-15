import { Client } from "@colyseus/sdk";
import { PRESET_HOUSES } from "@realms/shared";

const client = new Client("ws://localhost:2567");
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

try {
  await client.joinOrCreate("world", { house: { ...house, id: "custom", isCustom: true, name: "x".repeat(80), primaryColor: "red" } });
  console.log("invalid house accepted?!");
} catch (error) {
  console.log("invalid house rejected:", (error as Error).message);
}

await room.leave();
process.exit(0);

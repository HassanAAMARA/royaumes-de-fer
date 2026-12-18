import { PRESET_HOUSES, SEATS, WorldSim, aiLordId } from "@realms/shared";
const sim = new WorldSim({ allowTimeScale: true });
sim.addPlayer("p1", PRESET_HOUSES.find((h) => h.seatId === "north")!);
const mine = Object.values(sim.state.armies).filter((a) => a.ownerId === "p1");
console.log("mes régiments", mine.length, mine.map((a) => a.unit + ":" + a.role).join(","));
const foes = Object.values(sim.state.castles).filter((c) => c.ownerId !== "p1");
const target = foes.reduce((a, b) => Math.hypot(SEATS[a.id].x - SEATS.north.x, SEATS[a.id].z - SEATS.north.z) < Math.hypot(SEATS[b.id].x - SEATS.north.x, SEATS[b.id].z - SEATS.north.z) ? a : b);
console.log("cible", target.id, target.ownerId, "hp", target.hp);
for (const a of mine) sim.handleCommand("p1", { type: "siege", armyId: a.id, castleId: target.id });
const log = () => {
  const t = Math.round(sim.state.gameTimeMs / 1000);
  const castle = sim.state.castles[target.id];
  const d = mine.map((a) => Math.round(Math.hypot(a.x - SEATS[target.id].x, a.z - SEATS[target.id].z))).join(",");
  console.log(t + "s", "dist au château", d, "assiège", mine.map((a) => (a.besieging ? 1 : 0)).join(""), "cible", mine.map((a) => a.siegeTargetId || "-").join(","), "hp", castle.hp.toFixed(0), "owner", castle.ownerId, "vivants", mine.filter((a) => sim.state.armies[a.id]).length);
};
for (let i = 0; i < 12; i++) { for (let k = 0; k < 200; k++) sim.step(50 * 1); log(); }

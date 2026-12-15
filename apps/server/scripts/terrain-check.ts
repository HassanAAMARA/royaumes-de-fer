import { getNavGrid, getWorldTerrain, rallyPoint, RIVERS, SEAT_IDS, SEATS } from "@realms/shared";

const terrain = getWorldTerrain();
let t = performance.now();
const nav = getNavGrid();
console.log(`navgrid built in ${(performance.now() - t).toFixed(0)} ms`);

for (const seat of SEAT_IDS) {
  const s = SEATS[seat];
  const bad: number[] = [];
  for (let i = 0; i < 15; i++) {
    const [x, z] = rallyPoint(seat, i);
    if (!nav.isPassable(x, z, false)) bad.push(i);
  }
  console.log(`${seat}: h=${terrain.heightAt(s.x, s.z).toFixed(1)} water=${terrain.isWater(s.x, s.z)} badRally=[${bad.join(",")}]`);
}

for (const river of RIVERS) {
  let water = 0;
  let riverCells = 0;
  let samples = 0;
  for (let i = 0; i < river.points.length - 1; i++) {
    const [ax, az] = river.points[i];
    const [bx, bz] = river.points[i + 1];
    for (let k = 0; k < 10; k++) {
      const x = ax + ((bx - ax) * k) / 10;
      const z = az + ((bz - az) * k) / 10;
      samples++;
      if (terrain.isWater(x, z)) water++;
      if (terrain.isRiver(x, z)) riverCells++;
    }
  }
  console.log(`${river.name}: water ${water}/${samples}, river ${riverCells}/${samples}`);
}

let forest = 0;
let land = 0;
for (let x = -200; x <= 200; x += 5) {
  for (let z = -200; z <= 200; z += 5) {
    if (terrain.isWater(x, z)) continue;
    land++;
    if (terrain.forestAt(x, z) > 0.5) forest++;
  }
}
console.log(`forest coverage: ${((forest / land) * 100).toFixed(1)}% of land`);

const pairs: [string, string][] = [["north", "south"], ["west", "east"], ["crown", "north"], ["south", "east"]];
for (const [a, b] of pairs) {
  const from = rallyPoint(a as never, 0);
  const to = rallyPoint(b as never, 0);
  t = performance.now();
  const summer = nav.findPath(from, to, false);
  const winter = nav.findPath(from, to, true);
  const len = (p: [number, number][] | null) => {
    if (!p) return "none";
    let d = 0;
    let prev = from;
    for (const q of p) {
      d += Math.hypot(q[0] - prev[0], q[1] - prev[1]);
      prev = q;
    }
    return `${p.length} wp / ${d.toFixed(0)} m`;
  };
  console.log(`${a}->${b}: straight ${Math.hypot(to[0] - from[0], to[1] - from[1]).toFixed(0)} m, summer ${len(summer)}, winter ${len(winter)} (${(performance.now() - t).toFixed(1)} ms)`);
}

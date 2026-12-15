import { defineRoom, defineServer } from "colyseus";
import { WorldRoom } from "./rooms/WorldRoom.ts";

const port = Number(process.env.PORT ?? 2567);

const server = defineServer({
  rooms: {
    world: defineRoom(WorldRoom),
  },
});

await server.listen(port);
console.log(`[server] Royaumes de Fer — Colyseus à l'écoute sur ws://localhost:${port}`);

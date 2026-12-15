"use client";

import type { Heraldry } from "@realms/shared";
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { createBannerTexture } from "@/heraldry/bannerTexture";
import { CASTLE, getCastleKit } from "./castleKit";

type Vec3 = [number, number, number];

interface PartProps {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  position: Vec3;
  rotationY?: number;
  scale?: Vec3;
}

function Part({ geometry, material, position, rotationY = 0, scale }: PartProps) {
  return (
    <mesh
      geometry={geometry}
      material={material}
      position={position}
      rotation-y={rotationY}
      scale={scale}
      castShadow
      receiveShadow
    />
  );
}

interface InstancedPartProps {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrices: THREE.Matrix4[];
  castShadow?: boolean;
}

function InstancedPart({ geometry, material, matrices, castShadow = true }: InstancedPartProps) {
  const ref = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [matrices]);

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, matrices.length]}
      castShadow={castShadow}
      receiveShadow
    />
  );
}

const BANNER_WIDTH = 5;

function Banner({ heraldry, position, phase }: { heraldry: Heraldry; position: Vec3; phase: number }) {
  const mesh = useRef<THREE.Mesh>(null);
  const { primaryColor, secondaryColor, sigil } = heraldry;
  const texture = useMemo(
    () => createBannerTexture({ primaryColor, secondaryColor, sigil }),
    [primaryColor, secondaryColor, sigil],
  );
  useEffect(() => () => texture.dispose(), [texture]);

  const geometry = useMemo(
    () => new THREE.PlaneGeometry(BANNER_WIDTH, 3, 20, 8).translate(BANNER_WIDTH / 2, 0, 0),
    [],
  );
  const restX = useMemo(() => {
    const positions = geometry.attributes.position as THREE.BufferAttribute;
    return Float32Array.from({ length: positions.count }, (_, i) => positions.getX(i));
  }, [geometry]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(({ clock }) => {
    const cloth = mesh.current?.geometry;
    if (!cloth) return;
    const positions = cloth.attributes.position as THREE.BufferAttribute;
    const t = clock.elapsedTime;
    for (let i = 0; i < positions.count; i++) {
      const x = restX[i];
      // L'amplitude croît depuis la hampe vers le bord libre.
      positions.setZ(i, Math.sin(x * 1.3 - t * 3.2 + phase) * 0.35 * (x / BANNER_WIDTH));
    }
    positions.needsUpdate = true;
    cloth.computeVertexNormals();
  });

  return (
    <mesh ref={mesh} geometry={geometry} position={position} castShadow>
      <meshStandardMaterial map={texture} side={THREE.DoubleSide} roughness={0.85} />
    </mesh>
  );
}

export interface CastleProps {
  position: Vec3;
  rotationY?: number;
  heraldry: Heraldry;
  bannerPhase?: number;
}

export function Castle({ position, rotationY = 0, heraldry, bannerPhase = 0 }: CastleProps) {
  const { materials: m, geometries: g, southSegment, merlonMatrices, windowMatrices } = getCastleKit();
  const { wallHalf: W, wallHeight, towerHeight, gateHalf, keep, turret } = CASTLE;
  const corners: [number, number][] = [
    [-W, -W],
    [W, -W],
    [-W, W],
    [W, W],
  ];

  return (
    <group position={position} rotation-y={rotationY}>
      <Part geometry={g.foundation} material={m.foundation} position={[0, -1.2, 2]} />

      {/* Courtines */}
      <Part geometry={g.wall} material={m.stone} position={[0, wallHeight / 2, -W]} />
      <Part geometry={g.wall} material={m.stone} position={[W, wallHeight / 2, 0]} rotationY={Math.PI / 2} />
      <Part geometry={g.wall} material={m.stone} position={[-W, wallHeight / 2, 0]} rotationY={Math.PI / 2} />
      <Part geometry={g.southWall} material={m.stone} position={[-(W - southSegment / 2), wallHeight / 2, W]} />
      <Part geometry={g.southWall} material={m.stone} position={[W - southSegment / 2, wallHeight / 2, W]} />

      {/* Tours d'angle */}
      {corners.map(([x, z]) => (
        <group key={`${x}:${z}`} position={[x, 0, z]}>
          <Part geometry={g.tower} material={m.stone} position={[0, towerHeight / 2, 0]} />
          <Part geometry={g.towerCorbel} material={m.stone} position={[0, towerHeight + 0.6, 0]} />
          <Part geometry={g.towerRoof} material={m.roof} position={[0, towerHeight + 1.2 + 4, 0]} />
        </group>
      ))}

      {/* Châtelet d'entrée */}
      <Part geometry={g.gateTower} material={m.stone} position={[-(gateHalf + 2), 5.5, W]} />
      <Part geometry={g.gateTower} material={m.stone} position={[gateHalf + 2, 5.5, W]} />
      <Part geometry={g.gateLintel} material={m.stone} position={[0, 9.5, W]} />
      <Part geometry={g.gate} material={m.wood} position={[0, 4, W + 1.5]} />

      {/* Donjon et tourelle */}
      <Part geometry={g.keep} material={m.stone} position={[0, keep.height / 2, keep.z]} />
      <Part geometry={g.keepDoor} material={m.wood} position={[0, 1.8, keep.z + keep.depth / 2 + 0.15]} />
      <Part geometry={g.turret} material={m.stone} position={[turret.x, turret.height / 2, turret.z]} />
      <Part geometry={g.turretRoof} material={m.roof} position={[turret.x, turret.height + 3, turret.z]} />

      {/* Dépendances dans la cour */}
      {[-10, 10].map((x) => (
        <group key={x} position={[x, 0, 6]}>
          <Part geometry={g.house} material={m.plaster} position={[0, 1.75, 0]} />
          <Part geometry={g.houseRoof} material={m.wood} position={[0, 5, 0]} scale={[7.6, 3, 5.6]} />
        </group>
      ))}

      <InstancedPart geometry={g.merlon} material={m.stone} matrices={merlonMatrices} />
      <InstancedPart geometry={g.window} material={m.window} matrices={windowMatrices} castShadow={false} />

      <Part geometry={g.pole} material={m.iron} position={[0, keep.height + 4, keep.z]} />
      <Banner heraldry={heraldry} phase={bannerPhase} position={[0.12, keep.height + 6.4, keep.z]} />

      {/* Braseros de la cour */}
      <pointLight color="#ff9a3c" intensity={160} distance={45} decay={2} position={[0, 6, 8]} />
    </group>
  );
}

"use client";

import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import * as THREE from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { useWorldStore } from "@/stores/worldStore";
import { heroControl } from "../lord/heroControl";
import { terrain } from "../world/heightmap";

declare global {
  interface Window {
    __realms?: {
      store: typeof useWorldStore;
      scene: THREE.Scene;
      gl: THREE.WebGLRenderer;
      /** Position écran (px, relative au canvas) d'un point au sol. */
      project(x: number, z: number, lift?: number): { x: number; y: number };
      /** Cadre la caméra sur (x, z) : distance, azimut et élévation en degrés. */
      focus(x: number, z: number, distance: number, azimuthDeg?: number, elevationDeg?: number, lift?: number): void;
      /** Vue Incarnée : position prédite et orientation de la caméra d'épaule. */
      heroControl: typeof heroControl;
      heightAt(x: number, z: number): number;
    };
  }
}

/** Accès de test (développement uniquement) pour les scénarios automatisés. */
export function DevBridge() {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const controls = useThree((s) => s.controls) as OrbitControls | null;

  useEffect(() => {
    window.__realms = {
      store: useWorldStore,
      scene,
      gl,
      heroControl,
      heightAt: (x, z) => terrain.heightAt(x, z),
      project(x, z, lift = 0) {
        const v = new THREE.Vector3(x, terrain.heightAt(x, z) + lift, z).project(camera);
        return { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height };
      },
      focus(x, z, distance, azimuthDeg = 30, elevationDeg = 35, lift = 0) {
        const y = terrain.heightAt(x, z) + lift;
        const az = THREE.MathUtils.degToRad(azimuthDeg);
        const el = THREE.MathUtils.degToRad(elevationDeg);
        camera.position.set(
          x + Math.sin(az) * Math.cos(el) * distance,
          y + Math.sin(el) * distance,
          z + Math.cos(az) * Math.cos(el) * distance,
        );
        if (controls) {
          controls.target.set(x, y, z);
          controls.update();
        } else {
          camera.lookAt(x, y, z);
        }
      },
    };
    return () => {
      delete window.__realms;
    };
  }, [camera, size, scene, gl, controls]);

  return null;
}

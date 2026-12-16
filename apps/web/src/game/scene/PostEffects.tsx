"use client";

import { useThree } from "@react-three/fiber";
import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { useEffect } from "react";
import * as THREE from "three";
import { useSettingsStore } from "@/stores/settingsStore";
import { useWorldStore } from "@/stores/worldStore";
import { fxEnabled } from "../debug/fxFlags";

/**
 * Chaîne de post-traitement : occlusion ambiante (contacts sombres au pied des murs, des arbres
 * et des soldats), halo des lumières vives, étalonnage froid et désaturé, vignette.
 * Le Canvas est en `flat` : le tone mapping ACES est appliqué ici, une seule fois.
 */
export function PostEffects() {
  const quality = useSettingsStore((s) => s.graphics);
  const embodied = useWorldStore((s) => s.cameraMode === "embodied");
  const post = quality !== "low" && fxEnabled("post");
  useRendererToneMapping(!post);
  if (!post) return null;

  const ao = quality === "high" && fxEnabled("ao");
  return (
    <EffectComposer multisampling={0}>
      <>
        {ao && (
          <N8AO
            halfRes
            quality="performance"
            aoRadius={embodied ? 2.2 : 6}
            distanceFalloff={embodied ? 0.6 : 1.2}
            intensity={embodied ? 2.4 : 3}
            color="#0d0c10"
          />
        )}
      </>
      <>{fxEnabled("bloom") && <Bloom mipmapBlur luminanceThreshold={1.1} luminanceSmoothing={0.2} intensity={0.4} radius={0.6} />}</>
      <HueSaturation saturation={-0.1} />
      <BrightnessContrast brightness={0.01} contrast={0.08} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.32} darkness={0.55} />
      <>{fxEnabled("smaa") && <SMAA />}</>
    </EffectComposer>
  );
}

/** Sans post-traitement, le moteur applique lui-même le tone mapping ACES (recompilation unique au changement). */
function useRendererToneMapping(direct: boolean) {
  const get = useThree((s) => s.get);
  useEffect(() => {
    const { gl, scene } = get();
    const mode = direct ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    if (gl.toneMapping === mode) return;
    gl.toneMapping = mode;
    scene.traverse((object) => {
      const material = (object as THREE.Mesh).material;
      for (const m of Array.isArray(material) ? material : material ? [material] : []) m.needsUpdate = true;
    });
  }, [get, direct]);
}

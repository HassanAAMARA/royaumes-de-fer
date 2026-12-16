import * as THREE from "three";

const glsl = String.raw;

/** Échantillons gardés et durée de vie d'un échantillon (secondes) : un ruban court et vif. */
const SAMPLES = 28;
const LIFE = 0.2;

const VERTEX = glsl`
attribute float aAlpha;
attribute float aEdge;
varying float vAlpha;
varying float vEdge;
void main() {
  vAlpha = aAlpha;
  vEdge = aEdge;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = glsl`
uniform vec3 uColor;
uniform float uIntensity;
varying float vAlpha;
varying float vEdge;
void main() {
  // Cœur presque blanc vers la pointe, frange colorée vers la garde.
  float edge = smoothstep(0.0, 1.0, vEdge);
  vec3 color = mix(uColor, vec3(1.0, 0.97, 0.9), edge * edge * 0.7);
  float alpha = vAlpha * (0.25 + 0.75 * edge) * uIntensity;
  if (alpha <= 0.002) discard;
  gl_FragColor = vec4(color * alpha, alpha);
}
`;

interface Sample {
  base: THREE.Vector3;
  tip: THREE.Vector3;
  age: number;
}

/**
 * Ruban lumineux tendu entre la garde et la pointe de l'épée, en coordonnées monde.
 * Toujours rendu (alpha nul au repos) : son shader est compilé dès l'arrivée du Seigneur, pas au premier coup.
 */
export class SwordTrail {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly samples: Sample[] = [];
  private readonly position = new Float32Array(SAMPLES * 2 * 3);
  private readonly alpha = new Float32Array(SAMPLES * 2);

  constructor(color: THREE.ColorRepresentation) {
    const geometry = new THREE.BufferGeometry();
    const edge = new Float32Array(SAMPLES * 2);
    const index: number[] = [];
    for (let i = 0; i < SAMPLES; i++) {
      edge[i * 2] = 0;
      edge[i * 2 + 1] = 1;
      if (i < SAMPLES - 1) {
        const a = i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    geometry.setAttribute("position", new THREE.BufferAttribute(this.position, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("aEdge", new THREE.BufferAttribute(edge, 1));
    geometry.setIndex(index);
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uColor: { value: new THREE.Color(color) }, uIntensity: { value: 1 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.matrixAutoUpdate = false;
  }

  setColor(color: THREE.ColorRepresentation, intensity: number) {
    this.mesh.material.uniforms.uColor.value.set(color);
    this.mesh.material.uniforms.uIntensity.value = intensity;
  }

  /** Vieillit le ruban de `dt` secondes et, si `emitting`, ajoute la position actuelle de la lame. */
  update(base: THREE.Vector3, tip: THREE.Vector3, emitting: boolean, dt: number) {
    for (const sample of this.samples) sample.age += dt;
    while (this.samples.length > 0 && this.samples[this.samples.length - 1].age > LIFE) this.samples.pop();
    if (emitting) {
      const recycled = this.samples.length >= SAMPLES ? this.samples.pop() : undefined;
      const sample = recycled ?? { base: new THREE.Vector3(), tip: new THREE.Vector3(), age: 0 };
      sample.base.copy(base);
      sample.tip.copy(tip);
      sample.age = 0;
      this.samples.unshift(sample);
    }

    const count = this.samples.length;
    for (let i = 0; i < SAMPLES; i++) {
      // Au-delà des échantillons vivants, les sommets se replient sur le dernier (triangles dégénérés).
      const sample = this.samples[Math.min(i, count - 1)];
      const alive = i < count && sample;
      const fade = alive ? Math.pow(1 - sample.age / LIFE, 1.6) : 0;
      if (sample) {
        sample.base.toArray(this.position, i * 6);
        sample.tip.toArray(this.position, i * 6 + 3);
      }
      this.alpha[i * 2] = fade;
      this.alpha[i * 2 + 1] = fade;
    }
    const attributes = this.mesh.geometry.attributes;
    attributes.position.needsUpdate = true;
    attributes.aAlpha.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

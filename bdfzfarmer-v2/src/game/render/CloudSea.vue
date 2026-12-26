<script setup lang="ts">
import { useRenderLoop } from '@tresjs/core'

const uniforms = { uTime: { value: 0 } }

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const fragmentShader = /* glsl */ `
uniform float uTime;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.0, 9.0);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 p = vUv * 48.0;
  float t = uTime * 0.03;
  float n = fbm(p + vec2(t, t * 0.35));
  float n2 = fbm(p * 1.65 + vec2(-t * 1.2, 3.0));
  float v = n * 0.64 + n2 * 0.46;
  float c = smoothstep(0.43, 0.63, v);
  vec3 col = mix(vec3(0.58, 0.78, 0.94), vec3(0.985, 0.996, 1.0), c);
  col = mix(col, vec3(0.47, 0.69, 0.90), smoothstep(0.64, 0.84, n2) * 0.4);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`

const { onLoop } = useRenderLoop()
onLoop(({ elapsed }) => {
  uniforms.uTime.value = elapsed
})
</script>

<template>
  <TresMesh :rotation-x="-Math.PI / 2" :position="[0, -2.8, 0]">
    <TresPlaneGeometry :args="[420, 420, 1, 1]" />
    <TresShaderMaterial
      :vertex-shader="vertexShader"
      :fragment-shader="fragmentShader"
      :uniforms="uniforms"
    />
  </TresMesh>
</template>

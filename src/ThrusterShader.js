import * as THREE from 'three';

const vertexShader = `
varying vec2 vUv;
varying vec3 vNormal;

void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const fragmentShader = `
uniform float uTime;
uniform float uIntensity;
uniform vec3 uColorA;
uniform vec3 uColorB;

varying vec2 vUv;

// Simple pseudo-random noise
float random(vec2 st) {
    return fract(sin(dot(st.xy, vec2(12.9898,78.233))) * 43758.5453123);
}

// 2D Noise
float noise(vec2 st) {
    vec2 i = floor(st);
    vec2 f = fract(st);

    float a = random(i);
    float b = random(i + vec2(1.0, 0.0));
    float c = random(i + vec2(0.0, 1.0));
    float d = random(i + vec2(1.0, 1.0));

    vec2 u = f * f * (3.0 - 2.0 * f);

    return mix(a, b, u.x) +
            (c - a)* u.y * (1.0 - u.x) +
            (d - b) * u.x * u.y;
}

void main() {
    // If intensity is very low, make it invisible
    if (uIntensity < 0.01) discard;

    // UV.y is 0 at bottom (wide part of cone usually), 1 at tip.
    // We want the "flame" to flow from the nozzle (y=0) to the tip (y=1).
    // Or if the cone is inverted... let's assume standard UVs.
    
    // Noise scroll
    vec2 noiseUV = vUv * vec2(3.0, 1.0);
    noiseUV.y -= uTime * 20.0; // Fast flow

    float n = noise(noiseUV);
    
    // Core shape: Brightest at center (UV.x = 0.5?), fading to edges
    // Actually UV mapping on a cone wraps around X.
    // So we don't necessarily have a "center" in X unless we look at view angle.
    // But we can use Fresnel or just rely on the additive blending.
    
    // Vertical Gradient: Bright at base (0.0), fade to tip (1.0)
    // We'll invert y so 1.0 is base, 0.0 is tip for calculation
    float v = 1.0 - vUv.y;
    
    // Shape the flame: constrict it at the tip
    float shape = smoothstep(0.0, 0.2, v); 
    
    // Intensity modulation
    float energy = n * uIntensity + (uIntensity * 2.0 * v);
    
    // Color mixing
    vec3 color = mix(uColorB, uColorA, clamp(energy - 0.5, 0.0, 1.0));
    
    // Alpha: Fade out at the tip and edges
    float alpha = energy * shape;
    
    // Hard cutoff for a "shock diamond" look? Or soft gas?
    // Let's go soft gas.
    
    gl_FragColor = vec4(color, alpha);
}
`;

export function createThrusterMaterial() {
    return new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
            uTime: { value: 0 },
            uIntensity: { value: 0 }, 
            uColorA: { value: new THREE.Color(0xffaa00) }, // Orange/White Core
            uColorB: { value: new THREE.Color(0xff0000) }  // Red/Purple Edge
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
    });
}
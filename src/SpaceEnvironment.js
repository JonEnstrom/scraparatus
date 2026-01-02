import * as THREE from 'three';

// Vertex shader for the space skybox
const skyboxVertexShader = `
varying vec3 vWorldPosition;
varying vec3 vDirection;

void main() {
    vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Fragment shader for outer space with stars, nebulae, and cosmic effects
const skyboxFragmentShader = `
varying vec3 vWorldPosition;
varying vec3 vDirection;

uniform float uTime;
uniform vec3 uNebulaColor1;
uniform vec3 uNebulaColor2;
uniform vec3 uNebulaColor3;
uniform vec3 uSkyColor1;
uniform vec3 uSkyColor2;
uniform float uNebulaIntensity;
uniform float uStarBrightness;

// Hash functions for procedural generation
float hash(float n) { return fract(sin(n) * 43758.5453123); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }

vec3 hash33(vec3 p) {
    p = vec3(dot(p, vec3(127.1, 311.7, 74.7)),
             dot(p, vec3(269.5, 183.3, 246.1)),
             dot(p, vec3(113.5, 271.9, 124.6)));
    return fract(sin(p) * 43758.5453123);
}

// Simplex-like 3D noise
float noise3D(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);

    float n = i.x + i.y * 157.0 + 113.0 * i.z;
    return mix(
        mix(mix(hash(n + 0.0), hash(n + 1.0), f.x),
            mix(hash(n + 157.0), hash(n + 158.0), f.x), f.y),
        mix(mix(hash(n + 113.0), hash(n + 114.0), f.x),
            mix(hash(n + 270.0), hash(n + 271.0), f.x), f.y), f.z);
}

// FBM (Fractal Brownian Motion) for nebula clouds
float fbm(vec3 p) {
    float value = 0.0;
    float amplitude = 0.5;
    float frequency = 1.0;
    for (int i = 0; i < 6; i++) {
        value += amplitude * noise3D(p * frequency);
        amplitude *= 0.5;
        frequency *= 2.0;
    }
    return value;
}

// Voronoi for star clusters
float voronoi(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    float minDist = 1.0;

    for (int x = -1; x <= 1; x++) {
        for (int y = -1; y <= 1; y++) {
            for (int z = -1; z <= 1; z++) {
                vec3 neighbor = vec3(float(x), float(y), float(z));
                vec3 point = hash33(i + neighbor);
                vec3 diff = neighbor + point - f;
                float dist = length(diff);
                minDist = min(minDist, dist);
            }
        }
    }
    return minDist;
}

// Star field with varying brightness and colors
vec3 getStars(vec3 dir) {
    vec3 color = vec3(0.0);

    // Multiple layers of stars at different densities
    for (float layer = 0.0; layer < 3.0; layer++) {
        // Much larger scale to push stars far away
        float scale = 800.0 + layer * 400.0;
        vec3 p = dir * scale;
        vec3 i = floor(p);
        vec3 f = fract(p);

        // Check all surrounding cells to eliminate grid artifacts
        for (int x = -1; x <= 1; x++) {
            for (int y = -1; y <= 1; y++) {
                for (int z = -1; z <= 1; z++) {
                    vec3 cell = i + vec3(float(x), float(y), float(z));
                    float starChance = hash3(cell);

                    // Only some cells have stars
                    if (starChance > 0.97 - layer * 0.01) {
                        vec3 starPos = hash33(cell);
                        vec3 diff = (vec3(float(x), float(y), float(z)) + starPos) - f;
                        float dist = length(diff);

                        // Only render if star is reasonably far from cell edge
                        // This prevents artifacts at cell boundaries
                        if (dist < 1.5) {
                            // Star brightness with twinkle
                            float brightness = hash3(cell + 100.0);
                            float twinkle = sin(uTime * (2.0 + brightness * 3.0) + brightness * 100.0) * 0.3 + 0.7;

                            // Smaller star size for point-like appearance
                            float starSize = 0.008 + brightness * 0.012;
                            float star = smoothstep(starSize, 0.0, dist) * twinkle;

                            // Star color variation (white, blue, yellow, red)
                            float colorVar = hash3(cell + 200.0);
                            vec3 starColor;
                            if (colorVar < 0.5) {
                                starColor = vec3(1.0, 1.0, 1.0); // White
                            } else if (colorVar < 0.7) {
                                starColor = vec3(0.7, 0.8, 1.0); // Blue
                            } else if (colorVar < 0.85) {
                                starColor = vec3(1.0, 0.95, 0.8); // Yellow
                            } else {
                                starColor = vec3(1.0, 0.6, 0.4); // Red giant
                            }

                            color += star * starColor * (0.5 + brightness * 1.5);
                        }
                    }
                }
            }
        }
    }

    return color;
}

// Nebula clouds with multiple colors
vec3 getNebula(vec3 dir) {
    vec3 color = vec3(0.0);

    // Nebula layer 1 - Purple/magenta
    float n1 = fbm(dir * 2.0 + vec3(uTime * 0.01, 0.0, 0.0));
    n1 = smoothstep(0.4, 0.8, n1);
    color += uNebulaColor1 * n1 * 0.3;

    // Nebula layer 2 - Cyan/teal
    float n2 = fbm(dir * 1.5 + vec3(100.0, uTime * 0.008, 50.0));
    n2 = smoothstep(0.45, 0.85, n2);
    color += uNebulaColor2 * n2 * 0.25;

    // Nebula layer 3 - Orange/gold (emission nebula)
    float n3 = fbm(dir * 3.0 + vec3(-50.0, 20.0, uTime * 0.005));
    n3 = smoothstep(0.5, 0.9, n3);
    color += uNebulaColor3 * n3 * 0.2;

    // Add some bright emission spots
    float emission = fbm(dir * 8.0);
    emission = pow(max(0.0, emission - 0.6) * 2.5, 2.0);
    color += vec3(1.0, 0.8, 0.9) * emission * 0.15;

    return color;
}

// Distant galaxy
vec3 getGalaxy(vec3 dir, vec3 galaxyDir, float size, vec3 color1, vec3 color2) {
    float angle = acos(dot(normalize(dir), normalize(galaxyDir)));
    float dist = angle / size;

    if (dist > 1.5) return vec3(0.0);

    // Galaxy spiral structure
    vec2 galaxyUV = vec2(
        atan(dir.x - galaxyDir.x, dir.z - galaxyDir.z),
        length(dir.xz - galaxyDir.xz)
    );

    // Core glow
    float core = exp(-dist * dist * 8.0);

    // Spiral arms
    float spiral = sin(galaxyUV.x * 3.0 + galaxyUV.y * 10.0 + uTime * 0.05);
    spiral = smoothstep(-0.2, 1.0, spiral);

    // Disk falloff
    float disk = exp(-dist * dist * 3.0) * (1.0 - smoothstep(0.0, 1.0, dist));

    vec3 galaxyColor = mix(color1, color2, dist);
    galaxyColor += vec3(1.0, 0.9, 0.8) * core * 2.0;

    return galaxyColor * (core * 0.8 + disk * spiral * 0.3);
}

// Distant planet
vec3 getPlanet(vec3 dir, vec3 planetDir, float size, vec3 color, float rings) {
    float angle = acos(clamp(dot(normalize(dir), normalize(planetDir)), -1.0, 1.0));
    float dist = angle / size;

    if (dist > 2.0) return vec3(0.0);

    vec3 result = vec3(0.0);

    // Planet sphere
    if (dist < 1.0) {
        // Sphere shading (fake lighting from top-right)
        vec3 lightDir = normalize(vec3(0.5, 0.5, -0.3));
        vec3 localDir = normalize(dir - planetDir * dot(dir, planetDir));
        float shade = dot(localDir, lightDir) * 0.5 + 0.5;

        // Atmospheric rim
        float rim = 1.0 - sqrt(1.0 - dist * dist);
        vec3 rimColor = color * 1.5 + vec3(0.2, 0.3, 0.5);

        result = mix(color * shade, rimColor, pow(rim, 2.0));

        // Surface detail
        float detail = noise3D(dir * 50.0) * 0.1;
        result += detail;
    }

    // Rings
    if (rings > 0.0 && dist > 0.8 && dist < 1.8) {
        float ringDist = (dist - 0.8) / 1.0;
        float ringPattern = sin(ringDist * 30.0) * 0.5 + 0.5;
        ringPattern *= smoothstep(0.0, 0.1, ringDist) * smoothstep(1.0, 0.7, ringDist);

        // Ring gaps
        float gaps = smoothstep(0.3, 0.35, ringDist) * smoothstep(0.55, 0.5, ringDist);
        gaps += smoothstep(0.65, 0.7, ringDist);
        ringPattern *= gaps;

        vec3 ringColor = mix(color * 0.8, vec3(0.9, 0.85, 0.7), 0.5);
        result += ringColor * ringPattern * 0.5 * rings;
    }

    return result;
}

// Asteroid field (distant)
vec3 getAsteroids(vec3 dir) {
    vec3 color = vec3(0.0);

    // Only in a band around the horizon
    float horizonBand = 1.0 - abs(dir.y);
    horizonBand = smoothstep(0.7, 0.95, horizonBand);

    if (horizonBand > 0.0) {
        float asteroidNoise = voronoi(dir * 100.0);
        float asteroids = smoothstep(0.1, 0.05, asteroidNoise);

        // Vary asteroid brightness
        float brightness = hash3(floor(dir * 100.0)) * 0.5 + 0.3;
        color = vec3(0.4, 0.35, 0.3) * asteroids * brightness * horizonBand * 0.3;
    }

    return color;
}

void main() {
    vec3 dir = normalize(vDirection);

    // Base sky color - gradient based on vertical position
    float skyGradient = dir.y * 0.5 + 0.5; // 0 at bottom, 1 at top
    vec3 baseSky = mix(uSkyColor1, uSkyColor2, skyGradient);

    // Add noise variation to sky gradient for more organic feel
    float cosmicBg = fbm(dir * 2.0);
    baseSky += mix(uSkyColor1, uSkyColor2, cosmicBg) * 0.5;

    // Large scale swirling color bands
    float largeNoise = fbm(dir * 0.5 + vec3(uTime * 0.01, 0.0, 0.0));
    baseSky += mix(uNebulaColor1, uNebulaColor2, largeNoise) * 0.2 * (uNebulaIntensity - 1.0);

    // Use baseSky as foundation (clamped to avoid over-brightness in dark mode)
    vec3 spaceColor = baseSky * min(uNebulaIntensity * 0.8, 2.5);

    // Stars (affected by star brightness)
    vec3 stars = getStars(dir) * uStarBrightness * 2.0;

    // Nebulae (affected by intensity)
    vec3 nebula = getNebula(dir) * uNebulaIntensity * 1.5;

    // Additional nebula layer - big sweeping clouds across the sky
    float bigNebula1 = fbm(dir * 1.0 + vec3(uTime * 0.008, 0.0, 0.0));
    bigNebula1 = smoothstep(0.25, 0.65, bigNebula1);
    vec3 bigNebulaColor1 = mix(uNebulaColor1, uNebulaColor3, fbm(dir * 2.0));

    float bigNebula2 = fbm(dir * 0.7 + vec3(0.0, uTime * 0.006, 50.0));
    bigNebula2 = smoothstep(0.2, 0.6, bigNebula2);
    vec3 bigNebulaColor2 = mix(uNebulaColor2, uNebulaColor1, fbm(dir * 1.5 + vec3(100.0)));

    float bigNebula3 = fbm(dir * 1.3 + vec3(uTime * 0.004, 30.0, uTime * 0.002));
    bigNebula3 = smoothstep(0.3, 0.7, bigNebula3);
    vec3 bigNebulaColor3 = mix(uNebulaColor3, uNebulaColor2, fbm(dir * 1.8));

    // Combine big nebula layers with intensity control
    vec3 bigNebulaCombined = bigNebulaColor1 * bigNebula1 * 0.25
                          + bigNebulaColor2 * bigNebula2 * 0.2
                          + bigNebulaColor3 * bigNebula3 * 0.15;
    bigNebulaCombined *= max(0.0, uNebulaIntensity - 1.0) * 0.5; // Only visible when intensity > 1

    // Distant galaxies
    vec3 galaxy1 = getGalaxy(dir, normalize(vec3(0.8, 0.3, -0.5)), 0.15,
                             vec3(0.8, 0.6, 1.0), vec3(0.3, 0.5, 1.0));
    vec3 galaxy2 = getGalaxy(dir, normalize(vec3(-0.6, 0.5, 0.6)), 0.08,
                             vec3(1.0, 0.8, 0.6), vec3(0.6, 0.4, 0.8));

    // Distant planets
    vec3 planet1 = getPlanet(dir, normalize(vec3(0.9, 0.1, 0.4)), 0.05,
                             vec3(0.8, 0.4, 0.3), 1.0); // Gas giant with rings
    vec3 planet2 = getPlanet(dir, normalize(vec3(-0.7, 0.2, -0.7)), 0.03,
                             vec3(0.3, 0.5, 0.8), 0.0); // Blue planet
    vec3 planet3 = getPlanet(dir, normalize(vec3(0.2, 0.4, 0.9)), 0.02,
                             vec3(0.6, 0.55, 0.5), 0.3); // Small rocky with faint rings

    // Asteroid field in distance
    vec3 asteroids = getAsteroids(dir);

    // Combine all layers
    vec3 finalColor = spaceColor;
    finalColor += bigNebulaCombined;
    finalColor += nebula;
    finalColor += stars;
    finalColor += galaxy1 + galaxy2;
    finalColor += planet1 + planet2 + planet3;
    finalColor += asteroids;

    // Subtle vignette toward edges
    float vignette = 1.0 - length(dir.xz) * 0.1;
    finalColor *= vignette;

    gl_FragColor = vec4(finalColor, 1.0);
}
`;

// Grid floor shader for space - more subtle, energy grid style
const floorVertexShader = `
varying vec3 vWorldPosition;
varying vec2 vUv;

void main() {
    vUv = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const floorFragmentShader = `
varying vec3 vWorldPosition;
varying vec2 vUv;

uniform float uTime;
uniform vec3 uGridColor;
uniform float uGridSize;
uniform float uFadeRadius;
uniform vec3 uGoalPosition;
uniform float uGoalActive;

float hash(float n) { return fract(sin(n) * 43758.5453123); }

float getGridLine(float val, float size) {
    float r = val / size;
    float f = fwidth(r);
    if (f < 0.0001) return 0.0;
    float dist = abs(fract(r - 0.5) - 0.5);
    return 1.0 - min(dist / f, 1.0);
}

void main() {
    vec3 pos = vWorldPosition;

    // Grid lines
    float gridSmall = max(getGridLine(pos.x, uGridSize), getGridLine(pos.z, uGridSize));
    float gridLarge = max(getGridLine(pos.x, uGridSize * 5.0), getGridLine(pos.z, uGridSize * 5.0));

    // Combine grids with energy pulse
    float pulse = sin(uTime * 0.5) * 0.2 + 0.8;
    vec3 gridColor = uGridColor * (gridSmall * 0.3 + gridLarge * 0.7) * pulse;

    // Energy flow along grid lines
    float flowX = sin(pos.x * 0.5 + uTime * 2.0) * 0.5 + 0.5;
    float flowZ = sin(pos.z * 0.5 - uTime * 1.5) * 0.5 + 0.5;
    float flow = max(flowX * gridLarge, flowZ * gridLarge) * 0.3;
    gridColor += uGridColor * flow;

    // Distance fade
    float dist = length(pos.xz);
    float fade = 1.0 - smoothstep(uFadeRadius * 0.4, uFadeRadius, dist);

    // Hex pattern overlay for extra tech feel
    vec2 hexUV = pos.xz / 3.0;
    vec2 hexGrid = abs(fract(hexUV) - 0.5);
    float hex = smoothstep(0.4, 0.35, max(hexGrid.x, hexGrid.y));
    gridColor += uGridColor * hex * 0.1 * fade;

    // Goal Zone Floor Effect
    if (uGoalActive > -0.5) { 
        float goalDist = distance(pos.xz, uGoalPosition.xz);
        // Larger radius glow
        float goalGlow = 1.0 - smoothstep(0.0, 20.0, goalDist);
        // Ripple effect
        float ripple = sin(goalDist * 0.5 - uTime * 2.0) * 0.5 + 0.5;
        
        vec3 baseGoalColor = vec3(0.0, 1.0, 0.0);
        vec3 activeGoalColor = vec3(0.0, 1.0, 1.0);
        vec3 gColor = mix(baseGoalColor, activeGoalColor, uGoalActive);

        // Mix it into the grid color strongly
        gridColor += gColor * goalGlow * (0.4 + 0.4 * ripple) * fade;
    }

    vec3 finalColor = gridColor * fade;
    float alpha = (gridSmall * 0.5 + gridLarge + hex * 0.2) * fade;
    
    // Add goal glow opacity
    if (uGoalActive > -0.5) {
        float goalDist = distance(pos.xz, uGoalPosition.xz);
        float goalGlow = 1.0 - smoothstep(0.0, 20.0, goalDist);
        alpha += goalGlow * 0.3 * fade;
    }

    gl_FragColor = vec4(finalColor, alpha * 0.8);
}
`;

// Black hole / singularity shader for dramatic falling effect
const blackHoleVertexShader = `
varying vec3 vWorldPosition;
varying vec2 vUv;
varying vec3 vNormal;

void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const blackHoleFragmentShader = `
varying vec3 vWorldPosition;
varying vec2 vUv;
varying vec3 vNormal;

uniform float uTime;
uniform vec3 uCameraPos;

#define PI 3.14159265359

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
        f.y
    );
}

float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 5; i++) {
        value += amplitude * noise(p);
        p *= 2.0;
        amplitude *= 0.5;
    }
    return value;
}

void main() {
    vec2 center = vec2(0.5, 0.5);
    vec2 uv = vUv;
    vec2 toCenter = uv - center;
    float dist = length(toCenter);
    float angle = atan(toCenter.y, toCenter.x);

    // Event horizon (pure black center)
    float eventHorizon = smoothstep(0.08, 0.05, dist);

    // Accretion disk
    float diskRadius = smoothstep(0.5, 0.1, dist) * smoothstep(0.05, 0.12, dist);

    // Spiral arms in the accretion disk
    float spiral = sin(angle * 5.0 - dist * 20.0 + uTime * 2.0);
    spiral = spiral * 0.5 + 0.5;

    // Turbulence in the disk
    vec2 turbUV = vec2(angle / PI, dist * 10.0);
    float turb = fbm(turbUV * 3.0 + vec2(uTime * 0.5, 0.0));

    // Hot inner disk (white/blue)
    vec3 innerColor = vec3(0.8, 0.9, 1.0);
    // Middle disk (orange/yellow)
    vec3 midColor = vec3(1.0, 0.6, 0.2);
    // Outer disk (red/dark)
    vec3 outerColor = vec3(0.8, 0.2, 0.1);

    float innerMask = smoothstep(0.2, 0.1, dist);
    float midMask = smoothstep(0.35, 0.15, dist) * smoothstep(0.1, 0.2, dist);
    float outerMask = smoothstep(0.5, 0.25, dist) * smoothstep(0.15, 0.3, dist);

    vec3 diskColor = innerColor * innerMask * 2.0 +
                     midColor * midMask * (0.8 + spiral * 0.4 + turb * 0.3) +
                     outerColor * outerMask * (0.5 + spiral * 0.3 + turb * 0.2);

    // Gravitational lensing effect (warped stars behind)
    float lensing = smoothstep(0.5, 0.15, dist) * smoothstep(0.08, 0.15, dist);
    vec2 lensedUV = uv + toCenter * lensing * 0.5;
    float lensedStars = hash(floor(lensedUV * 200.0)) > 0.98 ? 1.0 : 0.0;
    lensedStars *= lensing * 2.0;

    // Photon sphere (bright ring just outside event horizon)
    float photonSphere = smoothstep(0.12, 0.09, dist) * smoothstep(0.06, 0.09, dist);
    vec3 photonColor = vec3(1.0, 0.95, 0.9) * photonSphere * 3.0;

    // Jets (relativistic plasma jets from poles - visible from above)
    float jetAngle = abs(dot(vNormal, vec3(0.0, 1.0, 0.0)));
    float jet = pow(jetAngle, 8.0) * smoothstep(0.1, 0.05, dist);
    vec3 jetColor = vec3(0.5, 0.7, 1.0) * jet * 2.0;

    // Combine
    vec3 finalColor = vec3(0.0);
    finalColor += diskColor * diskRadius;
    finalColor += photonColor;
    finalColor += vec3(lensedStars);
    finalColor += jetColor;

    // Event horizon blacks everything out
    finalColor *= (1.0 - eventHorizon);

    // Alpha based on disk visibility
    float alpha = diskRadius + photonSphere * 0.5 + eventHorizon + jet * 0.5;
    alpha = clamp(alpha, 0.0, 1.0);

    // Distance from camera fade (so it's visible from far)
    float camDist = length(vWorldPosition - uCameraPos);
    float distFade = smoothstep(500.0, 100.0, camDist);

    gl_FragColor = vec4(finalColor, alpha * distFade);
}
`;

export class SpaceEnvironment {
    constructor(scene, variant = 'space') {
        this.scene = scene;
        this.meshes = [];
        this.variant = variant; // 'space' or 'nebula'

        // Skybox uniforms - colors depend on variant
        if (variant === 'nebula') {
            this.skyboxUniforms = {
                uTime: { value: 0 },
                uNebulaColor1: { value: new THREE.Color(2.0, 0.3, 0.8) },  // Vivid magenta/pink (Boosted)
                uNebulaColor2: { value: new THREE.Color(0.0, 1.6, 2.0) },   // Electric cyan (Boosted)
                uNebulaColor3: { value: new THREE.Color(2.0, 1.0, 0.0) },   // Bright orange (Boosted)
                uSkyColor1: { value: new THREE.Color(0.6, 0.1, 0.8) },     // Vibrant purple
                uSkyColor2: { value: new THREE.Color(0.0, 0.4, 0.8) },     // Rich blue
                uNebulaIntensity: { value: 4.0 },
                uStarBrightness: { value: 3.5 }
            };
        } else {
            this.skyboxUniforms = {
                uTime: { value: 0 },
                uNebulaColor1: { value: new THREE.Color(1.2, 0.4, 1.6) },  // Purple (Boosted)
                uNebulaColor2: { value: new THREE.Color(0.2, 1.2, 1.4) },  // Cyan (Boosted)
                uNebulaColor3: { value: new THREE.Color(2.0, 1.0, 0.4) },  // Orange (Boosted)
                uSkyColor1: { value: new THREE.Color(0.02, 0.02, 0.06) },  // Near black
                uSkyColor2: { value: new THREE.Color(0.04, 0.02, 0.06) },  // Near black
                uNebulaIntensity: { value: 1.5 },
                uStarBrightness: { value: 2.0 }
            };
        }

        // Floor uniforms - color depends on variant
        if (variant === 'nebula') {
            this.floorUniforms = {
                uTime: { value: 0 },
                uGridColor: { value: new THREE.Color(0.9, 0.4, 0.8) }, // Pink/magenta
                uGridSize: { value: 2.0 },
                uFadeRadius: { value: 100.0 },
                uGoalPosition: { value: new THREE.Vector3(0, -1000, 0) },
                uGoalActive: { value: -1.0 }
            };
            this.baseFloorColor = 0x150520; // Dark purple
        } else {
            this.floorUniforms = {
                uTime: { value: 0 },
                uGridColor: { value: new THREE.Color(0.0, 0.8, 1.0) }, // Cyan
                uGridSize: { value: 2.0 },
                uFadeRadius: { value: 100.0 },
                uGoalPosition: { value: new THREE.Vector3(0, -1000, 0) },
                uGoalActive: { value: -1.0 }
            };
            this.baseFloorColor = 0x000510; // Dark blue
        }

        // Black hole uniforms
        this.blackHoleUniforms = {
            uTime: { value: 0 },
            uCameraPos: { value: new THREE.Vector3() }
        };

        this.init();
    }

    setGoal(position, active) {
        if (position) {
            this.floorUniforms.uGoalPosition.value.copy(position);
        }
        this.floorUniforms.uGoalActive.value = active;
    }

    init() {
        this.createSkybox();
        this.createFloor();
        this.createBlackHole();
        this.createAmbientParticles();
    }

    createSkybox() {
        // Large inverted sphere for skybox
        const geometry = new THREE.SphereGeometry(900, 64, 64);
        geometry.scale(-1, 1, 1); // Invert for inside view

        const material = new THREE.ShaderMaterial({
            vertexShader: skyboxVertexShader,
            fragmentShader: skyboxFragmentShader,
            uniforms: this.skyboxUniforms,
            side: THREE.BackSide,
            depthWrite: false
        });

        this.skybox = new THREE.Mesh(geometry, material);
        this.skybox.renderOrder = -100;
        this.scene.add(this.skybox);
        this.meshes.push(this.skybox);
    }

    createFloor() {
        // Match physics platform size (150x150 in space mode)
        const floorSize = 150;

        // Solid base plane to block black hole visibility
        const baseGeometry = new THREE.PlaneGeometry(floorSize, floorSize, 1, 1);
        baseGeometry.rotateX(-Math.PI / 2);

        const baseMaterial = new THREE.MeshBasicMaterial({
            color: this.baseFloorColor,
            side: THREE.FrontSide,
            depthWrite: true
        });

        this.baseFloor = new THREE.Mesh(baseGeometry, baseMaterial);
        this.baseFloor.position.y = 0.0; // At ground level
        this.baseFloor.renderOrder = -2;
        this.scene.add(this.baseFloor);
        this.meshes.push(this.baseFloor);

        // Shadow receiving plane - offset significantly to prevent z-fighting
        const shadowGeometry = new THREE.PlaneGeometry(floorSize, floorSize);
        shadowGeometry.rotateX(-Math.PI / 2);
        const shadowMaterial = new THREE.ShadowMaterial({ opacity: 0.6, depthWrite: false });
        this.shadowPlane = new THREE.Mesh(shadowGeometry, shadowMaterial);
        this.shadowPlane.position.y = 0.02; // Sufficient offset from base
        this.shadowPlane.receiveShadow = true;
        this.scene.add(this.shadowPlane);
        this.meshes.push(this.shadowPlane);

        // Energy grid floor on top (covers physics plane area)
        // Uses polygon offset to prevent z-fighting with shadow plane
        const geometry = new THREE.PlaneGeometry(floorSize, floorSize, 1, 1);
        geometry.rotateX(-Math.PI / 2);

        const material = new THREE.ShaderMaterial({
            vertexShader: floorVertexShader,
            fragmentShader: floorFragmentShader,
            uniforms: this.floorUniforms,
            transparent: true,
            depthWrite: false,
            side: THREE.FrontSide,
            extensions: { derivatives: true },
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1
        });

        this.floor = new THREE.Mesh(geometry, material);
        this.floor.position.y = 0.03; // Above shadow plane with larger offset
        this.floor.renderOrder = -1;
        this.scene.add(this.floor);
        this.meshes.push(this.floor);
    }

    createBlackHole() {
        // Massive black hole below the play area for dramatic falling
        const geometry = new THREE.PlaneGeometry(150, 150, 1, 1);
        geometry.rotateX(-Math.PI / 2);

        const material = new THREE.ShaderMaterial({
            vertexShader: blackHoleVertexShader,
            fragmentShader: blackHoleFragmentShader,
            uniforms: this.blackHoleUniforms,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending
        });

        this.blackHole = new THREE.Mesh(geometry, material);
        this.blackHole.position.y = -150; // Far below the play area
        this.blackHole.renderOrder = -2;
        this.scene.add(this.blackHole);
        this.meshes.push(this.blackHole);

        // Add point light for the accretion disk glow
        this.blackHoleLight = new THREE.PointLight(0xff6600, 2, 300);
        this.blackHoleLight.position.set(0, -100, 0);
        this.scene.add(this.blackHoleLight);
    }

    createAmbientParticles() {
        // Floating dust/debris particles for depth perception
        const particleCount = 1000;
        const positions = new Float32Array(particleCount * 3);
        const colors = new Float32Array(particleCount * 3);
        const sizes = new Float32Array(particleCount);

        for (let i = 0; i < particleCount; i++) {
            // Distribute in a large volume around the play area
            // Increased range for Multiplayer compatibility
            positions[i * 3] = (Math.random() - 0.5) * 600; // Covered -300 to +300
            positions[i * 3 + 1] = (Math.random() - 0.5) * 100 + 25;
            positions[i * 3 + 2] = (Math.random() - 0.5) * 600; // Covered -300 to +300

            // Subtle color variation (gray to slight blue/orange tint)
            const brightness = 0.3 + Math.random() * 0.4;
            const tint = Math.random();
            if (tint < 0.3) {
                colors[i * 3] = brightness * 0.8;
                colors[i * 3 + 1] = brightness * 0.9;
                colors[i * 3 + 2] = brightness;
            } else if (tint < 0.6) {
                colors[i * 3] = brightness;
                colors[i * 3 + 1] = brightness * 0.9;
                colors[i * 3 + 2] = brightness * 0.7;
            } else {
                colors[i * 3] = brightness;
                colors[i * 3 + 1] = brightness;
                colors[i * 3 + 2] = brightness;
            }

            sizes[i] = 0.1 + Math.random() * 0.3;
        }

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

        const material = new THREE.PointsMaterial({
            size: 0.2,
            vertexColors: true,
            transparent: true,
            opacity: 0.6,
            sizeAttenuation: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });

        this.particles = new THREE.Points(geometry, material);
        this.scene.add(this.particles);
        this.meshes.push(this.particles);

        // Store initial positions for animation
        this.particleBasePositions = positions.slice();
    }

    update(time, camera) {
        // Update all shader uniforms
        this.skyboxUniforms.uTime.value = time;
        this.floorUniforms.uTime.value = time;
        this.blackHoleUniforms.uTime.value = time;

        if (this.divider && this.divider.material.uniforms) {
            this.divider.material.uniforms.uTime.value = time;
        }

        if (camera) {
            this.blackHoleUniforms.uCameraPos.value.copy(camera.position);

            // Move skybox with camera
            this.skybox.position.copy(camera.position);
        }

        // Animate ambient particles (slow drift)
        if (this.particles) {
            const positions = this.particles.geometry.attributes.position.array;
            for (let i = 0; i < positions.length / 3; i++) {
                const baseX = this.particleBasePositions[i * 3];
                const baseY = this.particleBasePositions[i * 3 + 1];
                const baseZ = this.particleBasePositions[i * 3 + 2];

                // Slow orbital drift
                positions[i * 3] = baseX + Math.sin(time * 0.1 + i * 0.1) * 2;
                positions[i * 3 + 1] = baseY + Math.sin(time * 0.15 + i * 0.05) * 1;
                positions[i * 3 + 2] = baseZ + Math.cos(time * 0.1 + i * 0.1) * 2;
            }
            this.particles.geometry.attributes.position.needsUpdate = true;
        }

        // Pulsate black hole light
        if (this.blackHoleLight) {
            this.blackHoleLight.intensity = 2 + Math.sin(time * 0.5) * 0.5;
        }
    }

    enableMultiplayerDivider() {
        if (this.divider) return;
        
        // Increase fade radius for MP
        if (this.floorUniforms) this.floorUniforms.uFadeRadius.value = 300.0;

        // Shift/Expand floor for MP
        if (this.baseFloor) {
            this.baseFloor.scale.set(2, 1, 1);
            this.baseFloor.position.x = 75;
        }
        if (this.shadowPlane) {
            this.shadowPlane.scale.set(2, 1, 1);
            this.shadowPlane.position.x = 75;
        }
        if (this.floor) {
            this.floor.scale.set(2, 1, 1);
            this.floor.position.x = 75;
        }

        // Create a "Force Field" divider at X=75
        // Reduced size per request: Width 300 -> 240, Height 25 -> 16
        const width = 240;
        const height = 16;
        const geo = new THREE.PlaneGeometry(width, height, 60, 4);
        
        const vertexShader = `
            varying vec2 vUv;
            varying vec3 vPos;
            uniform float uTime;
            
            void main() {
                vUv = uv;
                vPos = position;
                
                // Subtle vertex wave for "breathing" effect
                vec3 pos = position;
                float wave = sin(uv.x * 10.0 + uTime * 0.5) * 0.5 + sin(uv.y * 5.0 - uTime * 0.3) * 0.5;
                pos.z += wave * 0.5; // Move in/out slightly
                
                gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
            }
        `;

        const fragmentShader = `
            uniform float uTime;
            uniform vec3 uColor;
            varying vec2 vUv;
            varying vec3 vPos;

            // Simple pseudo-noise
            float hash(vec2 p) {
                return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
            }
            
            float noise(vec2 p) {
                vec2 i = floor(p);
                vec2 f = fract(p);
                f = f*f*(3.0-2.0*f);
                return mix(mix(hash(i + vec2(0.0,0.0)), hash(i + vec2(1.0,0.0)), f.x),
                           mix(hash(i + vec2(0.0,1.0)), hash(i + vec2(1.0,1.0)), f.x), f.y);
            }

            void main() {
                // Coordinates
                vec2 uv = vUv;
                
                // Edge fading (Softbox effect)
                float edgeX = smoothstep(0.0, 0.2, uv.x) * smoothstep(1.0, 0.8, uv.x);
                // Fade out both top and bottom edges
                float fadeBottom = smoothstep(0.0, 0.1, uv.y);
                float fadeTop = smoothstep(1.0, 0.8, uv.y);
                float edges = edgeX * fadeBottom * fadeTop;
                
                // Flowing Energy Noise
                // Slow moving, stretched vertically
                float n1 = noise(vec2(uv.x * 10.0, uv.y * 2.0 - uTime * 0.2));
                float n2 = noise(vec2(uv.x * 20.0 + uTime * 0.1, uv.y * 5.0 + uTime * 0.3));
                
                float energy = n1 * 0.6 + n2 * 0.4;
                
                // Interference lines (thin horizontal scanlines moving slowly up)
                float scan = sin(uv.y * 50.0 - uTime * 1.0) * 0.5 + 0.5;
                scan = pow(scan, 8.0) * 0.1; // Very subtle sharp lines
                
                // Color composition
                vec3 col = uColor;
                
                // Alpha calculation
                // Base alpha is very low (glassy)
                // Energy adds hotspots
                float alpha = (0.05 + energy * 0.1 + scan) * edges;

                if (alpha < 0.01) discard;

                gl_FragColor = vec4(col + vec3(energy * 0.3), alpha);
            }
        `;

        const mat = new THREE.ShaderMaterial({
            uniforms: {
                uTime: { value: 0 },
                uColor: { value: new THREE.Color(0x66ccff) } // Soft Light Blue
            },
            vertexShader: vertexShader,
            fragmentShader: fragmentShader,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending
        });
        
        this.divider = new THREE.Mesh(geo, mat);
        this.divider.rotation.y = Math.PI / 2; // Face X axis
        this.divider.position.set(75, height / 2, 0); // Centered vertically
        
        this.scene.add(this.divider);
        this.meshes.push(this.divider); // Ensure it gets cleaned up on dispose
    }

    disableMultiplayerDivider() {
        if (this.divider) {
            // Restore fade radius
            if (this.floorUniforms) this.floorUniforms.uFadeRadius.value = 100.0;

            this.scene.remove(this.divider);
            // Remove from meshes array
            const index = this.meshes.indexOf(this.divider);
            if (index > -1) this.meshes.splice(index, 1);
            
            if (this.divider.geometry) this.divider.geometry.dispose();
            if (this.divider.material) this.divider.material.dispose();
            this.divider = null;

            // Reset floor
            if (this.baseFloor) {
                this.baseFloor.scale.set(1, 1, 1);
                this.baseFloor.position.x = 0;
            }
            if (this.shadowPlane) {
                this.shadowPlane.scale.set(1, 1, 1);
                this.shadowPlane.position.x = 0;
            }
            if (this.floor) {
                this.floor.scale.set(1, 1, 1);
                this.floor.position.x = 0;
            }
        }
    }

    dispose() {
        this.meshes.forEach(mesh => {
            this.scene.remove(mesh);
            if (mesh.geometry) mesh.geometry.dispose();
            if (mesh.material) {
                if (Array.isArray(mesh.material)) {
                    mesh.material.forEach(m => m.dispose());
                } else {
                    mesh.material.dispose();
                }
            }
        });

        if (this.blackHoleLight) {
            this.scene.remove(this.blackHoleLight);
        }

        this.meshes = [];
    }
}

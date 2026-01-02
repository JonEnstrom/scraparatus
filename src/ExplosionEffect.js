import * as THREE from 'three';

// --- Shared Noise Function (Simplex) ---
const noiseChunk = `
vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x, 289.0);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314 * r;}
float snoise(vec3 v){ 
  const vec2  C = vec2(1.0/6.0, 1.0/3.0) ;
  const vec4  D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i  = floor(v + dot(v, C.yyy) );
  vec3 x0 = v - i + dot(i, C.xxx) ;
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min( g.xyz, l.zxy );
  vec3 i2 = max( g.xyz, l.zxy );
  vec3 x1 = x0 - i1 + 1.0 * C.xxx;
  vec3 x2 = x0 - i2 + 2.0 * C.xxx;
  vec3 x3 = x0 - 1.0 + 3.0 * C.xxx;
  i = mod(i, 289.0 ); 
  vec4 p = permute( permute( permute( 
             i.z + vec4(0.0, i1.z, i2.z, 1.0 ))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0 )) 
           + i.x + vec4(0.0, i1.x, i2.x, 1.0 ));
  float n_ = 1.0/7.0;
  vec3  ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z *ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_ );
  vec4 x = x_ *ns.x + ns.yyyy;
  vec4 y = y_ *ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4( x.xy, y.xy );
  vec4 b1 = vec4( x.zw, y.zw );
  vec4 s0 = floor(b0)*2.0 + 1.0;
  vec4 s1 = floor(b1)*2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy ;
  vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww ;
  vec3 p0 = vec3(a0.xy,h.x);
  vec3 p1 = vec3(a0.zw,h.y);
  vec3 p2 = vec3(a1.xy,h.z);
  vec3 p3 = vec3(a1.zw,h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2, p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  return 42.0 * dot( m*m, vec4( dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3) ) );
}
`;

// --- CORE FIREBALL SHADER ---
const coreVertexShader = `
uniform float uTime;
varying vec2 vUv;
varying float vNoise;
varying vec3 vNormal;
varying vec3 vViewPosition;

${noiseChunk}

void main() {
  vUv = uv;
  vNormal = normalize(normalMatrix * normal);
  
  // Turbulent noise - faster and higher frequency
  float n = snoise(position * 3.0 + vec3(0.0, uTime * 4.0, 0.0));
  vNoise = n;
  
  // Explosion expansion
  // Scaled down significantly
  float expansion = 0.8 + (1.0 - exp(-uTime * 8.0)) * 1.5;
  
  // Displacement with noise
  vec3 newPos = position + normal * (n * 0.4 + expansion * 0.5);
  
  vec4 mvPosition = modelViewMatrix * vec4(newPos, 1.0);
  vViewPosition = -mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const coreFragmentShader = `
uniform float uTime;
varying float vNoise;
varying vec3 vNormal;
varying vec3 vViewPosition;

void main() {
  // Intense Fire Palette
  vec3 colorWhite = vec3(3.0, 3.0, 2.0); // Super bright center
  vec3 colorYellow = vec3(1.0, 0.9, 0.1);
  vec3 colorOrange = vec3(1.0, 0.5, 0.0);
  vec3 colorRed = vec3(0.8, 0.1, 0.0);
  vec3 colorSmoke = vec3(0.05, 0.05, 0.05);

  // Remap noise
  float n = vNoise * 0.5 + 0.5; // 0..1
  
  // Time phases
  // uTime goes 0 -> 1 approx
  float t = clamp(uTime, 0.0, 1.0);
  
  vec3 color;
  
  // Color Evolution
  if (t < 0.15) {
      color = mix(colorWhite, colorYellow, t / 0.15);
  } else if (t < 0.4) {
      color = mix(colorYellow, colorOrange, (t - 0.15) / 0.25);
  } else if (t < 0.7) {
      color = mix(colorOrange, colorRed, (t - 0.4) / 0.3);
  } else {
      color = mix(colorRed, colorSmoke, (t - 0.7) / 0.3);
  }
  
  // Add noise detail to color
  color += vec3(0.1, 0.05, 0.0) * n;

  // Fresnel / Rim for volume feeling
  vec3 normal = normalize(vNormal);
  vec3 viewDir = normalize(vViewPosition);
  float rim = 1.0 - max(0.0, dot(normal, viewDir));
  
  // Bright rim early on
  color += colorOrange * pow(rim, 2.0) * (1.0 - t);

  // Dissolve/Erode
  float alpha = 1.0;
  if (t > 0.6) {
      float dissolve = (t - 0.6) * 2.5; // 0 -> 1
      if (n < dissolve) discard;
      // Burning edge
      if (n < dissolve + 0.1) color = vec3(1.0, 0.2, 0.0) * 2.0; 
  }

  gl_FragColor = vec4(color, alpha);
}
`;

// --- SPARKS (PARTICLES) SHADER ---
const sparksVertexShader = `
uniform float uTime;
attribute vec3 aVelocity;
varying float vLife;

void main() {
  // Explosive burst
  // Position = Start + Vel * (1 - exp(-kt)) - Gravity
  
  float t = uTime * 2.0; // Speed up sparks
  
  // Drag effect: Particles slow down
  // Reduced offset multiplier from 4.0 to 2.0
  vec3 posOffset = aVelocity * (1.0 - exp(-t * 2.0)) * 2.0;
  
  vec3 pos = position + posOffset;
  
  // Gravity
  pos.y -= 5.0 * t * t; 
  
  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  
  gl_Position = projectionMatrix * mvPosition;
  
  // Size attenuation
  gl_PointSize = (8.0 * (1.0 - t * 0.5)) * (10.0 / -mvPosition.z);
  
  vLife = 1.0 - t * 0.6;
}
`;

const sparksFragmentShader = `
varying float vLife;

void main() {
  if (vLife <= 0.0) discard;
  
  vec2 coord = gl_PointCoord - vec2(0.5);
  if (length(coord) > 0.5) discard;
  
  // White -> Gold -> Red
  vec3 color = mix(vec3(1.0, 0.2, 0.0), vec3(1.0, 1.0, 0.8), vLife);
  
  gl_FragColor = vec4(color, vLife);
}
`;

// --- SHOCKWAVE RING SHADER ---
const waveVertexShader = `
uniform float uTime;
varying vec2 vUv;

void main() {
  vUv = uv;
  // Fast expansion
  // Reduced scale from 20.0 to 8.0
  float scale = 0.5 + uTime * 8.0;
  vec3 pos = position * scale;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

const waveFragmentShader = `
uniform float uTime;
varying vec2 vUv;

void main() {
  // Quick fade
  float alpha = 1.0 - smoothstep(0.0, 0.4, uTime);
  
  // Radial fade
  // RingGeometry UVs: x is radial (0 inner, 1 outer), y is angular
  // We want a pulse
  
  float dist = abs(vUv.x - 0.5) * 2.0; 
  float wave = smoothstep(1.0, 0.0, dist);
  
  alpha *= wave;
  
  if (alpha < 0.01) discard;
  
  vec3 color = vec3(1.0, 0.9, 0.7);
  gl_FragColor = vec4(color, alpha * 0.8);
}
`;


export class ExplosionEffect {
    constructor(scene) {
        this.scene = scene;
        this.poolSize = 50; 
        this.pool = [];
        
        // --- Shared Geometries ---
        this.coreGeometry = new THREE.IcosahedronGeometry(1, 4); // More detail
        
        // Sparks
        const particleCount = 60;
        this.sparksGeometry = new THREE.BufferGeometry();
        const positions = new Float32Array(particleCount * 3);
        const velocities = new Float32Array(particleCount * 3);
        
        for(let i=0; i<particleCount; i++) {
            positions[i*3] = 0; positions[i*3+1] = 0; positions[i*3+2] = 0;
            
            // Random direction in sphere
            const u = Math.random();
            const v = Math.random();
            const theta = 2 * Math.PI * u;
            const phi = Math.acos(2 * v - 1);
            const speed = 2.0 + Math.random() * 4.0; // Higher speed
            
            velocities[i*3] = speed * Math.sin(phi) * Math.cos(theta);
            velocities[i*3+1] = speed * Math.sin(phi) * Math.sin(theta);
            velocities[i*3+2] = speed * Math.cos(phi);
        }
        
        this.sparksGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        this.sparksGeometry.setAttribute('aVelocity', new THREE.BufferAttribute(velocities, 3));
        
        // Shockwave
        this.waveGeometry = new THREE.RingGeometry(0.5, 1.0, 32);
        this.waveGeometry.rotateX(-Math.PI / 2);

        this.initPool();
    }

    initPool() {
        for (let i = 0; i < this.poolSize; i++) {
            const group = new THREE.Group();
            
            // Core
            const coreMat = new THREE.ShaderMaterial({
                vertexShader: coreVertexShader,
                fragmentShader: coreFragmentShader,
                uniforms: { uTime: { value: 0 } },
                transparent: true,
                depthWrite: false, 
                blending: THREE.NormalBlending 
            });
            const coreMesh = new THREE.Mesh(this.coreGeometry, coreMat);
            group.add(coreMesh);
            
            // Sparks
            const sparksMat = new THREE.ShaderMaterial({
                vertexShader: sparksVertexShader,
                fragmentShader: sparksFragmentShader,
                uniforms: { uTime: { value: 0 } },
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending
            });
            const sparksMesh = new THREE.Points(this.sparksGeometry, sparksMat);
            group.add(sparksMesh);
            
            // Shockwave
            const waveMat = new THREE.ShaderMaterial({
                vertexShader: waveVertexShader,
                fragmentShader: waveFragmentShader,
                uniforms: { uTime: { value: 0 } },
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                side: THREE.DoubleSide
            });
            const waveMesh = new THREE.Mesh(this.waveGeometry, waveMat);
            group.add(waveMesh);
            
            // Light - bright flash
            // Reduced radius from 20 to 12
            const light = new THREE.PointLight(0xffaa00, 5, 12);
            group.add(light);
            
            group.visible = false;
            this.scene.add(group);
            
            this.pool.push({
                group,
                coreMesh,
                sparksMesh,
                waveMesh,
                light,
                active: false,
                time: 0,
                duration: 1.0 // Faster duration
            });
        }
    }

    trigger(position, scale = 1.0) {
        const exp = this.pool.find(e => !e.active);
        if (!exp) return;
        
        exp.active = true;
        exp.time = 0;
        
        exp.group.position.copy(position);
        exp.group.visible = true;
        
        // Randomize rotation
        exp.coreMesh.rotation.set(
            Math.random() * Math.PI, 
            Math.random() * Math.PI, 
            Math.random() * Math.PI
        );
        
        // Scale everything
        exp.group.scale.setScalar(scale); 
        
        // Reset uniforms
        exp.coreMesh.material.uniforms.uTime.value = 0;
        exp.sparksMesh.material.uniforms.uTime.value = 0;
        exp.waveMesh.material.uniforms.uTime.value = 0;
        
        // Reset Light
        exp.light.intensity = 8.0; // Brighter
        exp.light.color.setHex(0xffffff); // Start white-ish
    }

    triggerSmall(position) {
        this.trigger(position, 0.6);
    }

    reset() {
        this.pool.forEach(exp => {
            exp.active = false;
            exp.group.visible = false;
        });
    }

    update(dt) {
        for (const exp of this.pool) {
            if (!exp.active) continue;
            
            exp.time += dt;
            
            if (exp.time >= exp.duration) {
                exp.active = false;
                exp.group.visible = false;
            } else {
                const t = exp.time / exp.duration; // 0..1
                
                // Update uniforms
                exp.coreMesh.material.uniforms.uTime.value = t;
                exp.sparksMesh.material.uniforms.uTime.value = t;
                exp.waveMesh.material.uniforms.uTime.value = t;
                
                // Flashy light
                // High intensity start, fast decay
                exp.light.intensity = 8.0 * Math.pow(1.0 - t, 3.0);
                
                if (t < 0.2) exp.light.color.setHex(0xffffff);
                else if (t < 0.5) exp.light.color.setHex(0xffaa00);
                else exp.light.color.setHex(0xff0000);
            }
        }
    }
}
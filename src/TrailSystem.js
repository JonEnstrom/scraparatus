import * as THREE from 'three';

const vertexShader = `
uniform float uTime;
uniform float uLifeTime;
uniform float uScaleStart;
uniform float uScaleEnd;
uniform float uDrag;

attribute vec3 aOffset;
attribute float aBirthTime;
attribute vec3 aColor;
attribute vec3 aVelocity;
attribute float aRotation;
attribute vec2 aRandom; // [flipX/Y, extraScale]

varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;

void main() {
    // UV flipping logic to break repetition
    vUv = uv;
    if (aRandom.x > 0.5) vUv.x = 1.0 - vUv.x;
    if (aRandom.x > 0.75 || (aRandom.x > 0.25 && aRandom.x < 0.5)) vUv.y = 1.0 - vUv.y;

    vColor = aColor;

    float age = uTime - aBirthTime;
    float lifeRatio = age / uLifeTime;

    if (age < 0.0 || lifeRatio > 1.0) {
        gl_Position = vec4(0.0);
        return;
    }

    // Apply extra per-particle scale variance
    float extraScale = 0.8 + aRandom.y * 0.4;
    float currentScale = mix(uScaleStart, uScaleEnd, lifeRatio) * extraScale;
    
    float dragFactor = age;
    if (uDrag > 0.001) {
        dragFactor = (1.0 - exp(-uDrag * age)) / uDrag;
    }
    vec3 pos = aOffset + aVelocity * dragFactor;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);

    float rot = aRotation + age * (0.3 + aRandom.y * 0.5); // Randomized rotation speed
    float c = cos(rot);
    float s = sin(rot);
    
    vec2 rotatedPos = vec2(
        position.x * c - position.y * s,
        position.x * s + position.y * c
    );

    mvPosition.xyz += vec3(rotatedPos, 0.0) * currentScale;

    gl_Position = projectionMatrix * mvPosition;
    
    vAlpha = 1.0 - pow(lifeRatio, 1.5); 
}
`;

const fragmentShader = `
uniform sampler2D uMap;
uniform bool uUseTexture;

varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;

void main() {
    if (uUseTexture) {
        vec4 texColor = texture2D(uMap, vUv);
        // Multiply by color and alpha
        gl_FragColor = vec4(vColor, vAlpha * texColor.a * texColor.r); 
    } else {
        float dist = length(vUv - 0.5);
        if (dist > 0.5) discard;
        float glow = 1.0 - smoothstep(0.1, 0.5, dist);
        gl_FragColor = vec4(vColor, vAlpha * glow);
    }
}
`;

export class TrailSystem {
    constructor(scene, options = {}) {
        this.scene = scene;
        this.particleIndex = 0;
        
        const config = {
            lifeTime: options.lifeTime || 0.8,
            scaleStart: options.scaleStart || 0.25,
            scaleEnd: (options.scaleEnd !== undefined) ? options.scaleEnd : 0.0,
            drag: (options.drag !== undefined) ? options.drag : 3.0,
            maxParticles: options.maxParticles || 30000,
            texture: options.texture || null,
            blending: (options.blending !== undefined) ? options.blending : THREE.AdditiveBlending,
            depthWrite: (options.depthWrite !== undefined) ? options.depthWrite : false,
        };

        const geometry = new THREE.PlaneGeometry(1, 1);
        this.instancedGeometry = new THREE.InstancedBufferGeometry();
        this.instancedGeometry.index = geometry.index;
        this.instancedGeometry.attributes.position = geometry.attributes.position;
        this.instancedGeometry.attributes.uv = geometry.attributes.uv;

        this.maxParticles = config.maxParticles;

        this.offsets = new Float32Array(this.maxParticles * 3);
        this.birthTimes = new Float32Array(this.maxParticles);
        this.colors = new Float32Array(this.maxParticles * 3);
        this.velocities = new Float32Array(this.maxParticles * 3);
        this.rotations = new Float32Array(this.maxParticles);
        this.randoms = new Float32Array(this.maxParticles * 2); // flipX/Y, extraScale

        this.instancedGeometry.setAttribute('aOffset', new THREE.InstancedBufferAttribute(this.offsets, 3).setUsage(THREE.DynamicDrawUsage));
        this.instancedGeometry.setAttribute('aBirthTime', new THREE.InstancedBufferAttribute(this.birthTimes, 1).setUsage(THREE.DynamicDrawUsage));
        this.instancedGeometry.setAttribute('aColor', new THREE.InstancedBufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
        this.instancedGeometry.setAttribute('aVelocity', new THREE.InstancedBufferAttribute(this.velocities, 3).setUsage(THREE.DynamicDrawUsage));
        this.instancedGeometry.setAttribute('aRotation', new THREE.InstancedBufferAttribute(this.rotations, 1).setUsage(THREE.DynamicDrawUsage));
        this.instancedGeometry.setAttribute('aRandom', new THREE.InstancedBufferAttribute(this.randoms, 2).setUsage(THREE.DynamicDrawUsage));

        this.material = new THREE.ShaderMaterial({
            vertexShader,
            fragmentShader,
            uniforms: {
                uTime: { value: 0 },
                uLifeTime: { value: config.lifeTime }, 
                uScaleStart: { value: config.scaleStart },
                uScaleEnd: { value: config.scaleEnd },    
                uDrag: { value: config.drag },
                uMap: { value: config.texture },
                uUseTexture: { value: !!config.texture }
            },
            transparent: true,
            depthWrite: config.depthWrite,
            blending: config.blending
        });

        this.mesh = new THREE.Mesh(this.instancedGeometry, this.material);
        this.mesh.frustumCulled = false;
        this.scene.add(this.mesh);
    }

    emit(position, velocity, color, count = 1) {
        const time = this.material.uniforms.uTime.value;

        for (let i = 0; i < count; i++) {
            const idx = this.particleIndex;

            this.offsets[idx * 3 + 0] = position.x + (Math.random() - 0.5) * 0.1;
            this.offsets[idx * 3 + 1] = position.y + (Math.random() - 0.5) * 0.1;
            this.offsets[idx * 3 + 2] = position.z + (Math.random() - 0.5) * 0.1;

            this.birthTimes[idx] = time;

            this.colors[idx * 3 + 0] = color.r;
            this.colors[idx * 3 + 1] = color.g;
            this.colors[idx * 3 + 2] = color.b;

            this.velocities[idx * 3 + 0] = velocity.x + (Math.random() - 0.5) * 0.5;
            this.velocities[idx * 3 + 1] = velocity.y + (Math.random() - 0.5) * 0.5;
            this.velocities[idx * 3 + 2] = velocity.z + (Math.random() - 0.5) * 0.5;

            this.rotations[idx] = Math.random() * Math.PI * 2;
            this.randoms[idx * 2 + 0] = Math.random();
            this.randoms[idx * 2 + 1] = Math.random();

            this.particleIndex = (this.particleIndex + 1) % this.maxParticles;
        }
        
        this.instancedGeometry.attributes.aOffset.needsUpdate = true;
        this.instancedGeometry.attributes.aBirthTime.needsUpdate = true;
        this.instancedGeometry.attributes.aColor.needsUpdate = true;
        this.instancedGeometry.attributes.aVelocity.needsUpdate = true;
        this.instancedGeometry.attributes.aRotation.needsUpdate = true;
        this.instancedGeometry.attributes.aRandom.needsUpdate = true;
    }

    update(time) {
        if (this.material.uniforms && this.material.uniforms.uTime) {
            this.material.uniforms.uTime.value = time;
        }
    }
}
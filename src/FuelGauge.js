import * as THREE from 'three';

export class FuelGauge {
    constructor(uiScene) {
        this.uiScene = uiScene;
        this.mesh = null;
        this.visible = false;
        
        this.init();
    }

    init() {
        // Vertex Shader: Simple pass-through with UVs
        const vertexShader = `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `;

                    // Fragment Shader: Sci-Fi Energy Liquid
                const fragmentShader = `
                    varying vec2 vUv;
                    uniform float uTime;
                    uniform float uLevel; // 0.0 to 1.0
                    uniform float uLowFuelWarning; // 0.0 or 1.0 (pulsing)
                    uniform float uIsBroken; // 0.0 or 1.0
        
                    float rand(vec2 co){
                        return fract(sin(dot(co.xy ,vec2(12.9898,78.233))) * 43758.5453);
                    }
        
                    float noise(vec2 p) {
                        vec2 ip = floor(p);
                        vec2 u = fract(p);
                        u = u*u*(3.0-2.0*u);
                        float res = mix(
                            mix(rand(ip), rand(ip+vec2(1.0,0.0)), u.x),
                            mix(rand(ip+vec2(0.0,1.0)), rand(ip+vec2(1.0,1.0)), u.x), u.y);
                        return res * res;
                    }
        
                    void main() {
                        vec2 uv = vUv;
                        
                        // --- Broken State: UV Distortion ---
                        if (uIsBroken > 0.5) {
                            // Horizontal tearing (Sync loss)
                            float tear = step(0.9, fract(uv.y * 5.0 + uTime * 20.0));
                            uv.x += (rand(vec2(uv.y * 100.0, uTime * 50.0)) - 0.5) * 0.2 * tear;
                            
                            // Shake
                            uv += (vec2(rand(uv + uTime), rand(uv - uTime)) - 0.5) * 0.05;
                        }

                        // --- Shape Definition ---
                        vec2 center = uv - 0.5;
                        vec2 size = vec2(0.42, 0.47); 
                        float radius = 0.02;
                        
                        vec2 d = abs(center) - size + radius;
                        float sdf = min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - radius;
                        
                        // Main Masks
                        float outerAlpha = 1.0 - smoothstep(0.0, 0.01, sdf);
                        float innerAlpha = 1.0 - smoothstep(0.0, 0.01, sdf + 0.04);
                        float glassAlpha = 1.0 - smoothstep(0.0, 0.01, sdf + 0.01);
        
                        // --- Frame / Border ---
                        vec3 borderColor = vec3(0.3, 0.4, 0.5);
                        
                        // Corner Accents
                        float corners = step(0.35, abs(center.x)) * step(0.43, abs(center.y));
                        borderColor = mix(borderColor, vec3(0.7, 0.8, 1.0), corners);
        
                        // --- Liquid ---
                        float wave = sin(uv.x * 12.0 + uTime * 3.0) * 0.015;
                        wave += cos(uv.x * 7.0 - uTime * 2.0) * 0.01;
                        
                        float liquidMask = step(uv.y, uLevel + wave) * innerAlpha;
                        float surfaceLine = smoothstep(0.015, 0.0, abs(uv.y - (uLevel + wave))) * innerAlpha;
        
                        // --- Colors ---
                        vec3 fullColor = vec3(0.0, 0.9, 1.0);
                        vec3 medColor = vec3(1.0, 0.7, 0.0);
                        vec3 lowColor = vec3(1.0, 0.1, 0.1);
                        
                        vec3 fuelColor = mix(lowColor, medColor, smoothstep(0.1, 0.4, uLevel));
                        fuelColor = mix(fuelColor, fullColor, smoothstep(0.5, 0.9, uLevel));
                        
                        // Pulse on low
                        float pulse = (uLevel < 0.2) ? (0.5 + 0.5 * sin(uTime * 12.0)) : 0.0;
                        fuelColor = mix(fuelColor, vec3(1.0, 0.3, 0.3), pulse * 0.3);
                        borderColor = mix(borderColor, vec3(1.0, 0.2, 0.2), pulse * uLowFuelWarning);
        
                        // Internal Details
                        float bubbles = 0.0;
                        if (liquidMask > 0.5) {
                            vec2 bUv = uv * vec2(8.0, 16.0);
                            bUv.y += uTime * 1.5;
                            bubbles = smoothstep(0.8, 1.0, noise(bUv)) * 0.4;
                        }
        
                        // --- Final Composition ---
                        vec3 color = borderColor * (outerAlpha - glassAlpha); // Outer thin rim
                        color += vec3(0.05, 0.07, 0.1) * (glassAlpha - innerAlpha); // Dark glass frame
                        color += vec3(0.02, 0.03, 0.05) * innerAlpha; // Empty background
                        
                        color += fuelColor * liquidMask; // Liquid base
                        color += fuelColor * 1.5 * surfaceLine; // Bright surface
                        color += vec3(1.0) * bubbles * liquidMask; // Bubbles
                        
                        // Subtle Glow
                        float glow = exp(-5.0 * abs(sdf + 0.05)) * 0.3;
                        color += fuelColor * glow * liquidMask;
        
                        // Vertical Grid Lines
                        float grid = step(0.98, fract(uv.y * 10.0)) * 0.1 * innerAlpha;
                        color += grid * fuelColor;

                        // --- Broken State: Overlays ---
                        if (uIsBroken > 0.5) {
                             // Flicker
                            float flicker = 0.5 + 0.5 * sin(uTime * 50.0) * rand(vec2(uTime, 0.0));
                            color *= flicker;

                             // Horizontal tearing bands (Invert color)
                            float tear = step(0.95, fract(uv.y * 10.0 + uTime * 5.0)); 
                            if (tear > 0.5) {
                                color = 1.0 - color; 
                            }

                            // Heavy Static (Snow)
                            float snow = rand(uv + uTime * 0.1);
                            
                            // Mix static based on signal strength
                            float signalLoss = 0.3 + 0.2 * sin(uTime * 3.0);
                            color = mix(color, vec3(snow), signalLoss);
                            
                            // Vertical hold roll effect
                            float vHold = smoothstep(0.0, 0.1, fract(uv.y + uTime * 0.5));
                            color *= 0.5 + 0.5 * vHold;
                        }
        
                        gl_FragColor = vec4(color, outerAlpha);
                    }
                `;
                this.material = new THREE.ShaderMaterial({
            vertexShader: vertexShader,
            fragmentShader: fragmentShader,
            uniforms: {
                uTime: { value: 0 },
                uLevel: { value: 1.0 },
                uLowFuelWarning: { value: 0.0 },
                uIsBroken: { value: 0.0 }
            },
            transparent: true,
            depthTest: false,
            depthWrite: false
        });

        const geometry = new THREE.PlaneGeometry(1, 1);
        this.mesh = new THREE.Mesh(geometry, this.material);
        this.mesh.visible = false;
        
        // Initial positioning (will be updated on resize)
        this.mesh.renderOrder = 999; // Force on top
        this.uiScene.add(this.mesh);
        
        this.updateLayout();
        window.addEventListener('resize', () => this.updateLayout());
    }

    updateLayout() {
        // Place in bottom right
        // Orthographic camera is usually -width/2 to width/2, top/bottom similarly
        const width = window.innerWidth;
        const height = window.innerHeight;
        
        // Let's assume the Ortho camera in App.js is mapped 1:1 to pixels or normalized
        // I will assume normalized -1 to 1 for Y, and aspect ratio for X in App.js logic 
        // OR standard pixel coordinates.
        // Let's stick to standard pixel coords logic if App.js implements it that way,
        // BUT simpler is to let App.js control the camera frustum size.
        
        // I'll wait to see how I implement the camera in App.js.
        // Assuming App.js sets up a camera matching window pixels:
        // left: -w/2, right: w/2, top: h/2, bottom: -h/2
        
        const w = window.innerWidth;
        const h = window.innerHeight;
        
        // Size of gauge: 100px width, 450px height
        const gW = 120;
        const gH = 450;
        
        this.mesh.scale.set(gW, gH, 1);
        
        // Position: Bottom Right with padding
        const pad = 60;
        this.mesh.position.set(
            (w / 2) - (gW / 2) - pad, 
            -(h / 2) + (gH / 2) + pad, 
            0
        );
    }

    update(dt, currentFuel, maxFuel, isBroken = false) {
        if (!this.visible) {
            this.mesh.visible = false;
            return;
        }
        this.mesh.visible = true;

        const ratio = maxFuel > 0 ? (currentFuel / maxFuel) : 0;
        
        // Smooth transition for level
        const curVal = this.material.uniforms.uLevel.value;
        this.material.uniforms.uLevel.value = THREE.MathUtils.lerp(curVal, ratio, dt * 2.0);
        
        this.material.uniforms.uTime.value += dt;
        this.material.uniforms.uLowFuelWarning.value = ratio < 0.2 ? 1.0 : 0.0;
        this.material.uniforms.uIsBroken.value = isBroken ? 1.0 : 0.0;
    }

    show() {
        this.visible = true;
        if (this.mesh) this.mesh.visible = true;
    }

    hide() {
        this.visible = false;
        if (this.mesh) this.mesh.visible = false;
    }
}

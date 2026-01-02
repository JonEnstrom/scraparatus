import * as THREE from 'three';

export class GForceMeter {
    constructor(uiScene) {
        this.uiScene = uiScene;
        this.mesh = null;
        this.visible = false;
        
        // Logic for high mark
        this.peakG = 0;
        this.displayG = 0;
        this.peakHoldTimer = 0;

        this.init();
    }

    init() {
        const vertexShader = `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `;

        const fragmentShader = `
            varying vec2 vUv;
            uniform float uTime;
            uniform float uCurrentG; // Normalized: 0.75 = Limit
            uniform float uPeakG;    
            uniform float uIsBroken; // 0.0 or 1.0

            #define PI 3.14159265359

            // 2D Rotation
            mat2 rotate2d(float _angle){
                return mat2(cos(_angle),-sin(_angle),
                            sin(_angle),cos(_angle));
            }

            float noise(vec2 p) {
                return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
            }

            void main() {
                vec2 uv = vUv - 0.5;
                float dist = length(uv);
                
                // Shake effect when broken
                if (uIsBroken > 0.5) {
                    // Horizontal tearing (Sync loss)
                    float tear = step(0.9, fract(uv.y * 5.0 + uTime * 20.0));
                    uv.x += (noise(vec2(uv.y * 100.0, uTime * 50.0)) - 0.5) * 0.2 * tear;
                    
                    uv += (vec2(noise(uv + uTime), noise(uv - uTime)) - 0.5) * 0.05;
                    dist = length(uv);
                }

                // Coordinate Mapping: 0 at bottom (-90 deg), going CW
                // Actually let's stick to the previous mapping: Bottom gap.
                // 0.0 -> Start (South West), 1.0 -> End (South East)
                
                float circlePos = (atan(uv.x, uv.y) + PI) / (2.0 * PI); // 0 at bottom, 0.5 at top
                
                // Active range: 0.125 (SW) to 0.875 (SE)
                float startA = 0.125;
                float endA = 0.875;
                float activeRange = endA - startA;
                
                // Scale values so that Limit (1.0 input) is at 75% of the gauge
                // Gauge shows 0.0 to 1.33x Limit
                float limitPosRel = 0.75; 
                float gaugeMax = 1.0 / limitPosRel; // 1.333
                
                // Map inputs to gauge position
                float currentPos = startA + (uCurrentG / gaugeMax) * activeRange;
                float peakPos = startA + (uPeakG / gaugeMax) * activeRange;
                float limitPos = startA + limitPosRel * activeRange;

                // --- Shapes ---
                // Ring
                float ringWidth = 0.08;
                float ringBase = 0.35;
                float ring = 1.0 - smoothstep(0.005, 0.015, abs(dist - ringBase) - ringWidth);
                
                float inActiveZone = step(startA, circlePos) * step(circlePos, endA);
                
                // --- Colors ---
                vec3 colSafe = vec3(0.0, 0.8, 1.0);   // Cyan
                vec3 colYellow = vec3(1.0, 1.0, 0.0); // Yellow
                vec3 colOrange = vec3(1.0, 0.5, 0.0); // Orange
                vec3 colRed = vec3(1.0, 0.0, 0.0);    // Red
                vec3 colFail = colRed;                // Alias for consistency
                vec3 colDestruct = vec3(1.0, 1.0, 1.0); // White hot

                // Background Track
                vec3 trackColor = vec3(0.1, 0.15, 0.2);
                
                // Highlight the Fail Zone background (past limit)
                float isFailZone = step(limitPos, circlePos);
                if (isFailZone > 0.5 && inActiveZone > 0.5) {
                    // Fail zone track: Dark Red
                    trackColor = vec3(0.2, 0.0, 0.0);
                    
                    // Striped fail zone
                    float stripes = step(0.5, fract((circlePos - limitPos) * 30.0));
                    trackColor = mix(trackColor, vec3(0.4, 0.0, 0.0), stripes);
                    
                    // Pulse if near limit
                    if (uCurrentG > 0.6) {
                        trackColor *= 1.0 + 0.5 * sin(uTime * 10.0);
                    }
                }

                // Fill Logic
                // 0.0 -> 0.5  : Cyan (Safe)
                // 0.5 -> 0.75 : Yellow (Caution)
                // 0.75 -> 0.9 : Orange (Danger)
                // 0.9 -> 1.0  : Red (Critical)
                
                float valRel = (circlePos - startA) / activeRange; // 0 to 1 along gauge
                
                vec3 valColor;
                if (valRel < 0.5) {
                    valColor = colSafe;
                } else if (valRel < 0.75) {
                    valColor = mix(colSafe, colYellow, smoothstep(0.5, 0.75, valRel));
                } else if (valRel < 0.9) {
                    valColor = mix(colYellow, colOrange, smoothstep(0.75, 0.9, valRel));
                } else {
                    valColor = mix(colOrange, colRed, smoothstep(0.9, 1.0, valRel));
                }
                
                // Track Color Logic (matching the fill zones for a "painted" dial look)
                vec3 zoneTrackColor = trackColor;
                if (inActiveZone > 0.5) {
                    if (valRel > 0.5 && valRel < 0.75) {
                        zoneTrackColor = mix(trackColor, colYellow * 0.2, smoothstep(0.5, 0.75, valRel));
                    } else if (valRel >= 0.75 && valRel < 0.9) {
                        zoneTrackColor = mix(colYellow * 0.2, colOrange * 0.2, smoothstep(0.75, 0.9, valRel));
                    } else if (valRel >= 0.9) {
                        zoneTrackColor = mix(colOrange * 0.2, colRed * 0.3, smoothstep(0.9, 1.0, valRel));
                    }
                }
                
                // If broken, override colors
                if (uIsBroken > 0.5) {
                    // Scrambled signal look: Random intensity flicker
                    float flicker = 0.5 + 0.5 * sin(uTime * 50.0) * noise(vec2(uTime, 0.0));
                    valColor *= flicker;
                }

                // Fill Mask (Current Value)
                float fillMask = step(circlePos, currentPos) * inActiveZone;
                
                // Peak Fill Mask (Area between current and peak)
                // Only show if peak > current
                float peakFillMask = step(currentPos, circlePos) * step(circlePos, peakPos) * inActiveZone;

                // Needle Effect (Bright leading edge)
                float needleWidth = 0.005;
                float needle = smoothstep(needleWidth + 0.005, needleWidth, abs(circlePos - currentPos)) * inActiveZone;
                
                // Composition
                vec3 color = zoneTrackColor * ring * inActiveZone;
                
                // Apply Main Fill
                color = mix(color, valColor, fillMask * ring * 0.9);
                
                // Apply Peak Fill (Lower Opacity)
                // We use the color at the specific position (valColor) so the gradient is preserved in the ghost trail
                color = mix(color, valColor, peakFillMask * ring * 0.3);

                // Apply Needle
                color += vec3(1.0) * needle * ring;
                
                // Peak Indicator (Ghost Line - keep distinct)
                float peakLineMask = smoothstep(0.005, 0.0, abs(circlePos - peakPos)) * inActiveZone;
                color += valColor * 0.8 * peakLineMask * ring;
                
                // Center Hexagon (HUD Element)
                float hexDist = max(abs(uv.x)*0.866 + abs(uv.y)*0.5, abs(uv.y));
                float hexInner = 1.0 - smoothstep(0.18, 0.19, hexDist);
                float hexBorder = smoothstep(0.18, 0.22, hexDist) - smoothstep(0.22, 0.23, hexDist);
                
                vec3 hexColor = vec3(0.0, 0.0, 0.0);
                if (uIsBroken > 0.5) {
                    hexColor = vec3(0.2, 0.0, 0.0);
                    hexBorder *= step(0.2, fract(uv.y * 20.0 + uTime * 5.0)); // Glitch border
                }
                
                color = mix(color, hexColor, hexInner);
                vec3 borderColor = uIsBroken > 0.5 ? colFail : colSafe;
                color += borderColor * hexBorder;
                
                // --- Final Touches ---
                // Scrambled Signal / Encrypted Look
                if (uIsBroken > 0.5) {
                     // Horizontal tearing bands (Invert color)
                    float tear = step(0.95, fract(uv.y * 10.0 + uTime * 5.0)); 
                    if (tear > 0.5) {
                        color = 1.0 - color; 
                    }

                    // Heavy Static (Snow)
                    float snow = fract(sin(dot(uv + uTime * 0.1, vec2(12.9898, 78.233))) * 43758.5453);
                    
                    // Mix static based on signal strength (oscillating)
                    float signalLoss = 0.3 + 0.2 * sin(uTime * 3.0);
                    color = mix(color, vec3(snow), signalLoss);
                    
                    // Vertical hold roll effect (fading line moving down)
                    float vHold = smoothstep(0.0, 0.1, fract(uv.y + uTime * 0.5));
                    color *= 0.5 + 0.5 * vHold;
                }

                // Alpha
                float alpha = clamp(ring * inActiveZone + hexInner + hexBorder, 0.0, 1.0);
                
                // Scanlines
                float scan = sin(uv.y * 150.0 - uTime * 2.0) * 0.03;
                color += vec3(scan) * alpha;

                gl_FragColor = vec4(color, alpha);
            }
        `;

        this.material = new THREE.ShaderMaterial({
            vertexShader: vertexShader,
            fragmentShader: fragmentShader,
            uniforms: {
                uTime: { value: 0 },
                uCurrentG: { value: 0.0 },
                uPeakG: { value: 0.0 },
                uIsBroken: { value: 0.0 }
            },
            transparent: true,
            depthTest: false,
            depthWrite: false
        });

        const geometry = new THREE.PlaneGeometry(1, 1);
        this.mesh = new THREE.Mesh(geometry, this.material);
        this.mesh.visible = false;
        this.mesh.renderOrder = 999;
        
        this.uiScene.add(this.mesh);
        
        this.updateLayout();
        window.addEventListener('resize', () => this.updateLayout());
    }

    updateLayout() {
        const w = window.innerWidth;
        const h = window.innerHeight;
        
        // Double size
        const size = 400; 
        const pad = 60;
        
        this.mesh.scale.set(size, size, 1);
        this.mesh.position.set(
            (-w / 2) + (size / 2) + pad, 
            -(h / 2) + (size / 2) + pad, 
            0
        );
    }

    update(dt, currentG, limitG, isBroken = false) {
        if (!this.visible) {
            this.mesh.visible = false;
            return;
        }
        this.mesh.visible = true;

        // Normalize so 1.0 = Limit
        let ratio = currentG / limitG;
        
        // Allow ratio to go above 1.0 for the meter, but maybe clamp for peak logic if desired?
        // Actually peak logic should also show the over-limit value.
        // But for visual sanity, maybe clamp at 1.33 (max of gauge).
        const maxGauge = 1.33;
        
        // Smooth display value
        // If broken, maybe jitter the needle
        let targetDisplay = ratio;
        if (isBroken) {
            targetDisplay = ratio + (Math.random() - 0.5) * 0.2;
        }

        this.displayG = THREE.MathUtils.lerp(this.displayG, targetDisplay, dt * 20.0);

        // High mark logic (don't decay if broken)
        if (ratio > this.peakG) {
            this.peakG = ratio;
            this.peakHoldTimer = 1.0; 
        } else {
            if (!isBroken) {
                if (this.peakHoldTimer > 0) {
                    this.peakHoldTimer -= dt;
                } else {
                    this.peakG = THREE.MathUtils.lerp(this.peakG, ratio, dt * 0.5); 
                }
            }
        }

        this.material.uniforms.uTime.value += dt;
        this.material.uniforms.uCurrentG.value = this.displayG;
        this.material.uniforms.uPeakG.value = this.peakG;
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

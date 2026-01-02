import * as THREE from 'three';

export class GoalZoneMaterial extends THREE.ShaderMaterial {
    constructor(parameters = {}) {
        const uniforms = {
            uTime: { value: 0 },
            uAnimatedTime: { value: 0 },
            uColor: { value: new THREE.Color(parameters.color || 0x00ff00) },
            uActiveColor: { value: new THREE.Color(0x00ffff) }, // Cyan when active
            uIsActive: { value: 0.0 }, // 0.0 = inactive, 1.0 = active
            uOpacity: { value: 0.6 },
            // Depth soft-intersection uniforms
            tDepth: { value: null },
            cameraNear: { value: 0.1 },
            cameraFar: { value: 1000.0 },
            resolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) }
        };

        const vertexShader = `
            uniform float uTime;
            uniform float uAnimatedTime;
            uniform float uIsActive;
            
            varying vec2 vUv;
            varying vec3 vNormal;
            varying vec3 vViewPosition;
            varying vec3 vWorldPosition;
            varying float vNoise;

            // Simplex 3D Noise 
            // by Ian McEwan, Ashima Arts
            vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x, 289.0);}
            vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314 * r;}

            float snoise(vec3 v){ 
                const vec2  C = vec2(1.0/6.0, 1.0/3.0) ;
                const vec4  D = vec4(0.0, 0.5, 1.0, 2.0);

                // First corner
                vec3 i  = floor(v + dot(v, C.yyy) );
                vec3 x0 = v - i + dot(i, C.xxx) ;

                // Other corners
                vec3 g = step(x0.yzx, x0.xyz);
                vec3 l = 1.0 - g;
                vec3 i1 = min( g.xyz, l.zxy );
                vec3 i2 = max( g.xyz, l.zxy );

                //  x0 = x0 - 0.0 + 0.0 * C 
                vec3 x1 = x0 - i1 + 1.0 * C.xxx;
                vec3 x2 = x0 - i2 + 2.0 * C.xxx;
                vec3 x3 = x0 - 1.0 + 3.0 * C.xxx;

                // Permutations
                i = mod(i, 289.0 ); 
                vec4 p = permute( permute( permute( 
                            i.z + vec4(0.0, i1.z, i2.z, 1.0 ))
                        + i.y + vec4(0.0, i1.y, i2.y, 1.0 )) 
                        + i.x + vec4(0.0, i1.x, i2.x, 1.0 ));

                // Gradients
                // ( N=0.125*1/sqrt(1.0) )
                float n_ = 1.0/7.0; 
                vec3  ns = n_ * D.wyz - D.xzx;

                vec4 j = p - 49.0 * floor(p * (1.0 / 49.0));  //  mod(p,N*N)

                vec4 x_ = floor(j * ns.z);
                vec4 y_ = floor(j - 7.0 * x_ );    // mod(j,N)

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

                //Normalise gradients
                vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2, p2), dot(p3,p3)));
                p0 *= norm.x;
                p1 *= norm.y;
                p2 *= norm.z;
                p3 *= norm.w;

                // Mix
                vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
                m = m * m;
                return 42.0 * dot( m*m, vec4( dot(p0,x0), dot(p1,x1), 
                                            dot(p2,x2), dot(p3,x3) ) );
            }

            void main() {
                vUv = uv;
                vNormal = normalize(normalMatrix * normal);
                
                // Lower frequency (0.8) for larger, softer shapes
                // Increased to 1.5 for finer detail per user request
                float noiseVal = snoise(position * 1.5 + vec3(uAnimatedTime));
                vNoise = noiseVal;
                
                // Displace along normal
                // Reduced displacement for subtler breathing
                float displacement = noiseVal * 0.1; 
                
                vec3 newPosition = position + normal * displacement;
                
                vec4 worldPosition = modelMatrix * vec4(newPosition, 1.0);
                vWorldPosition = worldPosition.xyz;
                
                vec4 mvPosition = viewMatrix * worldPosition;
                vViewPosition = -mvPosition.xyz;
                
                gl_Position = projectionMatrix * mvPosition;
            }
        `;

        const fragmentShader = `
            uniform float uTime;
            uniform float uAnimatedTime;
            uniform vec3 uColor;
            uniform vec3 uActiveColor;
            uniform float uIsActive;
            uniform float uOpacity;

            // Soft Particle Uniforms
            uniform sampler2D tDepth;
            uniform float cameraNear;
            uniform float cameraFar;
            uniform vec2 resolution;

            varying vec2 vUv;
            varying vec3 vNormal;
            varying vec3 vViewPosition;
            varying float vNoise;
            varying vec3 vWorldPosition;

            #include <packing>

            // Reconstruct ViewZ from depth buffer (standard Three.js utility)
            float getViewZ( const in float depth ) {
                return perspectiveDepthToViewZ( depth, cameraNear, cameraFar );
            }
            
             // Simplex 3D Noise 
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
                vec4 j = p - 49.0 * floor(p * (1.0 / 49.0)); 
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

            // Fractal Browninan Motion
            float fbm(vec3 p) {
                float value = 0.0;
                float amplitude = 0.5;
                float frequency = 1.0;
                for (int i = 0; i < 4; i++) {
                    value += amplitude * snoise(p * frequency);
                    p += vec3(100.0); // Shift to sample different part of noise space
                    frequency *= 2.0;
                    amplitude *= 0.5;
                }
                return value;
            }

            void main() {
                vec3 viewDir = normalize(vViewPosition);
                vec3 normal = normalize(vNormal);

                // --- Cloud Density ---
                // Animate texture coordinates - VERY SLOW drift
                // Using uAnimatedTime for smooth speed transitions
                float time = uAnimatedTime * 0.333; // Equivalent to uTime * 0.05 at base speed
                
                // Lower frequency noise coords for softer cloud chunks
                vec3 noiseCoord = vNormal * 1.0 + vec3(time * 0.1, -time * 0.15, time * 0.05);
                
                // Add detail from local position in noise
                // Increased freq from 0.05 to 0.2 for finer noise
                float density = fbm(noiseCoord + vWorldPosition * 0.2);
                
                // Map noise to 0-1 range roughly
                density = density * 0.5 + 0.5; 
                
                // Make it "wispy" rather than "patchy"
                float cloudAlpha = smoothstep(0.2, 0.8, density);
                
                // --- Fresnel ---
                // Softer fresnel
                float fresnel = pow(1.0 - abs(dot(normal, viewDir)), 1.5);
                
                // Combine
                vec3 baseColor = mix(uColor, uActiveColor, uIsActive);
                
                // Make the core color softer, less "dense"
                vec3 coreColor = baseColor * (cloudAlpha * 0.6 + 0.1);
                
                // Edge glow (fresnel based)
                float edgeIntensity = mix(0.4, 0.8, uIsActive);
                // Mix with white for a "magical" rim
                vec3 edgeColor = mix(baseColor, vec3(1.0), 0.3) * fresnel * edgeIntensity;

                // --- Depth Soft Intersection ---
                vec2 screenUV = gl_FragCoord.xy / resolution;
                float depthSample = texture2D( tDepth, screenUV ).x;
                float sceneDepth = getViewZ( depthSample ); // Returns negative Z (e.g. -100)
                float currentDepth = getViewZ( gl_FragCoord.z ); // Returns negative Z (e.g. -50)
                
                // Distance between geometry and scene behind it
                // diff = currentDepth - sceneDepth 
                // Ex: -90 - (-100) = 10 (Object is 10 units in front of wall)
                // Ex: -99 - (-100) = 1 (Object is 1 unit in front of wall)
                float depthDiff = currentDepth - sceneDepth;
                
                // Intersection Glow
                // If diff is small (< 1.0?), we are close to background.
                // Use a sharper falloff for a "line" effect
                float intersectStrength = 1.0 - smoothstep(0.0, 1.5, depthDiff);
                
                // Add "digital" interference pattern to the intersection line
                float intersectPattern = snoise(vWorldPosition * 2.0 + vec3(uAnimatedTime * 13.33));
                intersectStrength *= (0.5 + 0.5 * intersectPattern);
                
                // Boost color at intersection
                vec3 intersectColor = vec3(1.0, 1.0, 1.0) * intersectStrength * 1.5;

                // Final Color
                vec3 finalRGB = coreColor + edgeColor + intersectColor;
                
                // Opacity Logic
                // Make it very transparent to look like a hologram/zone
                float finalAlpha = fresnel * 0.4 + cloudAlpha * 0.2;
                
                // Also increase opacity at intersection
                finalAlpha += intersectStrength * 0.8;
                
                // Pulse effect - Slow, inviting breath
                float pulse = 0.5 + 0.5 * sin(uAnimatedTime * 6.66);
                
                // Boost visibility when active
                if (uIsActive > 0.5) {
                    finalRGB += baseColor * pulse * 0.2;
                    finalAlpha = clamp(finalAlpha + 0.1 + pulse * 0.05, 0.0, 0.8);
                } else {
                    // Slight pulse even when inactive to show it's "alive"
                    finalAlpha += pulse * 0.05; 
                }

                gl_FragColor = vec4(finalRGB, clamp(finalAlpha * uOpacity, 0.0, 1.0));
            }
        `;

        super({
            uniforms: uniforms,
            vertexShader: vertexShader,
            fragmentShader: fragmentShader,
            transparent: true,
            depthWrite: false, // Important for "inside" visibility and layering
            side: THREE.FrontSide, // Render outside of sphere
            blending: THREE.AdditiveBlending
        });

        this.uAnimatedTime = 0;
        this.targetIsActive = 0;
    }

    update(dt) {
        this.uniforms.uTime.value += dt;

        // Smoothly transition uIsActive
        const lerpSpeed = 5.0; // Adjust for faster/slower transition
        this.uniforms.uIsActive.value += (this.targetIsActive - this.uniforms.uIsActive.value) * Math.min(dt * lerpSpeed, 1.0);
        
        // Base speed 0.15, active speed 0.15 * 1.5 = 0.225
        const speedScale = 0.15 * (1.0 + this.uniforms.uIsActive.value * 0.5);
        this.uAnimatedTime += dt * speedScale;
        this.uniforms.uAnimatedTime.value = this.uAnimatedTime;
    }

    setActive(isActive) {
        this.targetIsActive = isActive ? 1.0 : 0.0;
    }
}

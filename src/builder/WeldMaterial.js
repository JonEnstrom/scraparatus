import * as THREE from 'three';

export function setupWeldMaterial(material) {
    material.userData.weldPositions = []; 

    material.onBeforeCompile = function(shader) {
        shader.uniforms.weldLocs = { value: new Float32Array(80) }; // 20 * vec4 (pos.xyz, radius.w)
        shader.uniforms.weldNormals = { value: new Float32Array(60) }; // 20 * vec3 (normal.xyz)
        shader.uniforms.weldCount = { value: 0 };
        shader.uniforms.noiseScale = { value: 100.0 };  
        
        // Materialize Uniforms
        shader.uniforms.uTime = { value: 10.0 }; // Default to finished
        shader.uniforms.uOrigin = { value: new THREE.Vector3() };
        shader.uniforms.uMaxDistance = { value: 1.0 };
        shader.uniforms.uBorderWidth = { value: 0.05 };
        shader.uniforms.uBorderColor = { value: new THREE.Color(0x00ffff) };

        this.userData.shader = shader;

        // --- Vertex Shader ---
        shader.vertexShader = `
            varying vec3 vLocalPosition;
            varying vec3 vWorldPosition;
            ${shader.vertexShader}
        `.replace(
            '#include <worldpos_vertex>',
            `
            #include <worldpos_vertex>
            vLocalPosition = position;
            vWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
            `
        );

        // --- Fragment Shader ---
        shader.fragmentShader = `
            varying vec3 vLocalPosition;
            varying vec3 vWorldPosition;
            uniform vec4 weldLocs[20];
            uniform vec3 weldNormals[20];
            uniform int weldCount;
            uniform float noiseScale;
            
            uniform float uTime;
            uniform vec3 uOrigin;
            uniform float uMaxDistance;
            uniform float uBorderWidth;
            uniform vec3 uBorderColor;

            float hash(vec3 p) {
                p  = fract( p*0.3183099+.1 );
                p *= 17.0;
                return fract( p.x*p.y*p.z*(p.x+p.y+p.z) );
            }

            float noise( in vec3 x ) {
                vec3 i = floor(x);
                vec3 f = fract(x);
                f = f*f*(3.0-2.0*f);
                return mix(mix(mix( hash(i+vec3(0,0,0)), 
                                    hash(i+vec3(1,0,0)),f.x),
                               mix( hash(i+vec3(0,1,0)), 
                                    hash(i+vec3(1,1,0)),f.x),f.y),
                           mix(mix( hash(i+vec3(0,0,1)), 
                                    hash(i+vec3(1,0,1)),f.x),
                               mix( hash(i+vec3(0,1,1)), 
                                    hash(i+vec3(1,1,1)),f.x),f.y),f.z);
            }
            
            float fbm(vec3 x) {
                float v = 0.0;
                float a = 0.5;
                vec3 shift = vec3(100);
                for (int i = 0; i < 3; ++i) {
                    v += a * noise(x);
                    x = x * 2.0 + shift;
                    a *= 0.5;
                }
                return v;
            }

            ${shader.fragmentShader}
        `.replace(
            'void main() {',
            `
            void main() {
                // --- Materialize Effect ---
                float buildDist = distance(vWorldPosition, uOrigin);
                float progress = uTime * uMaxDistance;
                
                // Discard pixels not yet "built"
                if (uTime < 2.0 && buildDist > progress) {
                    discard;
                }

                // --- Weld Logic ---
                float weldFactor = 0.0;
                vec3 anchorPos = vec3(0.0); 

                if (weldCount > 0) {
                    float maxW = 0.0;
                    for(int i = 0; i < 20; i++) {
                        if (i >= weldCount) break;
                        vec4 weldData = weldLocs[i];
                        vec3 weldPos = weldData.xyz;
                        float weldRadius = weldData.w;
                        vec3 weldNormal = weldNormals[i];

                        vec3 relativePos = vLocalPosition - weldPos;

                        // Use cylindrical distance from weld axis for better face coverage
                        float alongNormal = dot(relativePos, weldNormal);
                        vec3 perpendicular = relativePos - alongNormal * weldNormal;
                        float cylindricalDist = length(perpendicular);

                        // Depth along normal fades quicker (less effect going into the part)
                        float depthDist = abs(alongNormal);

                        // Combine: full coverage on face, quick fade into depth
                        float effectiveDist = max(cylindricalDist * 0.8, depthDist * 2.0);

                        float noiseVal = fbm(relativePos * noiseScale);
                        float distortedDist = effectiveDist - (noiseVal * (weldRadius * 0.4));

                        float w = 1.0 - smoothstep(weldRadius * 0.3, weldRadius, distortedDist);
                        if (w > maxW) {
                            maxW = w;
                            anchorPos = weldPos;
                        }
                    }
                    weldFactor = maxW;
                }
            `
        ).replace(
            '#include <map_fragment>',
            `
            #include <map_fragment>
            
            /* // Disabled rusty weld effect
            if (weldFactor > 0.01) {
                vec3 noiseCoords = (vLocalPosition - anchorPos) * noiseScale;
                vec3 rustColor = vec3(0.22, 0.09, 0.03); 
                vec3 scorchColor = vec3(0.04, 0.04, 0.04); 
                float detailNoise = fbm(noiseCoords * 2.5);
                float scorchMix = smoothstep(0.4, 0.9, weldFactor * (0.7 + 0.3 * detailNoise));
                vec3 weldColor = mix(rustColor, scorchColor, scorchMix);
                float blendStrength = pow(weldFactor, 0.6); 
                diffuseColor.rgb = mix(diffuseColor.rgb, weldColor, blendStrength);
            }
            */

            // Materialize Border Glow
            if (uTime < 2.0) {
                float edge = smoothstep(progress - uBorderWidth, progress, buildDist);
                if (buildDist > progress - uBorderWidth) {
                    diffuseColor.rgb += uBorderColor * edge * 2.0;
                }
            }
            `
        ).replace(
            '#include <roughnessmap_fragment>',
            `
            #include <roughnessmap_fragment>
            /*
            if (weldFactor > 0.01) {
                roughnessFactor = mix(roughnessFactor, 0.4, weldFactor);
            }
            */
            `
        ).replace(
            '#include <metalnessmap_fragment>',
            `
            #include <metalnessmap_fragment>
            /*
            if (weldFactor > 0.01) {
                metalnessFactor = mix(metalnessFactor, 0.8, weldFactor);
            }
            */
            `
        ).replace(
            '#include <normal_fragment_maps>',
            `
            #include <normal_fragment_maps>
            /*
            if (weldFactor > 0.01) {
                vec3 noiseCoords = (vLocalPosition - anchorPos) * noiseScale;
                float nBump = fbm(noiseCoords * 3.5);
                vec3 bumpVec = normalize(vec3(nBump - 0.5, nBump - 0.5, 0.5)); 
                normal = normalize(mix(normal, bumpVec, weldFactor * 0.9));
            }
            */
            `
        );

        if (this.userData.weldPositions && this.userData.weldPositions.length > 0) {
            this.updateWelds(this.userData.weldPositions);
        }
    };

    material.updateWelds = function(sockets) {
        this.userData.weldPositions = sockets;

        if (!this.userData.shader) return;

        const uniforms = this.userData.shader.uniforms;
        const locData = uniforms.weldLocs.value;
        const normalData = uniforms.weldNormals.value;
        let count = 0;

        sockets.forEach((sock, i) => {
            if (i >= 20) return;
            locData[i * 4] = sock.pos.x;
            locData[i * 4 + 1] = sock.pos.y;
            locData[i * 4 + 2] = sock.pos.z;
            locData[i * 4 + 3] = sock.radius || 0.2;

            // Store normal direction (default to Z if not provided)
            const normal = sock.normal || { x: 0, y: 0, z: 1 };
            normalData[i * 3] = normal.x;
            normalData[i * 3 + 1] = normal.y;
            normalData[i * 3 + 2] = normal.z;

            count++;
        });

        uniforms.weldCount.value = count;
    };
    
    return material;
}

export function createWeldMaterial(parameters) {
    const material = new THREE.MeshStandardMaterial(parameters);
    return setupWeldMaterial(material);
}
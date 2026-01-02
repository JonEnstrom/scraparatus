import * as THREE from 'three';

export class WeldMeshManager {
    constructor(scene) {
        this.scene = scene;

        this.debug = false;
        this.debugGroup = new THREE.Group();
        this.scene.add(this.debugGroup);
    }

    // Creates a new material instance for each weld (for independent materialization)
    createWeldMaterialInstance() {
        return this.createRealisticWeldMaterial();
    }

    createRealisticWeldMaterial() {
        const material = new THREE.MeshStandardMaterial({
            color: 0x888888,
            metalness: 0.9,
            roughness: 0.4,
            side: THREE.DoubleSide,
            emissive: 0x000000
        });

        // Force UVs to be available in the shader
        material.defines = { 'USE_UV': '' };

        material.onBeforeCompile = function(shader) {
            // Materialize Uniforms
            shader.uniforms.uTime = { value: 100.0 }; // Default to finished (high value)
            shader.uniforms.uOrigin = { value: new THREE.Vector3() };
            shader.uniforms.uMaxDistance = { value: 1.0 };
            shader.uniforms.uBorderWidth = { value: 0.15 };
            shader.uniforms.uBorderColor = { value: new THREE.Color(0x00ffff) };

            // Store shader reference for MaterializeEffect (use 'this' so clones work)
            this.userData.shader = shader;

            // Vertex shader - add world position varying
            shader.vertexShader = shader.vertexShader.replace(
                '#include <common>',
                `
                #include <common>
                varying vec3 vWorldPosition;
                varying vec3 vViewPositionCustom;
                `
            );
            shader.vertexShader = shader.vertexShader.replace(
                '#include <worldpos_vertex>',
                `
                #include <worldpos_vertex>
                vWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
                vViewPositionCustom = mvPosition.xyz;
                `
            );

            shader.fragmentShader = `
                varying vec3 vWorldPosition;
                varying vec3 vViewPositionCustom;
                uniform float uTime;
                uniform vec3 uOrigin;
                uniform float uMaxDistance;
                uniform float uBorderWidth;
                uniform vec3 uBorderColor;

                // Improved Noise function
                float hash(vec2 p) {
                    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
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
                    for (int i = 0; i < 3; i++) {
                        v += a * noise(p);
                        p *= 2.0;
                        a *= 0.5;
                    }
                    return v;
                }

                ${shader.fragmentShader}
            `;

            // Inject shared calculations at the start of main
            shader.fragmentShader = shader.fragmentShader.replace(
                'void main() {',
                `
                void main() {
                    // --- Fuse-Burning Materialize Effect ---
                    float weldPos = vUv.x;
                    float progress = uTime * uMaxDistance;

                    /* 
                    if (uTime < 2.0 && weldPos > progress) {
                        discard;
                    }
                    */

                    // --- Procedural Weld Logic ---
                    float weldFreq = 30.0; // Tighter ripples
                    
                    // We assume vUv.y=0.5 is the center/top of the weld thanks to aligned geometry
                    // Map 0..1 to -1..1
                    float v = (vUv.y - 0.5) * 2.0; 
                    
                    // Coordinate for ripple pattern
                    // Skew X by V to create crescent shapes
                    float u = vUv.x * weldFreq - (v*v * 1.5);
                    
                    float id = floor(u);
                    float localU = fract(u);
                    
                    // Irregularity per ripple
                    float cellNoise = hash(vec2(id, 0.0));

                    // Add micro-detail (metal grain/roughness) - Shared
                    float grain = fbm(vUv * vec2(200.0, 50.0));
                `
            );

            shader.fragmentShader = shader.fragmentShader.replace(
                '#include <normal_fragment_maps>',
                `
                #include <normal_fragment_maps>

                // --- High Quality Normal Map ---
                
                // Shape: "Stacked Coins" / Ripples
                float rippleShape = smoothstep(0.0, 0.2, localU) * (1.0 - smoothstep(0.8, 1.0, localU));
                // Add a peak near the end (the overlap)
                rippleShape += smoothstep(0.7, 1.0, localU) * 0.6;
                
                // Radial falloff (tube profile)
                // Use parabola to avoid infinite derivative at edges
                float tubeProfile = 1.0 - v*v;
                
                // Combine (reduce base profile intensity to avoid double-curvature artifacts)
                float h = tubeProfile * 0.2 + rippleShape * 0.12;
                
                // Add micro-detail (metal grain/roughness)
                h += grain * 0.005;
                
                // Add some larger lumps
                float lumps = noise(vUv * vec2(20.0, 5.0));
                h += lumps * 0.03;

                // Compute Normal from Height Map using derivatives
                float dHdx = dFdx(h);
                float dHdy = dFdy(h);
                
                // Perturb normal view-space aware
                vec3 vSigmaX = dFdx( vViewPositionCustom );
                vec3 vSigmaY = dFdy( vViewPositionCustom );
                vec3 vN = normal; // View space normal
                
                vec3 R1 = cross( vSigmaY, vN );
                vec3 R2 = cross( vN, vSigmaX );
                
                float fDet = dot( vSigmaX, R1 );
                
                // Scale the bump effect
                float bumpScale = 0.5;
                vec3 vGrad = sign( fDet ) * ( dHdx * R1 + dHdy * R2 );
                
                normal = normalize( abs( fDet ) * normal - vGrad * bumpScale );
                `
            );

            shader.fragmentShader = shader.fragmentShader.replace(
                '#include <color_fragment>',
                `
                #include <color_fragment>

                // --- Realistic Heat Tinting (Oxidation) ---
                // Sequence: Silver -> Straw -> Purple -> Blue -> Blue-Grey
                
                // Distance from center of weld + some noise
                float heatDist = abs(v) + noise(vUv * 20.0) * 0.1;
                heatDist = clamp(heatDist, 0.0, 1.0);

                vec3 cSilver = vec3(0.98, 0.98, 0.99); // Bright Steel
                vec3 cStraw = vec3(1.00, 0.85, 0.50);  // Gold/Straw
                vec3 cPurple = vec3(0.70, 0.20, 0.80); // Purple/Violet
                vec3 cBlue = vec3(0.10, 0.35, 0.90);   // Electric Blue
                vec3 cGrey = vec3(0.15, 0.18, 0.20);   // Dark Oxide edge

                vec3 finalColor = vec3(0.0);
                
                // Gradient mapping
                if (heatDist < 0.25) {
                    finalColor = mix(cSilver, cBlue, heatDist * 2.0); 
                } else if (heatDist < 0.45) {
                    finalColor = mix(cBlue, cPurple, (heatDist - 0.25) * 5.0);
                } else if (heatDist < 0.65) {
                    finalColor = mix(cPurple, cStraw, (heatDist - 0.45) * 5.0);
                } else {
                    finalColor = mix(cStraw, cGrey, (heatDist - 0.65) * 2.5);
                }
                
                // Darken the crevices between ripples
                float crevice = smoothstep(0.0, 0.15, localU) * smoothstep(1.0, 0.85, localU);
                finalColor *= (0.6 + 0.4 * crevice);

                diffuseColor.rgb = finalColor;

                // --- Fuse-Burning Sparks ---
                if (uTime < 2.0) {
                    float sparkZone = uBorderWidth * uMaxDistance * 0.5;
                    float glowZone = uBorderWidth * uMaxDistance;
                    float distFromEdge = progress - weldPos;

                    // Base glow
                    float edge = smoothstep(glowZone, 0.0, distFromEdge);
                    if (distFromEdge < glowZone && distFromEdge > 0.0) {
                        diffuseColor.rgb += uBorderColor * edge * 2.0;
                    }

                    // Sparks
                    if (distFromEdge < sparkZone && distFromEdge > -0.01) {
                        float sparkTime = uTime * 60.0;
                        float n1 = hash(vec2(floor(weldPos * 60.0), floor(sparkTime)));
                        float n2 = hash(vec2(floor(v * 15.0), floor(sparkTime * 1.2)));
                        
                        float sparkInt = n1 * n2;
                        sparkInt = pow(sparkInt, 3.0) * 5.0; 
                        
                        float edgeFactor = 1.0 - smoothstep(0.0, sparkZone, distFromEdge);
                        
                        vec3 sparkCol = vec3(1.0, 0.95, 0.8); // Hot white
                        diffuseColor.rgb += sparkCol * sparkInt * edgeFactor;
                    }
                }
                `
            );

            shader.fragmentShader = shader.fragmentShader.replace(
                '#include <emissivemap_fragment>',
                `
                #include <emissivemap_fragment>
                
                // Add heat glow for fresh welds
                // uTime starts at 0 when placed
                float heatFade = smoothstep(2.0, 0.0, uTime); // 2 seconds fade
                if (heatFade > 0.0) {
                    // Glow in the center (hottest)
                    float coreHeat = 1.0 - smoothstep(0.0, 0.5, heatDist);
                    // Pulsate slightly
                    float pulse = 0.8 + 0.2 * sin(uTime * 10.0);
                    
                    vec3 heatColor = vec3(1.0, 0.5, 0.1); // Orange glow
                    totalEmissiveRadiance += heatColor * coreHeat * heatFade * pulse * 2.0;
                }
                `
            );
            
            shader.fragmentShader = shader.fragmentShader.replace(
                '#include <roughnessmap_fragment>',
                `
                #include <roughnessmap_fragment>
                // Center is shiny, edges are rougher
                float rDist = abs(v);
                roughnessFactor = 0.3 + 0.5 * smoothstep(0.2, 0.8, rDist);
                
                // Add grain to roughness
                roughnessFactor += grain * 0.2;
                `
            );
            
             shader.fragmentShader = shader.fragmentShader.replace(
                '#include <metalnessmap_fragment>',
                `
                #include <metalnessmap_fragment>
                // Center is metallic, edges (oxide) less so
                float mDist = abs(v);
                metalnessFactor = 0.9 - 0.5 * smoothstep(0.4, 0.9, mDist);
                `
            );
        };
        
        return material;
    }

    clearDebug() {
        this.debugGroup.clear();
    }

    addDebugLine(start, end, color) {
        if (!this.debug) return;
        const geometry = new THREE.BufferGeometry().setFromPoints([start, end]);
        const material = new THREE.LineBasicMaterial({ color: color, depthTest: false, depthWrite: false });
        const line = new THREE.Line(geometry, material);
        this.debugGroup.add(line);
    }

    updatePartWelds(part) {
        const createdMeshes = [];

        // Remove old welds
        let weldGroup = part.mesh.getObjectByName('WeldGroup');
        if (weldGroup) {
            part.mesh.remove(weldGroup);
            // Dispose geometries to prevent leaks
            weldGroup.traverse(c => {
                if (c.geometry) c.geometry.dispose();
                if (c.material) c.material.dispose();
            });
        }

        weldGroup = new THREE.Group();
        weldGroup.name = 'WeldGroup';
        part.mesh.add(weldGroup);

        if (!part.connections) return createdMeshes;

        // Process connections
        part.connections.forEach(conn => {
            if (!conn.socket || !conn.toPart) return;

            // Only generate weld on one side of the connection to avoid duplicates
            // Use ID comparison for stability
            if (part.mesh.uuid > conn.toPart.mesh.uuid) return;

            const weldMesh = this.createWeld(part, conn.toPart, conn.socket);
            if (weldMesh) {
                // The geometry is already in Part Local Space, so we just add it.
                weldGroup.add(weldMesh);
                createdMeshes.push(weldMesh);
            }
        });
        
        return createdMeshes;
    }

    createWeld(partA, partB, socketA) {
        // 1. Setup the Connection Plane Frame
        partA.mesh.updateMatrixWorld(true);
        partB.mesh.updateMatrixWorld(true);

        // Find socket on partB that connects to partA to respect meshName filters
        const socketB = partB.connections?.find(c => c.toPart === partA)?.socket;

        const getTargetMesh = (root, name) => {
            if (!name) return root;
            const searchName = name.toLowerCase();
            // First check direct children (which is how PartManager names Body/Ball groups)
            for (const child of root.children) {
                if (child.name.toLowerCase() === searchName) return child;
            }
            // Fallback to deeper search if not found directly
            let found = null;
            root.traverse(node => {
                if (found) return;
                if (node.name.toLowerCase() === searchName) found = node;
            });
            return found || root;
        };

        // Get local socket transform
        const socketPosLocal = new THREE.Vector3(socketA.position.x, socketA.position.y, socketA.position.z);
        const socketRotLocal = new THREE.Quaternion(socketA.quaternion.x, socketA.quaternion.y, socketA.quaternion.z, socketA.quaternion.w);

        // Transform to World
        const socketPosWorld = socketPosLocal.clone().applyMatrix4(partA.mesh.matrixWorld);
        // Use getWorldQuaternion for proper world rotation (accounts for parent transforms)
        const partWorldQuat = new THREE.Quaternion();
        partA.mesh.getWorldQuaternion(partWorldQuat);
        const socketRotWorld = socketRotLocal.clone().premultiply(partWorldQuat).normalize();

        // Plane Basis: Normal is Z+ of socket
        const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(socketRotWorld).normalize();
        const tangent = new THREE.Vector3(1, 0, 0).applyQuaternion(socketRotWorld).normalize();
        const bitangent = new THREE.Vector3(0, 1, 0).applyQuaternion(socketRotWorld).normalize();

        // 2. Determine Scan Radius dynamically
        // IMPORTANT: Exclude WeldGroup from bounding box calculation to prevent
        // existing welds from affecting the scanRadius of new welds
        const getMaxDimension = (mesh) => {
            if (!mesh.geometry || !mesh.geometry.boundingBox) {
                // Compute bounding box manually, excluding WeldGroup and collision meshes
                const box = new THREE.Box3();
                mesh.traverse((node) => {
                    // Skip WeldGroup, SocketIndicator, and collision meshes
                    if (node.name === 'WeldGroup' || node.name === 'SocketIndicator') return;
                    if (node.name && node.name.toLowerCase().includes('collision')) return;
                    let parent = node.parent;
                    while (parent) {
                        if (parent.name === 'WeldGroup' || parent.name === 'SocketIndicator') return;
                        if (parent.name && parent.name.toLowerCase().includes('collision')) return;
                        parent = parent.parent;
                    }
                    if (node.isMesh && node.geometry) {
                        node.geometry.computeBoundingBox();
                        const nodeBox = node.geometry.boundingBox.clone();
                        nodeBox.applyMatrix4(node.matrixWorld);
                        box.union(nodeBox);
                    }
                });
                if (box.isEmpty()) return 1.0;
                const sz = new THREE.Vector3();
                box.getSize(sz);
                return Math.max(sz.x, sz.y, sz.z) / 2;
            }
            return mesh.geometry.boundingSphere ? mesh.geometry.boundingSphere.radius : 1.0;
        };

        const targetMeshA = getTargetMesh(partA.mesh, socketA.meshName);
        const targetMeshB = getTargetMesh(partB.mesh, socketB?.meshName);

        const radA = getMaxDimension(targetMeshA);
        const radB = getMaxDimension(targetMeshB);
        const scanRadius = Math.max(radA, radB, 1.0) * 1.2; // Add 20% margin

        // 3. Slice both parts
        // Offset slices slightly INTO the parts to catch the profile
        // Part A is "behind" the socket (Normal points away), so we slice at z = -0.01
        // Part B is "in front" of the socket, so we slice at z = +0.01
        // NOTE: This assumes Socket Normal points OUT of Part A and INTO Part B.

        const offsetA = -0.05;
        const offsetB = 0.05;

        const segmentsA = this.getMeshSlice(targetMeshA, socketPosWorld, normal, tangent, bitangent, scanRadius, offsetA);
        const segmentsB = this.getMeshSlice(targetMeshB, socketPosWorld, normal, tangent, bitangent, scanRadius, offsetB);

        if (segmentsA.length === 0 || segmentsB.length === 0) return null;

        // 4. Compute Intersection (Marching Squares)
        const resolution = 90; // Higher res for smoother contours
        const cellSize = (scanRadius * 2) / resolution;
        const gridOrigin = new THREE.Vector2(-scanRadius, -scanRadius); // Local (u,v) relative to socket

        const grid = new Float32Array((resolution + 1) * (resolution + 1));

        // Fill grid
        for (let y = 0; y <= resolution; y++) {
            for (let x = 0; x <= resolution; x++) {
                const u = gridOrigin.x + x * cellSize;
                const v = gridOrigin.y + y * cellSize;

                const inA = this.isPointInSegments(u, v, segmentsA);
                const inB = this.isPointInSegments(u, v, segmentsB);

                grid[y * (resolution + 1) + x] = (inA && inB) ? 1.0 : 0.0;
            }
        }

        // 5. Generate Contours
        const contours = this.marchingSquares(grid, resolution, resolution, gridOrigin, cellSize);
        if (contours.length === 0) return null;

        // Filter small contours (noise)
        contours.sort((a, b) => b.length - a.length);
        const bestContour = contours[0];

        const smoothedPoints = this.smoothPath(bestContour);
        if (smoothedPoints.length < 3) return null;

        // 6. Convert to Part A Local Space for the mesh
        // We construct the points in World Space, then transform to Part A Local
        const inversePartMatrix = partA.mesh.matrixWorld.clone().invert();

        const localPoints = smoothedPoints.map(p => {
            // Reconstruct World Position on the Socket Plane
            const vecWorld = new THREE.Vector3();
            vecWorld.copy(socketPosWorld);
            vecWorld.addScaledVector(tangent, p.x);
            vecWorld.addScaledVector(bitangent, p.y);

            // Apply Transform to Local
            return vecWorld.applyMatrix4(inversePartMatrix);
        });

        // Close the loop with overrun to avoid visible gap at the seam
        const overrunCount = 3;
        for (let i = 0; i <= overrunCount; i++) {
            localPoints.push(localPoints[i].clone());
        }

        const curve = new THREE.CatmullRomCurve3(localPoints);
        curve.tension = 0.1;
        curve.closed = true;

        const tubeRadius = 0.10;
        const geometry = new THREE.TubeGeometry(curve, Math.min(96, localPoints.length * 2), tubeRadius, 8, true);

        // Scale UVs by curve length to ensure consistent weld density
        const len = curve.getLength();
        const uvAttr = geometry.attributes.uv;
        if (uvAttr) {
            for (let i = 0; i < uvAttr.count; i++) {
                // u is X, v is Y
                const u = uvAttr.getX(i);
                uvAttr.setX(i, u * len);
            }
            uvAttr.needsUpdate = true;
        }

        // Create fresh material for this weld (so it has independent shader uniforms)
        const mat = this.createWeldMaterialInstance();
        const mesh = new THREE.Mesh(geometry, mat);

        // Store data for fuse-burning materialization effect
        mesh.userData.weldOrigin = socketPosWorld.clone();
        mesh.userData.weldLength = len;  // Curve length for fuse effect

        return mesh;
    }

    getMeshSlice(root, planeOrigin, planeNormal, planeTangent, planeBitangent, maxDist, zOffset) {
        const segments = [];
        const epsilon = 1e-5;

        // Precompute plane constant for the OFFSET plane
        // Plane: P . N = D
        // Origin' = planeOrigin + planeNormal * zOffset
        const sliceOrigin = planeOrigin.clone().add(planeNormal.clone().multiplyScalar(zOffset));

        root.traverse((node) => {
            // Skip WeldGroup, SocketIndicator, and collision meshes
            if (node.name === 'WeldGroup' || node.name === 'SocketIndicator') return;
            if (node.name && node.name.toLowerCase().includes('collision')) return;
            let parent = node.parent;
            while (parent) {
                if (parent.name === 'WeldGroup' || parent.name === 'SocketIndicator') return;
                if (parent.name && parent.name.toLowerCase().includes('collision')) return;
                parent = parent.parent;
            }

            if (node.isMesh && node.geometry) {
                const geo = node.geometry;
                const posAttr = geo.attributes.position;
                const indexAttr = geo.index;
                const matrixWorld = node.matrixWorld;

                // Optimization: simple sphere check in world space? 
                // Skip if node is far.

                const project = (vWorld) => {
                    const diff = vWorld.sub(sliceOrigin);
                    return {
                        u: diff.dot(planeTangent),
                        v: diff.dot(planeBitangent),
                        z: diff.dot(planeNormal) // relative to the offset plane
                    };
                };

                const vA = new THREE.Vector3();
                const vB = new THREE.Vector3();
                const vC = new THREE.Vector3();

                const count = indexAttr ? indexAttr.count : posAttr.count;
                for (let i = 0; i < count; i += 3) {
                    if (indexAttr) {
                        vA.fromBufferAttribute(posAttr, indexAttr.getX(i));
                        vB.fromBufferAttribute(posAttr, indexAttr.getX(i+1));
                        vC.fromBufferAttribute(posAttr, indexAttr.getX(i+2));
                    } else {
                        vA.fromBufferAttribute(posAttr, i);
                        vB.fromBufferAttribute(posAttr, i+1);
                        vC.fromBufferAttribute(posAttr, i+2);
                    }

                    vA.applyMatrix4(matrixWorld);
                    vB.applyMatrix4(matrixWorld);
                    vC.applyMatrix4(matrixWorld);

                    // Conservative bound check relative to the SOCKET center (planeOrigin), not sliceOrigin
                    // to keep consistent "maxDist" logic
                    if (vA.distanceTo(planeOrigin) > maxDist * 1.5 && 
                        vB.distanceTo(planeOrigin) > maxDist * 1.5 && 
                        vC.distanceTo(planeOrigin) > maxDist * 1.5) {
                        continue;
                    }

                    const pA = project(vA.clone());
                    const pB = project(vB.clone());
                    const pC = project(vC.clone());

                    const points = [pA, pB, pC];
                    const zeroCrossings = [];

                    for (let j = 0; j < 3; j++) {
                        const p1 = points[j];
                        const p2 = points[(j + 1) % 3];
                        const d1 = p1.z;
                        const d2 = p2.z;

                        if ((d1 > epsilon && d2 < -epsilon) || (d1 < -epsilon && d2 > epsilon)) {
                            const t = d1 / (d1 - d2);
                            const u = p1.u + (p2.u - p1.u) * t;
                            const v = p1.v + (p2.v - p1.v) * t;
                            zeroCrossings.push({ x: u, y: v });
                        }
                    }

                    if (zeroCrossings.length === 2) {
                        segments.push([zeroCrossings[0], zeroCrossings[1]]);
                    }
                }
            }
        });

        return segments;
    }

    isPointInSegments(x, y, segments) {
        // Ray cast from (x, y) to (infinity, y)
        // Count intersections
        let inside = false;
        for (let i = 0; i < segments.length; i++) {
            const p1 = segments[i][0];
            const p2 = segments[i][1];

            // Check if segment crosses the horizontal ray at y
            if ((p1.y > y) !== (p2.y > y)) {
                // Compute x-intersection
                const xInt = p1.x + (y - p1.y) * (p2.x - p1.x) / (p2.y - p1.y);
                if (x < xInt) {
                    inside = !inside;
                }
            }
        }
        return inside;
    }

    marchingSquares(grid, width, height, origin, cellSize) {
        // Simple Marching Squares implementation
        const contours = [];
        const visited = new Uint8Array((width) * (height)); 

        // Lookup table for edges
        // 0: none, 1: BL, 2: BR, 3: Bot, 4: TR, 5: diag, 6: Right, 7: TR+Bot...
        // Standard MS cases (16 cases)
        
        // Helper to interpolate edge
        const interp = (v1, v2, val1, val2) => {
            // Since values are 0 or 1, t is 0.5
            return (v1 + v2) * 0.5;
        };

        const getPoint = (x, y, edge) => {
            // edge: 0=top, 1=right, 2=bottom, 3=left
            const px = origin.x + x * cellSize;
            const py = origin.y + y * cellSize;
            const h = cellSize;
            
            if (edge === 0) return { x: px + h * 0.5, y: py + h };
            if (edge === 1) return { x: px + h, y: py + h * 0.5 };
            if (edge === 2) return { x: px + h * 0.5, y: py };
            if (edge === 3) return { x: px, y: py + h * 0.5 };
            return { x: px, y: py };
        };

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                // Determine case
                // Cell corners: TL, TR, BR, BL relative to grid points
                // Grid points: (x, y+1), (x+1, y+1), (x+1, y), (x, y)
                // BUT grid array is (y * (w+1) + x)
                
                const w1 = width + 1;
                const vBL = grid[y * w1 + x];
                const vBR = grid[y * w1 + (x + 1)];
                const vTR = grid[(y + 1) * w1 + (x + 1)];
                const vTL = grid[(y + 1) * w1 + x];

                const caseId = (vBL << 0) | (vBR << 1) | (vTR << 2) | (vTL << 3);

                if (caseId === 0 || caseId === 15) continue;

                // Add segments for this cell
                // We want to form closed loops. 
                // A full contour tracer follows edges. 
                // For simplicity here, we just collect segments and chain them? 
                // Chaining segments is O(N^2) or O(N log N) without spatial hash.
                
                // Let's output segments first, then merge.
                // Or use a "walker" approach?
                // Walker is better for getting ordered points.
                
                // Actually, let's just collect all segments and join them.
                const segments = this.getCaseSegments(caseId, x, y, cellSize, origin);
                contours.push(...segments);
            }
        }

        // Now link segments into loops
        return this.linkSegments(contours);
    }

    getCaseSegments(caseId, x, y, cellSize, origin) {
        // Map caseId to edges [startEdge, endEdge]
        // Edges: 0=Top, 1=Right, 2=Bottom, 3=Left
        const h = cellSize;
        const px = origin.x + x * cellSize;
        const py = origin.y + y * cellSize;

        const pTop = { x: px + h * 0.5, y: py + h };
        const pRight = { x: px + h, y: py + h * 0.5 };
        const pBottom = { x: px + h * 0.5, y: py };
        const pLeft = { x: px, y: py + h * 0.5 };

        // Standard Marching Squares Lookup (Polygonization)
        // Cases refer to corners: 8 4
        //                         1 2
        // My vTL(8), vTR(4), vBR(2), vBL(1) matches standard if:
        // TL=8, TR=4, BR=2, BL=1
        
        // Wait, my shift: vBL<<0 (1), vBR<<1 (2), vTR<<2 (4), vTL<<3 (8) -> Correct.
        
        switch (caseId) {
            case 1:  return [[pLeft, pBottom]];
            case 2:  return [[pBottom, pRight]];
            case 3:  return [[pLeft, pRight]];
            case 4:  return [[pTop, pRight]];
            case 5:  return [[pLeft, pTop], [pBottom, pRight]]; // Ambiguous 1
            case 6:  return [[pTop, pBottom]];
            case 7:  return [[pLeft, pTop]];
            case 8:  return [[pLeft, pTop]];
            case 9:  return [[pTop, pBottom]];
            case 10: return [[pLeft, pBottom], [pTop, pRight]]; // Ambiguous 2
            case 11: return [[pTop, pRight]];
            case 12: return [[pLeft, pRight]];
            case 13: return [[pBottom, pRight]];
            case 14: return [[pLeft, pBottom]];
            default: return [];
        }
    }

    linkSegments(segments) {
        if (segments.length === 0) return [];

        const loops = [];
        const pool = [...segments];
        const epsilon = 1e-4;

        while (pool.length > 0) {
            const loop = [];
            let currentSeg = pool.pop();
            loop.push(currentSeg[0]);
            let head = currentSeg[1];
            
            let found = true;
            while (found) {
                found = false;
                // Find segment starting near 'head'
                for (let i = 0; i < pool.length; i++) {
                    const s = pool[i];
                    // Check start-to-head or end-to-head
                    const d1 = Math.abs(s[0].x - head.x) + Math.abs(s[0].y - head.y);
                    const d2 = Math.abs(s[1].x - head.x) + Math.abs(s[1].y - head.y);

                    if (d1 < epsilon) {
                        loop.push(s[0]);
                        head = s[1];
                        pool.splice(i, 1);
                        found = true;
                        break;
                    } else if (d2 < epsilon) {
                        loop.push(s[1]);
                        head = s[0];
                        pool.splice(i, 1);
                        found = true;
                        break;
                    }
                }
            }
            // Add final point
            loop.push(head);
            if (loop.length > 2) {
                loops.push(loop);
            }
        }
        return loops;
    }

    smoothPath(points) {
        // Simple laplacian smoothing
        if (points.length < 3) return points;
        const result = [];
        const iterations = 2;
        
        let curr = points.map(p => ({x: p.x, y: p.y}));

        for(let iter=0; iter<iterations; iter++) {
            const next = [];
            for(let i=0; i<curr.length; i++) {
                const prevP = curr[(i - 1 + curr.length) % curr.length];
                const currP = curr[i];
                const nextP = curr[(i + 1) % curr.length];
                
                next.push({
                    x: (prevP.x + currP.x + nextP.x) / 3,
                    y: (prevP.y + currP.y + nextP.y) / 3
                });
            }
            curr = next;
        }
        return curr;
    }
}
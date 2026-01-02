import * as THREE from 'three';

const vertexShader = `
varying vec3 vWorldPosition;
varying vec2 vUv;

void main() {
    vUv = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const fragmentShader = `
varying vec3 vWorldPosition;

uniform vec3 uGridColor;
uniform vec3 uBaseColor;
uniform float uGridSize;
uniform float uGridSizeLarge;
uniform float uTime;
uniform vec2 uFadeRange;
uniform vec3 uGoalPosition;
uniform float uGoalActive;

float hash(float n) {
    return fract(sin(n) * 43758.5453123);
}

// Robust Grid Line function (prevents divide-by-zero on walls)
float getGridLine(float val, float size) {
    float r = val / size;
    float f = fwidth(r);
    if (f < 0.0001) return 0.0; 
    float dist = abs(fract(r - 0.5) - 0.5);
    return 1.0 - min(dist / f, 1.0);
}

float getGrid3D(float size, vec3 pos) {
    float gx = getGridLine(pos.x, size);
    float gy = getGridLine(pos.y, size);
    float gz = getGridLine(pos.z, size);
    return max(max(gx, gy), gz);
}

// Calculate a single colored packet lane
// axis: 0.0 = Running along Z (fixed X), 1.0 = Running along X (fixed Z)
vec3 getLanePacket(vec3 pos, float axis, float seed, float speed, vec3 color) {
    // 1. Determine "Lane Coordinate" (The fixed axis) and "Travel Coordinate" (The moving axis)
    float laneCoord = (axis < 0.5) ? pos.x : pos.z;
    float travelCoord = (axis < 0.5) ? pos.z : pos.x;
    
    // Check derivative to ensure we aren't on a wall perpendicular to the lane
    // (e.g. If moving along Z, we need valid X lines. If X is constant, fwidth(x) is 0, so no lane here)
    if (fwidth(laneCoord) < 0.0001) return vec3(0.0);

    // 2. Identify Lane ID
    float laneID = floor(laneCoord / uGridSizeLarge);
    float laneHash = hash(laneID * 13.0 + seed);
    
    // 3. Sparsity Check (Only some lanes have packets)
    if (laneHash > 0.8) { // 20% of lanes active per seed
        
        // 4. Movement Logic
        // Direction
        float dir = step(0.5, hash(laneID * 7.7 + seed)) * 2.0 - 1.0;
        
        // Local Time for this lane
        float t = uTime * (speed + laneHash * 0.2) * dir;
        
        // Packet Position (looping every 60 units)
        float loopSize = 60.0;
        float packetPos = fract((travelCoord / loopSize) + t + laneHash * 10.0);
        
        // 5. Shape (Pulse / Comet)
        // Sharp leading edge, long trail
        // packetPos goes 0..1
        // Let's make it a small dash
        float shape = max(0.0, 1.0 - abs(packetPos * 30.0 - 15.0));
        shape = pow(shape, 3.0); // Sharpen
        
        // 6. Mask with Grid Line width
        float lineMask = getGridLine(laneCoord, uGridSizeLarge);
        
        return color * shape * lineMask;
    }
    
    return vec3(0.0);
}

// "Turning" Logic:
// We simulate turns by having a packet exist in X-mode for some time, then fade out while a Z-mode packet fades in at a correlated position.
// Simplified: Just render multiple layers of straight packets. The chaos looks like turns.
// To make it look like they "take different paths", we rely on the random seeds and different colors.

vec3 getDataStream(vec3 pos) {
    vec3 totalColor = vec3(0.0);
    float s = 0.01; // Base speed (Slower now)
    
    // Packet Set 1: Orange, moving Z
    totalColor += getLanePacket(pos, 0.0, 1.0, s, vec3(1.0, 0.5, 0.0));
    
    // Packet Set 2: Cyan, moving X
    totalColor += getLanePacket(pos, 1.0, 2.0, s * 1.1, vec3(0.0, 1.0, 1.0));
    
    // Packet Set 3: Magenta, moving Z (Different lanes due to seed)
    totalColor += getLanePacket(pos, 0.0, 3.5, s * 0.9, vec3(1.0, 0.0, 1.0));
    
    // Packet Set 4: Lime Green, moving X
    totalColor += getLanePacket(pos, 1.0, 4.2, s * 1.2, vec3(0.2, 1.0, 0.2));
    
    // Packet Set 5: White/Fast, Rare
    vec3 whitePacket = getLanePacket(pos, 0.0, 9.0, s * 2.0, vec3(1.0, 1.0, 1.0));
    if (length(whitePacket) > 0.0) totalColor += whitePacket;
    else {
         // Try X axis for white if Z missed, to balance
         totalColor += getLanePacket(pos, 1.0, 9.1, s * 2.0, vec3(1.0, 1.0, 1.0));
    }

    return totalColor;
}

void main() {
    vec3 pos = vWorldPosition;
    
    // 1. Base Grid
    float gridSmall = getGrid3D(uGridSize, pos);
    float gridLarge = getGrid3D(uGridSizeLarge, pos);
    vec3 gridColor = mix(uBaseColor, uGridColor, gridSmall * 0.15 + gridLarge * 0.5);
    
    // 2. Data Packets
    vec3 packetColor = getDataStream(pos);
    
    // Add packets to grid (additive blending)
    // Boost brightness of packets
    gridColor += packetColor * 3.0;

    // 3. Fog / Visibility
    float dist = length(pos.xz);
    float fade = 1.0 - smoothstep(uFadeRange.x, uFadeRange.y, dist);
    float heightFade = 1.0 - smoothstep(10.0, 45.0, pos.y);
    
    vec3 finalColor = gridColor * fade * heightFade;

    // Floor Glow
    float floorGlow = 1.0 - smoothstep(-2.0, 5.0, pos.y);
    finalColor += vec3(0.0, 0.05, 0.15) * floorGlow * 0.5 * fade;
    
    // Goal Zone Floor Effect
    // Draw a ring/glow on the floor around the goal target
    if (uGoalActive > -0.5) { // Assuming -1 is inactive/hidden
        float goalDist = distance(pos.xz, uGoalPosition.xz);
        // Larger radius glow
        float goalGlow = 1.0 - smoothstep(0.0, 20.0, goalDist);
        // Ripple effect
        float ripple = sin(goalDist * 0.5 - uTime * 2.0) * 0.5 + 0.5;
        
        vec3 goalColor = vec3(0.0, 1.0, 0.0); // Green
        if (uGoalActive > 0.5) goalColor = vec3(0.0, 1.0, 1.0); // Cyan when active? Or keep green to match zone? 
        // Let's match: Active = Cyan, Inactive = Green in GoalZoneMaterial
        // GoalZoneMaterial: uColor=Green, uActiveColor=Cyan
        vec3 baseGoalColor = vec3(0.0, 1.0, 0.0);
        vec3 activeGoalColor = vec3(0.0, 1.0, 1.0);
        vec3 gColor = mix(baseGoalColor, activeGoalColor, uGoalActive);

        finalColor += gColor * goalGlow * (0.2 + 0.3 * ripple) * fade;
    }

    gl_FragColor = vec4(finalColor, 1.0);
}
`;

export class Environment {
    constructor(scene) {
        this.scene = scene;
        this.mesh = null;
        this.uniforms = {
            uTime: { value: 0 },
            uGridColor: { value: new THREE.Color(0x00ffff) },
            uBaseColor: { value: new THREE.Color(0x000000) }, 
            uGridSize: { value: 2.0 },      
            uGridSizeLarge: { value: 10.0 },
            uFadeRange: { value: new THREE.Vector2(45.0, 70.0) },
            uGoalPosition: { value: new THREE.Vector3(0, -1000, 0) }, // Hide by default
            uGoalActive: { value: -1.0 }
        };

        this.init();
    }

    init() {
        const size = 150;
        const height = 50; 
        const geometry = new THREE.BoxGeometry(size, height, size);
        
        geometry.scale(1, 1, -1);
        geometry.translate(0, 25, 0); 

        const material = new THREE.ShaderMaterial({
            vertexShader: vertexShader,
            fragmentShader: fragmentShader,
            uniforms: this.uniforms,
            side: THREE.FrontSide, 
            transparent: true,
            depthWrite: true, // Enable Depth Write for Intersection Effects!
            extensions: { derivatives: true }
        });

        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.renderOrder = -1; 
        this.scene.add(this.mesh);

        // Add Shadow Plane with polygon offset to prevent z-fighting
        const shadowGeo = new THREE.PlaneGeometry(size, size);
        shadowGeo.rotateX(-Math.PI / 2);
        const shadowMat = new THREE.ShadowMaterial({
            opacity: 0.5,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: 1,
            polygonOffsetUnits: 1
        });
        this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
        this.shadowMesh.position.y = 0.02; // Slightly above ground to ensure visibility
        this.shadowMesh.receiveShadow = true;
        this.scene.add(this.shadowMesh);
    }

    setGoal(position, active) {
        if (position) {
            this.uniforms.uGoalPosition.value.copy(position);
        }
        this.uniforms.uGoalActive.value = active;
    }


    update(time) {
        this.uniforms.uTime.value = time;
        if (this.divider && this.divider.material.uniforms) {
            this.divider.material.uniforms.uTime.value = time;
        }
    }

    updateAltitude(altitude) {
        // Altitude effect: 
        // 0m - 1000m: Transition from Grid style to Space style
        const t = THREE.MathUtils.clamp(altitude / 1000.0, 0, 1);
        
        // Darken the background color as we go up
        const c1 = new THREE.Color(0x000000); // Base black
        const c2 = new THREE.Color(0x000510); // Slight blue tint for atmosphere
        
        // Actually, let's make the grid "hotter" or "neon" as we go up
        // Base: Cyan (00ffff) -> High: Magenta (ff00ff)
        const gridBase = new THREE.Color(0x00ffff);
        const gridHigh = new THREE.Color(0xff00ff);
        
        this.uniforms.uGridColor.value.lerpColors(gridBase, gridHigh, t);
    }

    enableMultiplayerDivider() {
        if (this.divider) return;
        
        // Increase visibility range for MP
        this.uniforms.uFadeRange.value.set(200.0, 300.0);

        // Widen floor for MP
        // Center at 75 (Wall), Width 300 (extends -75 to 225)
        if (this.mesh) {
            this.mesh.scale.set(2, 1, 1); 
            this.mesh.position.x = 75; 
        }
        if (this.shadowMesh) {
            this.shadowMesh.scale.set(2, 1, 1);
            this.shadowMesh.position.x = 75;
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
        this.divider.position.set(75, height / 2, 0); // Centered vertically relative to its height
        
        this.scene.add(this.divider);
    }

    disableMultiplayerDivider() {
        if (this.divider) {
            // Restore visibility range
            this.uniforms.uFadeRange.value.set(45.0, 70.0);

            this.scene.remove(this.divider);
            if (this.divider.geometry) this.divider.geometry.dispose();
            this.divider = null;

            // Reset floor
            if (this.mesh) {
                this.mesh.scale.set(1, 1, 1);
                this.mesh.position.x = 0;
            }
            if (this.shadowMesh) {
                this.shadowMesh.scale.set(1, 1, 1);
                this.shadowMesh.position.x = 0;
            }
        }
    }
}

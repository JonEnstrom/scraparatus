import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { TexturePass } from 'three/examples/jsm/postprocessing/TexturePass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass.js';
import { GammaCorrectionShader } from 'three/examples/jsm/shaders/GammaCorrectionShader.js';

const EdgeCavityShader = {
    uniforms: {
        'tDiffuse': { value: null },
        'tDepth': { value: null },
        'resolution': { value: new THREE.Vector2() },
        'projectionMatrixInverse': { value: new THREE.Matrix4() }, // Needed for view pos
        'cameraNear': { value: 0.1 },
        'cameraFar': { value: 1000.0 },
        'edgeColor': { value: new THREE.Color(0.0, 0.0, 0.0) },
        'cavityColor': { value: new THREE.Color(0.0, 0.0, 0.0) }, // Darker for cavities
        'edgeStrength': { value: 2.0 },
        'cavityStrength': { value: 2.0 },
    },

    vertexShader: `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelMatrix * vec4( position, 1.0 );
        }
    `,

    fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform sampler2D tDepth;
        uniform vec2 resolution;
        uniform mat4 projectionMatrixInverse;
        uniform float cameraNear;
        uniform float cameraFar;
        uniform vec3 edgeColor;
        uniform vec3 cavityColor;
        uniform float edgeStrength;
        uniform float cavityStrength;

        varying vec2 vUv;

        // Reconstruct View Position from Depth
        vec3 getViewPosition( const in vec2 screenPosition, const in float depth, const in float viewZ ) {
            float clipW = projectionMatrixInverse[2][3] * viewZ + projectionMatrixInverse[3][3];
            vec4 clip = vec4( ( screenPosition.x * 2.0 - 1.0 ) * clipW, ( screenPosition.y * 2.0 - 1.0 ) * clipW, ( depth * 2.0 - 1.0 ) * clipW, clipW );
            vec3 viewPos = ( projectionMatrixInverse * clip ).xyz;
            return viewPos;
        }

        #include <packing>

        float getDepth( const in vec2 screenPosition ) {
            return texture2D( tDepth, screenPosition ).x;
        }

        float getViewZ( const in float depth ) {
            return perspectiveDepthToViewZ( depth, cameraNear, cameraFar );
        }

        void main() {
            vec4 diffuseColor = texture2D(tDiffuse, vUv);
            float depth = getDepth( vUv );
            float viewZ = getViewZ( depth );

            // Skybox / Far plane check
            if (depth >= 0.999) {
                gl_FragColor = diffuseColor;
                return;
            }

            vec2 texel = vec2( 1.0 / resolution.x, 1.0 / resolution.y );

            // 1. Reconstruct Normals on the fly (Screen Space Normals)
            // We sample 3 points to build two vectors and cross them.
            vec3 pC = getViewPosition( vUv, depth, viewZ );
            
            // Sample neighbors (offset for thicker/smoother edges)
            float offset = 1.25; 
            
            float dR = getDepth( vUv + vec2(texel.x * offset, 0.0) );
            float dU = getDepth( vUv + vec2(0.0, texel.y * offset) );
            
            vec3 pR = getViewPosition( vUv + vec2(texel.x * offset, 0.0), dR, getViewZ(dR) );
            vec3 pU = getViewPosition( vUv + vec2(0.0, texel.y * offset), dU, getViewZ(dU) );

            // Vectors relative to center
            vec3 vR = pR - pC;
            vec3 vU = pU - pC;

            // Surface Normal
            vec3 normal = normalize( cross( vR, vU ) );

            // 2. Sample surrounding normals for Edge Detection (Normal Discontinuity)
            // We'll approximate this by checking depth discontinuity + normal changes
            // But a cheaper way for "Cavity" is purely depth-based curvature or neighbor analysis.

            // High Quality Sobel-like sampling for Edges
            // We check if the reconstructed normal differs from neighbors.
            
            // Actually, simpler "Cavity" look:
            // Screen Space Curvature (SSC) = (DepthLeft + DepthRight + DepthUp + DepthDown) - 4 * DepthCenter
            // This highlights ridges and valleys.
            
            float dL = getDepth( vUv - vec2(texel.x * offset, 0.0) );
            float dD = getDepth( vUv - vec2(0.0, texel.y * offset) );
            
            // Linearize depths for correct math
            float zC = -viewZ; // ViewZ is negative
            float zL = -getViewZ(dL);
            float zR = -getViewZ(dR);
            float zU = -getViewZ(dU);
            float zD = -getViewZ(dD);

            // Curvature / Laplacian
            float laplacian = zL + zR + zU + zD - 4.0 * zC;
            
            // Valley (Cavity) -> Positive Laplacian (surroundings are higher/further? No, depends on Z sign)
            // If z is distance:
            // Ridge (convex): Center is closer (smaller Z) than neighbors. Neighbors - Center > 0.
            // Valley (concave): Center is further (larger Z) than neighbors. Neighbors - Center < 0.
            
            // Let's just take magnitude for general "Edge" and sign for "Cavity".
            
            // Depth Edge (Jump)
            float depthEdge = (abs(zL - zR) + abs(zU - zD));
            float depthThreshold = 0.1 * zC; // Scale threshold by distance
            float isDepthEdge = smoothstep(depthThreshold, depthThreshold * 2.0, depthEdge);

            // Normal Edge (Orientation change)
            // We need one more normal to compare. Let's compute normal at slightly offset pos?
            // Expensive.
            // Alternative: Cheap "Normal Edge" is just high curvature?
            // Let's stick to the Laplacian for style.
            
            // Cavity Logic
            // If we are in a crease, the average depth of neighbors is LESS (closer) than center? 
            // No, in a crease (corner), center is furthest. 
            // So Average(Neighbors) < Center.  
            // (Sum - 4*Center) < 0.
            
            float curvature = laplacian; // + = Ridge, - = Valley
            
            // Enhance contrast
            float cavity = smoothstep(-0.05, -0.5, curvature * 10.0); // Valleys
            float ridge = smoothstep(0.05, 0.5, curvature * 10.0);    // Ridges
            
            // Combine Edge Detection (Depth Jump)
            float edge = isDepthEdge;

            // Composition
            vec3 finalColor = diffuseColor.rgb;
            
            // Darken Cavities
            finalColor = mix(finalColor, cavityColor, cavity * cavityStrength);
            
            // Highlight Ridges (optional, maybe subtle)
            finalColor += ridge * 0.1;

            // Apply Outlines
            finalColor = mix(finalColor, edgeColor, edge * edgeStrength);

            gl_FragColor = vec4(finalColor, diffuseColor.a);
        }
    `
};

export class PostProcessor {
    constructor(scene, camera, renderer, width, height) {
        this.scene = scene;
        this.camera = camera;
        this.renderer = renderer;
        this.width = width;
        this.height = height;
        this.enabled = true;

        this.init();
    }

    init() {
        // 1. Separate Render Target for the original scene (Color + Depth)
        this.sceneTarget = new THREE.WebGLRenderTarget(this.width, this.height, {
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            format: THREE.RGBAFormat,
            encoding: THREE.sRGBEncoding
        });
        
        this.sceneTarget.depthTexture = new THREE.DepthTexture();
        this.sceneTarget.depthTexture.type = THREE.UnsignedIntType; // Higher precision

        // 1b. Depth Copy Target (For soft particles to read without feedback loop)
        this.depthCopyTarget = new THREE.WebGLRenderTarget(this.width, this.height, {
            minFilter: THREE.NearestFilter,
            magFilter: THREE.NearestFilter,
            format: THREE.RGBAFormat, // We'll store depth in R channel (or packed)
            type: THREE.FloatType // Use Float for precision if possible
        });

        // Depth Copy Setup (Quad + Camera)
        this.copyCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this.copyScene = new THREE.Scene();
        const plane = new THREE.PlaneGeometry(2, 2);
        this.copyMaterial = new THREE.ShaderMaterial({
            uniforms: { tDepth: { value: null } },
            vertexShader: `
                varying vec2 vUv;
                void main() { vUv = uv; gl_Position = vec4(position, 1.0); }
            `,
            fragmentShader: `
                uniform sampler2D tDepth;
                varying vec2 vUv;
                void main() {
                    float d = texture2D(tDepth, vUv).x;
                    gl_FragColor = vec4(d, 0.0, 0.0, 1.0);
                }
            `
        });
        this.copyScene.add(new THREE.Mesh(plane, this.copyMaterial));


        this.composer = new EffectComposer(this.renderer);

        // 2. Feed the scene's color into the composer
        const texturePass = new TexturePass(this.sceneTarget.texture);
        this.composer.addPass(texturePass);

        // 3. Bloom Pass (Glow)
        this.bloomPass = new UnrealBloomPass(
            new THREE.Vector2(this.width, this.height), 
            0.6, // Strength (slightly reduced)
            0.4, // Radius
            0.85 // Threshold 
        );
        this.composer.addPass(this.bloomPass);

        // 4. Edge & Cavity Pass
        this.edgePass = new ShaderPass(EdgeCavityShader);
        this.edgePass.uniforms['tDepth'].value = this.sceneTarget.depthTexture;
        this.edgePass.uniforms['projectionMatrixInverse'].value = this.camera.projectionMatrixInverse;
        this.edgePass.uniforms['cameraNear'].value = this.camera.near;
        this.edgePass.uniforms['cameraFar'].value = this.camera.far;
        this.edgePass.uniforms['resolution'].value.set(this.width, this.height);
        this.composer.addPass(this.edgePass);

        // 5. Outline Pass (Hover) - Yellow
        this.hoverOutlinePass = new OutlinePass(new THREE.Vector2(this.width, this.height), this.scene, this.camera);
        this.hoverOutlinePass.edgeStrength = 5.0;
        this.hoverOutlinePass.edgeGlow = 0.5;
        this.hoverOutlinePass.edgeThickness = 1.0;
        this.hoverOutlinePass.pulsePeriod = 2.0; // Pulse for hover
        this.hoverOutlinePass.visibleEdgeColor.set('#ffff00');
        this.hoverOutlinePass.hiddenEdgeColor.set('#333300'); // Dimmer for hidden
        this.composer.addPass(this.hoverOutlinePass);

        // 6. Outline Pass (Selection) - Green
        this.selectionOutlinePass = new OutlinePass(new THREE.Vector2(this.width, this.height), this.scene, this.camera);
        this.selectionOutlinePass.edgeStrength = 6.0;
        this.selectionOutlinePass.edgeGlow = 1.0;
        this.selectionOutlinePass.edgeThickness = 1.5;
        this.selectionOutlinePass.pulsePeriod = 2.0; // Pulse for selection
        this.selectionOutlinePass.visibleEdgeColor.set('#00ff00');
        this.selectionOutlinePass.hiddenEdgeColor.set('#004400');
        this.composer.addPass(this.selectionOutlinePass);

        // 7. Gamma Correction
        const gammaPass = new ShaderPass(GammaCorrectionShader);
        this.composer.addPass(gammaPass);
    }

    setSize(width, height) {
        this.width = width;
        this.height = height;
        this.composer.setSize(width, height);
        this.sceneTarget.setSize(width, height);
        this.depthCopyTarget.setSize(width, height); // Update Copy Target
        this.edgePass.uniforms['resolution'].value.set(width, height);
        this.bloomPass.resolution.set(width, height);
        this.hoverOutlinePass.setSize(width, height);
        this.selectionOutlinePass.setSize(width, height);
        
        // Update projection uniform
        this.edgePass.uniforms['projectionMatrixInverse'].value.copy(this.camera.projectionMatrixInverse);
    }

    setHover(objectOrArray) {
        let objects = [];
        if (Array.isArray(objectOrArray)) {
            objects = objectOrArray;
        } else if (objectOrArray) {
            objects = [objectOrArray];
        }

        // Don't show hover outline if the object is already selected
        // We filter out any objects that are currently selected
        const selectedSet = new Set(this.selectionOutlinePass.selectedObjects);
        const hoverObjects = objects.filter(obj => !selectedSet.has(obj));

        this.hoverOutlinePass.selectedObjects = hoverObjects;
    }

    setSelection(objectOrArray) {
        let objects = [];
        if (Array.isArray(objectOrArray)) {
            objects = objectOrArray;
        } else if (objectOrArray) {
            objects = [objectOrArray];
        }

        this.selectionOutlinePass.selectedObjects = objects;
        
        // If we selected objects that were hovered, clear them from hover pass
        if (this.hoverOutlinePass.selectedObjects.length > 0) {
            const selectedSet = new Set(objects);
            this.hoverOutlinePass.selectedObjects = this.hoverOutlinePass.selectedObjects.filter(obj => !selectedSet.has(obj));
        }
    }

    getDepthTexture() {
        return this.depthCopyTarget.texture;
    }

    render() {
        if (!this.enabled) {
            this.renderer.render(this.scene, this.camera);
            return;
        }

        // Ensure uniforms are up to date
        this.edgePass.uniforms['cameraNear'].value = this.camera.near;
        this.edgePass.uniforms['cameraFar'].value = this.camera.far;
        this.edgePass.uniforms['projectionMatrixInverse'].value.copy(this.camera.projectionMatrixInverse);

        // SPLIT RENDER PASS
        const originalMask = this.camera.layers.mask;

        // 1. Render Scene OPAQUE (Layer 0)
        // Disable Layer 1 (GoalZone)
        this.camera.layers.disable(1);
        
        this.renderer.setRenderTarget(this.sceneTarget);
        this.renderer.clear(); 
        this.renderer.render(this.scene, this.camera);

        // 2. Copy Depth
        this.copyMaterial.uniforms.tDepth.value = this.sceneTarget.depthTexture;
        this.renderer.setRenderTarget(this.depthCopyTarget);
        this.renderer.render(this.copyScene, this.copyCamera);

        // 3. Render Scene TRANSPARENT (Layer 1 - GoalZone)
        // We render ON TOP of the existing sceneTarget
        this.renderer.setRenderTarget(this.sceneTarget);
        // Do NOT clear (we want to compose)
        
        // Only render Layer 1 now
        // We set mask to 2 (binary 10) -> Layer 1
        // Or cleaner: disable all, enable 1
        this.camera.layers.mask = 0; 
        this.camera.layers.enable(1);
        
        this.renderer.render(this.scene, this.camera);
        
        // Restore Layers
        this.camera.layers.mask = originalMask;

        this.renderer.setRenderTarget(null);

        // 4. Run the post-processing chain
        this.composer.render();
    }
}

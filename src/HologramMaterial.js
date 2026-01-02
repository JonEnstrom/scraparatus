import * as THREE from 'three';

export const HologramShader = {
    vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPosition;
        varying vec3 vWorldPosition;

        void main() {
            vec4 worldPosition = modelMatrix * vec4(position, 1.0);
            vWorldPosition = worldPosition.xyz;
            
            vec4 mvPosition = viewMatrix * worldPosition;
            vViewPosition = -mvPosition.xyz;
            
            vNormal = normalize(normalMatrix * normal);
            
            gl_Position = projectionMatrix * mvPosition;
        }
    `,
    fragmentShader: `
        uniform vec3 color;
        uniform float time;
        uniform float scanSpeed;
        uniform float scanDensity;
        
        varying vec3 vNormal;
        varying vec3 vViewPosition;
        varying vec3 vWorldPosition;

        void main() {
            vec3 normal = normalize(vNormal);
            vec3 viewDir = normalize(vViewPosition);
            
            // Fresnel effect (rim lighting)
            float fresnel = dot(normal, viewDir);
            fresnel = clamp(1.0 - fresnel, 0.0, 1.0);
            fresnel = pow(fresnel, 2.0);

            // Scanlines
            float scanline = sin(vWorldPosition.y * scanDensity - time * scanSpeed);
            scanline = smoothstep(0.0, 1.0, scanline);
            
            // Combine
            float alpha = fresnel + (scanline * 0.3);
            alpha = clamp(alpha, 0.1, 0.8);

            gl_FragColor = vec4(color, alpha);
        }
    `
};

export function createHologramMaterial(color = 0x00ffff) {
    return new THREE.ShaderMaterial({
        uniforms: {
            color: { value: new THREE.Color(color) },
            time: { value: 0 },
            scanSpeed: { value: 2.0 },
            scanDensity: { value: 10.0 }
        },
        vertexShader: HologramShader.vertexShader,
        fragmentShader: HologramShader.fragmentShader,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending
    });
}

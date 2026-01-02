import * as THREE from 'three';

export class SocketVisualizer {
    constructor(scene) {
        this.scene = scene;
        this.pool = [];
        
        // Track indicators: Map<MeshUUID, Map<SocketDef, IndicatorWrapper>>
        // IndicatorWrapper: { mesh: THREE.Mesh, material: THREE.ShaderMaterial, socketDef: Object, targetOpacity: number, currentOpacity: number, isSnapped: boolean }
        this.activeIndicators = new Map();

        this.geometry = new THREE.PlaneGeometry(0.4, 0.4);
        
        const vertexShader = `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `;

        const fragmentShader = `
            varying vec2 vUv;
            uniform float time;
            uniform vec3 color;
            uniform float opacity;

            float circle(vec2 uv, float r, float blur) {
                return 1.0 - smoothstep(r - blur, r + blur, length(uv));
            }

            void main() {
                vec2 uv = vUv * 2.0 - 1.0;
                float dist = length(uv);
                
                // Base glow
                float glow = circle(uv, 0.5, 0.5) * 0.3;
                
                // Pulsing outer ring
                float p = 0.7 + 0.1 * sin(time * 4.0);
                float ring = smoothstep(p, p - 0.05, dist) * smoothstep(p - 0.15, p - 0.1, dist);
                
                // Rotating tech bits
                float angle = atan(uv.y, uv.x) + time * 1.5;
                float segments = step(0.95, cos(angle * 8.0));
                float techRing = smoothstep(0.6, 0.58, dist) * smoothstep(0.5, 0.52, dist) * segments;
                
                // Center dot
                float center = circle(uv, 0.1 + 0.05 * sin(time * 8.0), 0.01);
                
                // Scanned line effect
                float scan = smoothstep(0.1, 0.0, abs(uv.y - sin(time * 2.0) * 0.8)) * step(dist, 0.8) * 0.2;
                
                float alpha = glow + ring + techRing + center + scan;
                
                vec3 finalColor = color + vec3(alpha * 0.5);
                gl_FragColor = vec4(finalColor, alpha * 0.8 * opacity);
                if (alpha * opacity < 0.01) discard;
            }
        `;

        this.materialTemplate = new THREE.ShaderMaterial({
            uniforms: {
                time: { value: 0 },
                color: { value: new THREE.Color(0x00ffff) },
                opacity: { value: 1.0 }
            },
            vertexShader,
            fragmentShader,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide
        });

        this.colorNormal = new THREE.Color(0x00ffff);
        this.colorSnapped = new THREE.Color(0x00ff00);
    }

    update(dt) {
        // Iterate over all active indicators
        for (const [meshUuid, socketMap] of this.activeIndicators.entries()) {
            for (const [sock, wrapper] of socketMap.entries()) {
                const { mesh, material, targetOpacity } = wrapper;

                // Update time
                material.uniforms.time.value += dt;
                
                // Animate Opacity
                const fadeSpeed = 10.0; 
                if (wrapper.currentOpacity < targetOpacity) {
                    wrapper.currentOpacity = Math.min(wrapper.currentOpacity + dt * fadeSpeed, targetOpacity);
                } else if (wrapper.currentOpacity > targetOpacity) {
                    wrapper.currentOpacity = Math.max(wrapper.currentOpacity - dt * fadeSpeed, targetOpacity);
                }
                material.uniforms.opacity.value = wrapper.currentOpacity;

                // Animate Color
                const targetColor = wrapper.isSnapped ? this.colorSnapped : this.colorNormal;
                material.uniforms.color.value.lerp(targetColor, dt * 10);

                // Cleanup if fully faded out
                if (targetOpacity === 0 && wrapper.currentOpacity <= 0.01) {
                    if (mesh.parent) mesh.parent.remove(mesh);
                    mesh.visible = false;
                    this.pool.push(mesh);
                    socketMap.delete(sock);
                }
            }
            if (socketMap.size === 0) {
                this.activeIndicators.delete(meshUuid);
            }
        }
    }

    clear() {
        // Alias for hide() to maintain compatibility if used elsewhere, 
        // though strictly 'clear' implied instant removal. 
        // Fading out is better visually.
        this.hide();
    }

    hide() {
        for (const socketMap of this.activeIndicators.values()) {
            for (const wrapper of socketMap.values()) {
                wrapper.targetOpacity = 0.0;
            }
        }
    }

    showManyPartsSockets(partSocketGroups, snappedSocketDef = null) {
        const activeWrappersThisFrame = new Set();
        
        partSocketGroups.forEach(group => {
            const { mesh, sockets } = group;
            
            if (!this.activeIndicators.has(mesh.uuid)) {
                this.activeIndicators.set(mesh.uuid, new Map());
            }
            const socketMap = this.activeIndicators.get(mesh.uuid);

            sockets.forEach(sock => {
                const isSnapped = sock === snappedSocketDef;
                let wrapper = socketMap.get(sock);

                if (wrapper) {
                    wrapper.targetOpacity = 1.0;
                    wrapper.isSnapped = isSnapped;
                } else {
                    let indMesh;
                    if (this.pool.length > 0) {
                        indMesh = this.pool.pop();
                        indMesh.visible = true;
                    } else {
                        indMesh = new THREE.Mesh(this.geometry, this.materialTemplate.clone());
                    indMesh.name = 'SocketIndicator';
                    }

                    const mat = indMesh.material;
                    mat.uniforms.opacity.value = 0.0; 
                    mat.uniforms.color.value.copy(this.colorNormal); 

                    // Position
                    const localPos = new THREE.Vector3(sock.position.x, sock.position.y, sock.position.z);
                    const localQuat = new THREE.Quaternion(sock.quaternion.x, sock.quaternion.y, sock.quaternion.z, sock.quaternion.w);
                    
                    mesh.add(indMesh);
                    indMesh.position.copy(localPos);
                    indMesh.quaternion.copy(localQuat);
                    
                    const localNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(localQuat);
                    indMesh.position.add(localNormal.multiplyScalar(0.01));

                    wrapper = {
                        mesh: indMesh,
                        material: mat,
                        socketDef: sock,
                        currentOpacity: 0.0,
                        targetOpacity: 1.0,
                        isSnapped: isSnapped
                    };
                    socketMap.set(sock, wrapper);
                }
                activeWrappersThisFrame.add(wrapper);
            });
        });

        // Fade out any indicators that were not requested this frame
        for (const socketMap of this.activeIndicators.values()) {
            for (const wrapper of socketMap.values()) {
                if (!activeWrappersThisFrame.has(wrapper)) {
                    wrapper.targetOpacity = 0.0;
                }
            }
        }
    }

    showSockets(partMesh, sockets) {
        this.showManyPartsSockets([{ mesh: partMesh, sockets }]);
    }
}
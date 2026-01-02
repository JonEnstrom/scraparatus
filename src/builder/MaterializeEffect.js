import * as THREE from 'three';

class MaterializeEffect {
    constructor(object, originPoint) {
        this.meshes = [];
        this.meshMaxDistances = new Map();  // Per-mesh max distances

        // Traverse to find all meshes in the hierarchy
        object.traverse((node) => {
            if (node.isMesh) {
                this.meshes.push(node);
            }
        });

        // Ensure world matrix is updated so bounding box calc is correct in world space
        object.updateMatrixWorld(true);

        this.active = true;
        this.time = 0;
        this.duration = 1.0;

        // Calculate max distance for each mesh
        let globalMaxDist = 0.1;

        this.meshes.forEach(mesh => {
            // Check if this is a weld mesh with fuse-burning effect
            if (mesh.userData.weldLength) {
                // Use weld curve length for fuse effect
                this.meshMaxDistances.set(mesh, mesh.userData.weldLength);
            } else if (mesh.geometry) {
                // Standard radial materialization from origin
                if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
                const bbox = mesh.geometry.boundingBox;

                let maxDist = 0.1;
                if (bbox) {
                    const corners = [
                        new THREE.Vector3(bbox.min.x, bbox.min.y, bbox.min.z),
                        new THREE.Vector3(bbox.min.x, bbox.min.y, bbox.max.z),
                        new THREE.Vector3(bbox.min.x, bbox.max.y, bbox.min.z),
                        new THREE.Vector3(bbox.min.x, bbox.max.y, bbox.max.z),
                        new THREE.Vector3(bbox.max.x, bbox.min.y, bbox.min.z),
                        new THREE.Vector3(bbox.max.x, bbox.min.y, bbox.max.z),
                        new THREE.Vector3(bbox.max.x, bbox.max.y, bbox.min.z),
                        new THREE.Vector3(bbox.max.x, bbox.max.y, bbox.max.z),
                    ];

                    corners.forEach(c => {
                        c.applyMatrix4(mesh.matrixWorld);
                        const d = c.distanceTo(originPoint);
                        if (d > maxDist) maxDist = d;
                    });
                }
                this.meshMaxDistances.set(mesh, maxDist);
                if (maxDist > globalMaxDist) globalMaxDist = maxDist;
            }
        });

        this.originPoint = originPoint.clone();
        this.maxDistance = globalMaxDist;  // Fallback for meshes without specific distance
    }

    update(dt) {
        this.time += dt;

        this.meshes.forEach(mesh => {
            const material = mesh.material;
            if (material && material.userData.shader) {
                const shader = material.userData.shader;
                shader.uniforms.uTime.value = this.time;
                shader.uniforms.uOrigin.value.copy(this.originPoint);
                // Use per-mesh max distance (for weld fuse effect vs radial materialization)
                const meshMaxDist = this.meshMaxDistances.get(mesh) || this.maxDistance;
                shader.uniforms.uMaxDistance.value = meshMaxDist;
            }
        });

        if (this.time >= this.duration) {
            this.finish();
        }
    }

    finish() {
        this.active = false;
        this.meshes.forEach(mesh => {
            const material = mesh.material;
            if (material && material.userData.shader) {
                material.userData.shader.uniforms.uTime.value = 10.0; // Mark as finished
            }
        });
    }
}

export class EffectManager {
    constructor(scene) {
        this.scene = scene;
        this.effects = [];
    }

    trigger(mesh, origin) {
        const effect = new MaterializeEffect(mesh, origin);
        this.effects.push(effect);
    }

    update(dt) {
        for (let i = this.effects.length - 1; i >= 0; i--) {
            const effect = this.effects[i];
            effect.update(dt);
            if (!effect.active) {
                this.effects.splice(i, 1);
            }
        }
    }

    finishAll() {
        this.effects.forEach(effect => effect.finish());
        this.effects = [];
    }
}
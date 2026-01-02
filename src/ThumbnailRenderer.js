import * as THREE from 'three';

export class ThumbnailRenderer {
    constructor() {
        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        this.renderer.setSize(256, 256);
        this.renderer.setClearColor(0x000000, 0);

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
        this.camera.position.set(2, 2, 2);
        this.camera.lookAt(0, 0, 0);

        const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
        this.scene.add(ambientLight);
        
        const keyLight = new THREE.DirectionalLight(0xffffff, 1.2);
        keyLight.position.set(5, 5, 5);
        this.scene.add(keyLight);

        const fillLight = new THREE.DirectionalLight(0xffffff, 0.8);
        fillLight.position.set(-5, 2, 5);
        this.scene.add(fillLight);

        const rimLight = new THREE.DirectionalLight(0xffffff, 0.5);
        rimLight.position.set(-2, -5, -2);
        this.scene.add(rimLight);
    }

    render(mesh) {
        // Clear previous objects (keep lights: Ambient, Key, Fill, Rim = 4)
        while(this.scene.children.length > 4) { 
            this.scene.remove(this.scene.children[this.scene.children.length-1]);
        }

        const group = new THREE.Group();
        const clone = mesh.clone();
        
        // Ensure material is visible and has some definition
        clone.traverse(child => {
            if (child.isMesh) {
                child.material = child.material.clone();
                // If it's a standard/physical material, boost it slightly
                if (child.material.emissive) {
                    // Less aggressive emissive, let lighting do the work
                    child.material.emissive = new THREE.Color(0x222222);
                    child.material.emissiveIntensity = 0.1;
                }

                // Add defined edges
                const edges = new THREE.EdgesGeometry(child.geometry, 25); // 25 deg threshold
                const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x000000 }));
                child.add(line);
            }
        });

        group.add(clone);

        // Center it
        const box = new THREE.Box3().setFromObject(group);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        group.position.sub(center);

        // Adjust camera
        const maxDim = Math.max(size.x, size.y, size.z);
        const fov = this.camera.fov * (Math.PI / 180);
        let cameraDist = Math.abs(maxDim / 2 / Math.tan(fov / 2));
        cameraDist *= 0.65; // Much tighter zoom
        
        // Isometric-like view
        this.camera.position.set(cameraDist, cameraDist, cameraDist);
        this.camera.lookAt(0, 0, 0);

        this.scene.add(group);
        
        this.renderer.render(this.scene, this.camera);
        
        return this.renderer.domElement.toDataURL();
    }
}

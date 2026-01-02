import * as THREE from 'three';

export class CameraSystem {
    constructor(simulator) {
        this.sim = simulator;
        this.camera = simulator.camera;
        // this.controls accessed dynamically
        this.cameraMode = 'chase';
        this.freeCamPos = new THREE.Vector3();
        this.freeCamEuler = new THREE.Euler(0, 0, 0, 'YXZ');
        
        const cameraModeSelect = document.getElementById('camera-mode');
        if (cameraModeSelect) {
            cameraModeSelect.value = 'chase';
            cameraModeSelect.addEventListener('change', (e) => {
                this.setMode(e.target.value);
            });
        }
    }

    setMode(mode) {
        this.cameraMode = mode;
        if (this.cameraMode === 'free') {
            this.initFreeCam();
        } else {
            const cameraModeSelect = document.getElementById('camera-mode');
            if (cameraModeSelect) cameraModeSelect.value = mode;
        }
    }

    initFreeCam() {
        this.freeCamPos.copy(this.camera.position);
        this.freeCamEuler.setFromQuaternion(this.camera.quaternion);
    }

    reset() {
        this.setMode('chase');
        if (this.sim.app.controls) {
            this.sim.app.controls.target.set(0, 0, 0);
            this.sim.app.controls.update();
        }
    }

    update(dt) {
        if (!this.sim.app.controls) return;

        if (this.cameraMode === 'free') {
            this.sim.app.controls.enabled = false;
            
            const sensitivity = 0.002;
            this.freeCamEuler.y -= this.sim.input.mouseDelta.x * sensitivity;
            this.freeCamEuler.x -= this.sim.input.mouseDelta.y * sensitivity;
            this.freeCamEuler.x = Math.max(-Math.PI/2, Math.min(Math.PI/2, this.freeCamEuler.x));
            this.camera.quaternion.setFromEuler(this.freeCamEuler);
            this.sim.input.resetMouseDelta();

            const speed = 20 * dt;
            const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
            const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
            
            const keys = this.sim.input.keys;
            if (keys['w']) this.camera.position.addScaledVector(forward, speed);
            if (keys['s']) this.camera.position.addScaledVector(forward, -speed);
            if (keys['a']) this.camera.position.addScaledVector(right, -speed);
            if (keys['d']) this.camera.position.addScaledVector(right, speed);
            if (keys['q']) this.camera.position.y -= speed;
            if (keys['e']) this.camera.position.y += speed;
            
        } else {
            this.sim.app.controls.enabled = true;
            
            let targetPos;
            if (this.sim.isBroken) {
                targetPos = this.sim.lastShipPos;
            } else {
                targetPos = (this.sim.mainClusterData && this.sim.mainClusterData.visualRoot) 
                    ? this.sim.mainClusterData.visualRoot.position 
                    : (this.sim.shipRoot ? this.sim.shipRoot.position : new THREE.Vector3());
            }

            if (targetPos) {
                const idealTarget = targetPos;
                const lerpFactor = 1.0 - Math.exp(-5.0 * dt);
                
                const oldTarget = this.sim.app.controls.target.clone();
                this.sim.app.controls.target.lerp(idealTarget, lerpFactor);
                
                const targetDelta = new THREE.Vector3().subVectors(this.sim.app.controls.target, oldTarget);
                this.camera.position.add(targetDelta);
                
                if (this.sim.lastShipPos) this.sim.lastShipPos.copy(targetPos);
            }
        }
    }
}

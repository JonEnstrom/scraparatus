import * as THREE from 'three';

export class CameraManager {
    constructor(builder) {
        this.builder = builder;
        this.app = builder.app;
        this.camera = builder.app.camera;
        
        this.targetCameraPosition = null;
        this.cameraLerpActive = false;
        
        this.currentYOffset = 0;
        this.targetYOffset = 0;
    }

    initLerp(targetPos, controlsTarget) {
        this.targetCameraPosition = targetPos;
        this.cameraLerpActive = true;
        this.builder.userInteractingWithCamera = false;

        if (this.app.controls) {
            this.app.controls.target.copy(controlsTarget);
            this.app.controls.update();
        }
    }

    update(dt) {
        // Camera Lerp
        if (this.cameraLerpActive && this.targetCameraPosition) {
            if (this.builder.userInteractingWithCamera) {
                this.cameraLerpActive = false;
                this.targetCameraPosition = null;
                this.builder.userInteractingWithCamera = false;
            } else {
                const distance = this.camera.position.distanceTo(this.targetCameraPosition);
                if (distance > 0.01) {
                    const lerpSpeed = 3.0;
                    const alpha = 1.0 - Math.exp(-lerpSpeed * dt);
                    this.camera.position.lerp(this.targetCameraPosition, alpha);
                    if (this.app.controls) {
                        this.app.controls.update();
                    }
                } else {
                    this.camera.position.copy(this.targetCameraPosition);
                    this.cameraLerpActive = false;
                    this.targetCameraPosition = null;
                    if (this.app.controls) {
                        this.app.controls.update();
                    }
                }
            }
        }

        // Build Height Offset Lerp
        if (Math.abs(this.targetYOffset - this.currentYOffset) > 0.001) {
            const lerpSpeed = 5.0;
            const lastOffset = this.currentYOffset;
            this.currentYOffset = THREE.MathUtils.lerp(this.currentYOffset, this.targetYOffset, 1.0 - Math.exp(-lerpSpeed * dt));
            const deltaY = this.currentYOffset - lastOffset;

            this.builder.placedParts.forEach(part => {
                if (part.mesh) {
                    part.mesh.position.y += deltaY;
                    part.mesh.updateMatrixWorld();
                }
            });

            if (this.builder.placer.ghostMesh) {
                this.builder.placer.updateGhostPlacement();
            }
        }
    }

    addHeightOffset(offset) {
        this.targetYOffset += offset;
    }

    resetHeight() {
        this.targetYOffset = 0;
        this.currentYOffset = 0;
    }
    
    resetOffsets() {
        this.resetHeight();
        // Reset camera lerp state
        this.cameraLerpActive = false;
        this.targetCameraPosition = null;
    }
}

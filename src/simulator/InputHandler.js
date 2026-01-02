import * as THREE from 'three';

export class InputHandler {
    constructor(simulator) {
        this.sim = simulator;
        this.keys = {};
        this.mouseDelta = new THREE.Vector2();
        this.lastMousePos = new THREE.Vector2(-1, -1);
        
        this.onKeyDown = (e) => this.handleKeyDown(e);
        this.onKeyUp = (e) => this.handleKeyUp(e);
        this.onMouseMove = (e) => this.handleMouseMove(e);
    }

    attach() {
        window.addEventListener('keydown', this.onKeyDown);
        window.addEventListener('keyup', this.onKeyUp);
        window.addEventListener('mousemove', this.onMouseMove);
        this.lastMousePos.set(-1, -1);
        this.keys = {};
    }

    detach() {
        window.removeEventListener('keydown', this.onKeyDown);
        window.removeEventListener('keyup', this.onKeyUp);
        window.removeEventListener('mousemove', this.onMouseMove);
        this.keys = {};
    }

    handleKeyDown(e) {
        const key = e.key.toLowerCase();
        this.keys[key] = true;
        console.log(`[Simulator] KeyDown: ${key}`);

        if (e.ctrlKey && key === 'g') {
            e.preventDefault();
            this.sim.gForceDevTools.toggle();
        }

        if (e.ctrlKey && key === 'c') {
            e.preventDefault();
            this.sim.collisionDebugger.toggle();
        }
    }

    handleKeyUp(e) {
        this.keys[e.key.toLowerCase()] = false;
    }

    handleMouseMove(e) {
        if (this.sim.cameraSystem.cameraMode === 'free' && (e.buttons & 1 || e.buttons & 2)) {
            if (this.lastMousePos.x !== -1) {
                this.mouseDelta.x = e.clientX - this.lastMousePos.x;
                this.mouseDelta.y = e.clientY - this.lastMousePos.y;
            }
            this.lastMousePos.set(e.clientX, e.clientY);
        } else {
            this.lastMousePos.set(e.clientX, e.clientY);
            this.mouseDelta.set(0, 0);
        }
    }

    resetMouseDelta() {
        this.mouseDelta.set(0, 0);
    }
}

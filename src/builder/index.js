import * as THREE from 'three';
import { SocketVisualizer } from './SocketVisualizer.js';
import { EffectManager } from './MaterializeEffect.js';
import { WeldMeshManager } from './WeldMeshManager.js';

import { BuilderInput } from './BuilderInput.js';
import { BuilderUI } from './BuilderUI.js';
import { PartPlacer } from './PartPlacer.js';
import { PartSelector } from './PartSelector.js';
import { BuildStorage } from './BuildStorage.js';
import { CameraManager } from './CameraManager.js';

export class Builder {
    constructor(app) {
        this.app = app;
        this.scene = app.scene;
        this.camera = app.camera;
        this.renderer = app.renderer;
        
        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();

        // Data Model
        this.placedParts = [];
        this.userInteractingWithCamera = false;

        // Subsystems
        this.effectManager = new EffectManager(this.scene);
        this.weldMeshManager = new WeldMeshManager(this.scene);
        this.socketVisualizer = new SocketVisualizer(this.scene);

        // Managers
        this.input = new BuilderInput(this);
        this.ui = new BuilderUI(this);
        this.placer = new PartPlacer(this);
        this.selector = new PartSelector(this);
        this.storage = new BuildStorage(this);
        this.cameraManager = new CameraManager(this);
    }

    enter() {
        console.log('Entering Builder Mode');
        this.ui.updateInstructions();
        this.userInteractingWithCamera = false;

        this.input.setupListeners();

        if (this.app.controls) {
            this.app.controls.enabled = true;
        }

        if (this.placedParts.length > 0 && this.app.controls) {
            const rootPart = this.placedParts.find(p => p.isRoot);
            if (rootPart && rootPart.mesh) {
                this.app.controls.target.copy(rootPart.mesh.position);
                this.app.controls.update();
            }
        }

        if (this.placer.currentPartName) {
            this.placer.selectPart(this.placer.currentPartName);
        }

        this.updateGameModeState();
    }

    exit() {
        console.log('Exiting Builder Mode');
        this.ui.updateInstructions();
        this.input.removeListeners();
        
        if (this.effectManager) {
            this.effectManager.finishAll();
        }

        if (this.placer.ghostMesh) {
            this.scene.remove(this.placer.ghostMesh);
            this.placer.ghostMesh = null;
        }
        this.selector.clearOutline();
        this.ui.hideDetails();
        this.socketVisualizer.hide();
        this.ui.hideKeybindModal();
    }

    update(dt) {
        this.placer.update(dt);
        this.cameraManager.update(dt);
        
        if (this.socketVisualizer) {
            this.socketVisualizer.update(dt);
        }
        if (this.effectManager) {
            this.effectManager.update(dt);
        }
    }

    // Proxy Methods for App compatibility
    selectPart(name) {
        this.placer.selectPart(name);
    }

    clearBuild() {
        this.storage.clearBuild();
    }
    
    // Exposed for App.js / GameModes
    get currentPartName() {
        return this.placer.currentPartName;
    }

    get activeSnap() {
        return this.placer.activeSnap;
    }

    findPartFromObject(obj) {
        let current = obj;
        while (current) {
            const part = this.placedParts.find(p => p.mesh === current);
            if (part) return part;
            current = current.parent;
            if (current === this.scene || !current) return null;
        }
        return null;
    }

    updateGameModeState() {
        const btnSave = document.getElementById('btn-save-build');
        const btnLoad = document.getElementById('btn-load-build');
        
        let canSaveLoad = true;
        if (this.app.gameMode === 'height_challenge_mp') {
            const mode = (this.app.mpSettings && this.app.mpSettings.subMode) || 'standard';
            if (mode !== 'banger') {
                canSaveLoad = false;
            }
        }

        if (canSaveLoad) {
            if (btnSave) btnSave.classList.remove('hidden');
            if (btnLoad) btnLoad.classList.remove('hidden');
        } else {
            if (btnSave) btnSave.classList.add('hidden');
            if (btnLoad) btnLoad.classList.add('hidden');
        }
    }

    // Helpers exposed to Managers
    hideDetails() { this.ui.hideDetails(); }
}

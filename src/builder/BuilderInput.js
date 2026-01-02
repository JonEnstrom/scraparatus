import * as THREE from 'three';

export class BuilderInput {
    constructor(builder) {
        this.builder = builder;
        this.app = builder.app;
        
        this.onMouseMove = this.onMouseMove.bind(this);
        this.onMouseDown = this.onMouseDown.bind(this);
        this.onMouseUp = this.onMouseUp.bind(this);
        this.onKeyDown = this.onKeyDown.bind(this);
        this.onContextMenu = (e) => e.preventDefault();
        
        this._mouseDownPos = null;
        this._mouseDownTime = 0;
        
        // Listen for camera interaction
        this.onCameraInteraction = () => {
            this.builder.userInteractingWithCamera = true;
        };
    }

    setupListeners() {
        window.addEventListener('mousemove', this.onMouseMove);
        this.app.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
        this.app.renderer.domElement.addEventListener('mouseup', this.onMouseUp);
        this.app.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
        window.addEventListener('keydown', this.onKeyDown);
        
        this.app.renderer.domElement.addEventListener('mousedown', this.onCameraInteraction);
        this.app.renderer.domElement.addEventListener('wheel', this.onCameraInteraction);
    }

    removeListeners() {
        window.removeEventListener('mousemove', this.onMouseMove);
        this.app.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
        this.app.renderer.domElement.removeEventListener('mouseup', this.onMouseUp);
        this.app.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
        window.removeEventListener('keydown', this.onKeyDown);
        
        this.app.renderer.domElement.removeEventListener('mousedown', this.onCameraInteraction);
        this.app.renderer.domElement.removeEventListener('wheel', this.onCameraInteraction);
    }

    onMouseMove(event) {
        if (!this.builder.ui.isModalHidden()) return;

        // Hide ghost and highlights if hovering over UI elements
        if (event.target !== this.app.renderer.domElement) {
            if (this.builder.placer.ghostMesh) {
                this.builder.placer.ghostMesh.visible = false;
            }
            this.builder.selector.clearOutline();
            this.builder.socketVisualizer.hide();
            return;
        }

        this.builder.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        this.builder.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
        this.builder.raycaster.setFromCamera(this.builder.mouse, this.builder.camera);

        if (this.builder.placer.ghostMesh) {
            this.builder.placer.updateGhostPlacement();
            this.builder.selector.clearOutline();
        } else {
            this.builder.selector.updateHoverHighlight();
        }
    }

    onMouseDown(event) {
        if (!this.builder.ui.isModalHidden()) return;
        this._mouseDownPos = { x: event.clientX, y: event.clientY };
        this._mouseDownTime = Date.now();
    }

    onMouseUp(event) {
        if (!this.builder.ui.isModalHidden()) return;
        if (!this._mouseDownPos) return;
        
        const dx = event.clientX - this._mouseDownPos.x;
        const dy = event.clientY - this._mouseDownPos.y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        const time = Date.now() - this._mouseDownTime;

        if (dist < 5 && time < 300) {
            if (event.button !== 2) {
                // Left click: Place or Select
                if (this.builder.placer.ghostMesh) {
                    this.builder.placer.placePart();
                } else if (this.builder.selector.hoveredPart) {
                    this.builder.ui.showDetails(this.builder.selector.hoveredPart);
                }
            } else {
                // Right click: Cycle Sockets if placing
                if (this.builder.placer.ghostMesh) {
                    this.builder.placer.cycleSourceSocket();
                }
            }
        }
        this._mouseDownPos = null;
    }

    onKeyDown(event) {
        if (this.builder.app.mode !== 'builder') return;
        if (event.target.tagName === 'INPUT') return;

        if (!this.builder.ui.isModalHidden()) {
            this.builder.ui.handleModalKeyInput(event);
        } else {
            if ((event.key === 'Delete' || event.key === 'Backspace') && this.builder.ui.selectedDetailPart) {
                this.builder.placer.deleteSelectedPart();
            }
            // Cycle sockets with R
            if ((event.key === 'r' || event.key === 'R') && this.builder.placer.ghostMesh) {
                this.builder.placer.cycleSourceSocket();
            }
        }
    }
}

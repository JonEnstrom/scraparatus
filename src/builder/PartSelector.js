import * as THREE from 'three';

export class PartSelector {
    constructor(builder) {
        this.builder = builder;
        this.app = builder.app;
        this.hoveredPart = null;
    }

    updateHoverHighlight() {
        if (this.builder.placedParts.length === 0) {
            this.clearOutline();
            this.builder.socketVisualizer.hide();
            return;
        }

        const objects = this.builder.placedParts.map(p => p.mesh);
        const intersects = this.builder.raycaster.intersectObjects(objects, true);

        if (intersects.length > 0) {
            const hit = intersects[0];
            const hitPart = this.builder.findPartFromObject(hit.object);
            
            if (hitPart && hitPart !== this.hoveredPart) {
                this.hoveredPart = hitPart;
                this.showOutline(hitPart.mesh);
                if (this.builder.currentPartName) {
                    this.showLocalizedSockets(hitPart);
                } else {
                    this.builder.socketVisualizer.hide();
                }
            } else if (!hitPart) {
                this.clearOutline();
                this.builder.socketVisualizer.hide();
            }
        } else {
            this.clearOutline();
            this.builder.socketVisualizer.hide();
        }
    }

    showLocalizedSockets(targetPart) {
        const partsToShow = [targetPart];
        if (targetPart.connections) {
            targetPart.connections.forEach(c => {
                if (c.toPart && !partsToShow.includes(c.toPart)) {
                    partsToShow.push(c.toPart);
                }
            });
        }

        const snappedSocketDef = (this.builder.activeSnap && this.builder.activeSnap.targetPart === targetPart) ? this.builder.activeSnap.targetSocket : null;

        const groups = [];
        partsToShow.forEach(p => {
            const targetPartDef = this.app.partManager.getPart(p.partName);
            if (!targetPartDef || !targetPartDef.sockets) return;

            // Filter occupied sockets
            const freeSockets = targetPartDef.sockets.filter(sock => {
                return !p.connections || !p.connections.some(c => c.socket === sock);
            });
            
            if (freeSockets.length > 0) {
                groups.push({ mesh: p.mesh, sockets: freeSockets });
            }
        });

        this.builder.socketVisualizer.showManyPartsSockets(groups, snappedSocketDef);
    }

    showOutline(mesh) {
        if (this.app.postProcessor) {
            this.app.postProcessor.setHover(mesh);
        }
    }

    clearOutline() {
        if (this.app.postProcessor) {
            this.app.postProcessor.setHover(null);
        }
        this.hoveredPart = null;
    }
}

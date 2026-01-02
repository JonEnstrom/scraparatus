import * as THREE from 'three';
import { ExplosionEffect } from '../ExplosionEffect.js';
import { TrailSystem } from '../TrailSystem.js';

export class EffectsSystem {
    constructor(simulator) {
        this.sim = simulator;
        this.scene = simulator.scene;
        this.explosionEffect = new ExplosionEffect(this.scene);
        this.trailSystem = null;
        this.smokeSystem = null;
        this.voidFallTimer = 0;
    }

    init() {
        if (!this.trailSystem) {
            this.trailSystem = new TrailSystem(this.scene);
        }
        if (!this.smokeSystem) {
            const smokeTex = this.createSmokeTexture();
            this.smokeSystem = new TrailSystem(this.scene, {
                lifeTime: 5.0,
                scaleStart: 0.25,
                scaleEnd: 4.0,
                drag: 0.8,
                maxParticles: 10000,
                texture: smokeTex,
                blending: THREE.NormalBlending
            });
        }
    }

    createSmokeTexture() {
        const size = 128;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');

        ctx.clearRect(0, 0, size, size);
        const cx = size / 2;
        const cy = size / 2;

        for (let i = 0; i < 60; i++) {
            const ang = Math.random() * Math.PI * 2;
            const dist = Math.pow(Math.random(), 0.7) * (size * 0.4); 
            const x = cx + Math.cos(ang) * dist;
            const y = cy + Math.sin(ang) * dist;
            
            const r = (size * 0.03) + Math.random() * (size * 0.18);
            
            const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
            const alpha = 0.05 + Math.random() * 0.4;
            grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
            grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
            
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        }

        const texture = new THREE.CanvasTexture(canvas);
        texture.premultiplyAlpha = true;
        return texture;
    }

    update(dt) {
        const time = performance.now() * 0.001;
        if (this.trailSystem) this.trailSystem.update(time);
        if (this.smokeSystem) this.smokeSystem.update(time);
        if (this.explosionEffect) this.explosionEffect.update(dt);
    }

    cleanup() {
        if (this.trailSystem) {
            this.scene.remove(this.trailSystem.mesh);
            this.trailSystem = null;
        }
        if (this.smokeSystem) {
            this.scene.remove(this.smokeSystem.mesh);
            this.smokeSystem = null;
        }
        if (this.explosionEffect) {
            this.explosionEffect.reset();
        }
        this.cleanupVoidFallNotification();
    }

    triggerExplosion(pos, scale) {
        if (this.explosionEffect) {
            this.explosionEffect.trigger(pos, scale);
        }
    }

    showVoidFallNotification() {
        const existing = document.getElementById('void-fall-notification');
        if (existing) existing.remove();

        const notif = document.createElement('div');
        notif.id = 'void-fall-notification';
        notif.style.position = 'absolute';
        notif.style.top = '30%';
        notif.style.left = '50%';
        notif.style.transform = 'translate(-50%, -50%)';
        notif.style.color = '#ff6600';
        notif.style.fontSize = '36px';
        notif.style.fontWeight = 'bold';
        notif.style.textShadow = '0 0 20px #ff0000, 0 0 40px #ff6600';
        notif.style.fontFamily = 'monospace';
        notif.style.textAlign = 'center';
        notif.style.transition = 'all 0.5s ease';
        notif.innerHTML = 'GRAVITATIONAL ANOMALY DETECTED<br><span style="font-size: 24px; color: #ffaa00;">APPROACHING EVENT HORIZON</span>';
        document.body.appendChild(notif);
    }

    updateVoidFallEffect(dt) {
        this.voidFallTimer += dt;
        const notif = document.getElementById('void-fall-notification');
        const intensity = Math.min(this.voidFallTimer / 5.0, 1.0);

        if (notif) {
            if (this.voidFallTimer > 3.0) {
                notif.innerHTML = 'CRITICAL<br><span style="font-size: 48px; color: #ff0000;">POINT OF NO RETURN</span>';
                notif.style.color = '#ff0000';
                notif.style.textShadow = `0 0 ${20 + intensity * 40}px #ff0000, 0 0 ${40 + intensity * 60}px #ff6600`;
            } else if (this.voidFallTimer > 1.5) {
                notif.innerHTML = 'GRAVITATIONAL PULL INCREASING<br><span style="font-size: 28px; color: #ff4400;">STRUCTURAL STRESS CRITICAL</span>';
                notif.style.textShadow = `0 0 ${20 + intensity * 30}px #ff0000, 0 0 ${40 + intensity * 50}px #ff6600`;
            }
            const pulse = Math.sin(this.voidFallTimer * 8) * 0.2 + 1.0;
            notif.style.transform = `translate(-50%, -50%) scale(${pulse})`;
        }

        if (this.sim.app.postProcessor && this.sim.app.postProcessor.setGlitchIntensity) {
            this.sim.app.postProcessor.setGlitchIntensity(intensity * 0.5);
        }
    }

    cleanupVoidFallNotification() {
        this.voidFallTimer = 0;
        const notif = document.getElementById('void-fall-notification');
        if (notif) notif.remove();
        if (this.sim.app.postProcessor && this.sim.app.postProcessor.setGlitchIntensity) {
            this.sim.app.postProcessor.setGlitchIntensity(0);
        }
    }
}

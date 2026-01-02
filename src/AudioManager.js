import * as THREE from 'three';

// --- Utilities ---

function makeDistortionCurve(amount) {
    const k = typeof amount === 'number' ? amount : 50;
    const n_samples = 44100;
    const curve = new Float32Array(n_samples);
    const deg = Math.PI / 180;
    for (let i = 0; i < n_samples; ++i) {
        let x = i * 2 / n_samples - 1;
        curve[i] = (3 + k) * x * 20 * deg / (Math.PI + k * Math.abs(x));
    }
    return curve;
}

// --- Voice / Instrument Class ---

class Voice {
    constructor(ctx, destinations) {
        this.ctx = ctx;
        this.dests = destinations; // { base, perc, synth, guitar }
        
        // Pre-compute distortion curve
        this.distCurve = makeDistortionCurve(400);
        
        // Hendrix Effects Chain
        // We set this up once per Voice instance if we want persistent effects (like delay)
        // or create per note. For Delay, persistent is better.
        this.guitarDelay = this.ctx.createDelay();
        this.guitarDelay.delayTime.value = 0.3; // 300ms delay
        this.guitarFeedback = this.ctx.createGain();
        this.guitarFeedback.gain.value = 0.4;
        this.guitarDelay.connect(this.guitarFeedback);
        this.guitarFeedback.connect(this.guitarDelay);
        this.guitarDelay.connect(this.dests.guitar);
    }
    
    // --- Basic Drums ---

    playKick(time, vol = 1.0) {
        const osc = this.ctx.createOscillator();
        osc.frequency.setValueAtTime(150, time);
        osc.frequency.exponentialRampToValueAtTime(0.01, time + 0.5);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(vol, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.5);

        osc.connect(gain);
        gain.connect(this.dests.base);
        osc.start(time);
        osc.stop(time + 0.5);
    }

    playHiHat(time, vol = 0.3) {
        const bufferSize = this.ctx.sampleRate * 0.05;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;
        
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.value = 7000;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(vol, time);
        gain.gain.exponentialRampToValueAtTime(0.01, time + 0.05);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.dests.perc);
        noise.start(time);
    }
    
    playSnare(time, vol = 0.5) {
        this.playHiHat(time, vol * 0.6); // Noise snap
        
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(250, time);
        osc.frequency.exponentialRampToValueAtTime(100, time + 0.1);
        
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(vol * 0.6, time);
        gain.gain.exponentialRampToValueAtTime(0.01, time + 0.15);
        
        osc.connect(gain);
        gain.connect(this.dests.perc);
        osc.start(time);
        osc.stop(time + 0.2);
    }

    // --- Light Percussion (Woodblock/Click) ---
    playClick(time, vol = 0.2) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(800, time);
        osc.frequency.exponentialRampToValueAtTime(100, time + 0.05);
        
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(vol, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
        
        osc.connect(gain);
        gain.connect(this.dests.perc);
        osc.start(time);
        osc.stop(time + 0.1);
    }

    // --- Socket Switch Sound (High blip) ---
    playSocketSwitch(time) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1200, time);
        osc.frequency.linearRampToValueAtTime(1800, time + 0.1);
        
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(1.5, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
        
        osc.connect(gain);
        gain.connect(this.dests.perc);
        osc.start(time);
        osc.stop(time + 0.15);
    }

    // --- Materialize Effect (Sci-Fi Sweep) ---
    playMaterialize(time) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(200, time);
        osc.frequency.exponentialRampToValueAtTime(2000, time + 0.3);
        
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(1.8, time + 0.1);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.3);
        
        osc.connect(gain);
        gain.connect(this.dests.synth);
        osc.start(time);
        osc.stop(time + 0.35);
    }

    // --- Attach Sound (Mechanical Clunk) ---
    playAttach(time) {
        // Impact
        const osc = this.ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(100, time);
        osc.frequency.exponentialRampToValueAtTime(10, time + 0.1);
        
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.4, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
        
        // High frequency click
        const osc2 = this.ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(2000, time);
        osc2.frequency.exponentialRampToValueAtTime(1000, time + 0.05);
        
        const gain2 = this.ctx.createGain();
        gain2.gain.setValueAtTime(0.1, time);
        gain2.gain.exponentialRampToValueAtTime(0.001, time + 0.05);

        osc.connect(gain);
        osc2.connect(gain2);
        gain.connect(this.dests.perc);
        gain2.connect(this.dests.perc);
        
        osc.start(time);
        osc.stop(time + 0.15);
        osc2.start(time);
        osc2.stop(time + 0.1);
    }

    // --- Snap Hover Sound (Muted blip) ---
    playSnapHover(time) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(600, time);
        osc.frequency.linearRampToValueAtTime(800, time + 0.05);
        
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.0, time);
        gain.gain.linearRampToValueAtTime(0.8, time + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
        
        osc.connect(gain);
        gain.connect(this.dests.perc);
        osc.start(time);
        osc.stop(time + 0.1);
    }
    
    // --- Bass (Base Layer) ---

    playBass(freq, time, duration, brightness = 0) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, time);
        
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        // Dynamic brightness: Base 2x freq, + up to 8x based on altitude
        const cutoffMult = 2 + (brightness * 8); 
        filter.frequency.setValueAtTime(freq * cutoffMult, time);
        filter.frequency.exponentialRampToValueAtTime(freq, time + duration);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.4, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.dests.base);
        osc.start(time);
        osc.stop(time + duration + 0.1);
    }

    // --- Rhythmic Pulse (10m - 60m Layer) ---
    playPulse(freq, time) {
        const osc1 = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        
        osc1.type = 'sawtooth'; 
        osc2.type = 'sawtooth';
        
        osc1.frequency.value = freq;
        osc2.frequency.value = freq * 1.01; // Detune for width
        
        // Lowpass Filter with Envelope for "Pluck" sound
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = 2.0; // Resonance adds punch

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.25, time + 0.01); // Fast attack
        gain.gain.exponentialRampToValueAtTime(0.01, time + 0.2); // Short decay (8th note ish)

        // Filter Envelope
        filter.frequency.setValueAtTime(freq, time);
        filter.frequency.linearRampToValueAtTime(freq * 6, time + 0.01); // Open filter fast
        filter.frequency.exponentialRampToValueAtTime(freq, time + 0.2); // Close filter
        
        const pan = this.ctx.createStereoPanner();
        // Ping-pong effect based on time
        pan.pan.value = Math.sin(time * 8) * 0.4;

        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(pan);
        pan.connect(this.dests.pad); // Use pad bus for altitude mixing
        
        osc1.start(time);
        osc2.start(time);
        osc1.stop(time + 0.3);
        osc2.stop(time + 0.3);
    }

    // --- Procedural Explosion ---
    playExplosion(time) {
        // 1. Noise Burst (Crunch)
        const bufferSize = this.ctx.sampleRate * 1.5;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i/bufferSize, 2);

        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;
        
        const noiseFilter = this.ctx.createBiquadFilter();
        noiseFilter.type = 'lowpass';
        noiseFilter.frequency.setValueAtTime(1000, time);
        noiseFilter.frequency.exponentialRampToValueAtTime(100, time + 1.0);

        const noiseGain = this.ctx.createGain();
        noiseGain.gain.setValueAtTime(1.0, time);
        noiseGain.gain.exponentialRampToValueAtTime(0.01, time + 1.0);

        noise.connect(noiseFilter);
        noiseFilter.connect(noiseGain);
        noiseGain.connect(this.dests.base); // Send to base or master
        noise.start(time);

        // 2. Sub Drop (Impact)
        const sub = this.ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(150, time);
        sub.frequency.exponentialRampToValueAtTime(10, time + 1.5);
        
        const subGain = this.ctx.createGain();
        subGain.gain.setValueAtTime(1.0, time);
        subGain.gain.exponentialRampToValueAtTime(0.01, time + 1.5);

        sub.connect(subGain);
        subGain.connect(this.dests.base);
        sub.start(time);
        sub.stop(time + 2.0);

        // 3. Metallic Ring (Debris)
        const ring = this.ctx.createOscillator();
        ring.type = 'sawtooth';
        ring.frequency.setValueAtTime(400, time);
        ring.frequency.linearRampToValueAtTime(200, time + 0.5);
        
        const ringGain = this.ctx.createGain();
        ringGain.gain.setValueAtTime(0.3, time);
        ringGain.gain.exponentialRampToValueAtTime(0.001, time + 0.8);
        
        ring.connect(ringGain);
        ringGain.connect(this.dests.perc);
        ring.start(time);
        ring.stop(time + 1.0);
    }

    // --- Synthwave (Mid Layer) ---

    playSynthWave(freq, time, duration) {
        // Dual Detuned Sawtooths for that thick retro sound
        const createSaw = (detune) => {
            const osc = this.ctx.createOscillator();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(freq, time);
            osc.detune.value = detune;
            return osc;
        };

        const osc1 = createSaw(-10);
        const osc2 = createSaw(10);

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(freq * 6, time);
        filter.frequency.exponentialRampToValueAtTime(freq * 1.5, time + duration);
        filter.Q.value = 2; // Resonance for 'laser' feel

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.2, time + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.01, time + duration);

        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(this.dests.synth);

        osc1.start(time);
        osc2.start(time);
        osc1.stop(time + duration + 0.1);
        osc2.stop(time + duration + 0.1);
    }

    // --- Hendrix Guitar (High Layer) ---

    playGuitar(freq, time, duration) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, time);
        
        // Bends: Start slightly flat and bend up, or vibrant vibrato
        osc.frequency.linearRampToValueAtTime(freq, time + 0.05); // Bend up
        
        // Distortion
        const shaper = this.ctx.createWaveShaper();
        shaper.curve = this.distCurve;
        shaper.oversample = '4x';

        // Auto-Wah (Modulated Bandpass)
        const wah = this.ctx.createBiquadFilter();
        wah.type = 'bandpass';
        wah.Q.value = 4; // Vocal quality
        wah.frequency.setValueAtTime(500, time);
        wah.frequency.linearRampToValueAtTime(3000, time + duration * 0.5); // Wah sweep
        wah.frequency.linearRampToValueAtTime(500, time + duration);

        // Amplitude Envelope
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.4, time + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.01, time + duration * 2.0); // Long sustain

        // Signal Chain
        osc.connect(shaper);
        shaper.connect(wah);
        wah.connect(gain);
        
        // Output to Bus AND Delay Line
        gain.connect(this.dests.guitar);
        gain.connect(this.guitarDelay);

        osc.start(time);
        osc.stop(time + duration + 1.0);
    }
    
    // Ambient for Builder
    playAmbient(freq, time, duration) {
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.15, time + duration * 0.2);
        gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
        
        osc.connect(gain);
        gain.connect(this.dests.base); // Use base bus for ambient
        osc.start(time);
        osc.stop(time + duration);
    }
}

// --- Sequencer ---

export class AudioManager {
    constructor(camera) {
        this.camera = camera;
        this.listener = new THREE.AudioListener();
        this.camera.add(this.listener);
        this.audioContext = this.listener.context;
        
        this.masterVolume = 0.4;
        this.masterGain = this.audioContext.createGain();
        this.masterGain.gain.value = this.masterVolume;
        this.masterGain.connect(this.listener.getInput());

        // --- Layer Mix Buses ---
        this.buses = {
            base: this.audioContext.createGain(),   // Kick / Bass
            pad: this.audioContext.createGain(),    // Atmosphere (10m+)
            perc: this.audioContext.createGain(),   // Hats / Snare
            synth: this.audioContext.createGain(),  // Synthwave
            guitar: this.audioContext.createGain()  // Hendrix
        };

        // Connect buses to master
        Object.values(this.buses).forEach(bus => {
            bus.gain.value = 0; // Start silent
            bus.connect(this.masterGain);
        });

        this.voice = new Voice(this.audioContext, this.buses);

        // State
        this.isPlaying = false;
        this.currentMode = null;
        this.nextNoteTime = 0;
        this.current16thNote = 0;
        this.tempo = 110.0;
        this.lookahead = 25.0;
        this.scheduleAheadTime = 0.1;
        this.timerID = null;
        this.currentAltitude = 0; // Track for synthesis modulation
        this.currentChordNotes = [];

        // C Minor Bass Pattern
        this.bassLine = [
            130.81, 0, 130.81, 0,  155.56, 0, 146.83, 0, 
            130.81, 0, 130.81, 0,  110.00, 0, 196.00, 0 
        ];

        // Synthwave Arp (Cm9) - C, Eb, G, Bb, D
        this.synthPattern = [
            523.25, 622.25, 783.99, 932.33, 1174.66, 932.33, 783.99, 622.25
        ];

        // Hendrix Pentatonic Blues Licks (C Minor Blues: C, Eb, F, Gb, G, Bb)
        // More erratic timing will be handled in scheduler
        this.guitarNotes = [
            1046.50, 1244.51, 1396.91, 1479.98, 1567.98, 1864.66, 2093.00
        ];

        // SFX Nodes
        this.thrusterOsc = null;
        this.thrusterGain = null;
        this.windGain = null;
        this.windFilter = null;
        this.altitudeOsc = null;
        this.altitudeGain = null;

        // Settings
        this.musicEnabled = true;
        this.sfxEnabled = true;
    }

    async init() {
        if (this.audioContext.state === 'suspended') {
            await this.audioContext.resume();
        }
    }

    setMusicEnabled(enabled) {
        this.musicEnabled = enabled;
        if (!enabled) {
            // Silence music buses immediately
            const now = this.audioContext.currentTime;
            this.buses.base.gain.cancelScheduledValues(now); this.buses.base.gain.setValueAtTime(0, now);
            this.buses.pad.gain.cancelScheduledValues(now); this.buses.pad.gain.setValueAtTime(0, now);
            this.buses.perc.gain.cancelScheduledValues(now); this.buses.perc.gain.setValueAtTime(0, now);
            this.buses.synth.gain.cancelScheduledValues(now); this.buses.synth.gain.setValueAtTime(0, now);
            this.buses.guitar.gain.cancelScheduledValues(now); this.buses.guitar.gain.setValueAtTime(0, now);
        } else {
            // If re-enabling in builder mode, restart ambient
            if (this.currentMode === 'builder') {
                 const now = this.audioContext.currentTime;
                 this.buses.base.gain.setTargetAtTime(0.8, now, 0.5);
                 this.buses.perc.gain.setTargetAtTime(0.5, now, 0.5);
            }
        }
    }

    setSfxEnabled(enabled) {
        this.sfxEnabled = enabled;
        if (!enabled) {
            const now = this.audioContext.currentTime;
            if (this.windGain) this.windGain.gain.setTargetAtTime(0, now, 0.1);
            if (this.altitudeGain) this.altitudeGain.gain.setTargetAtTime(0, now, 0.1);
            if (this.thrusterGain) this.thrusterGain.gain.setTargetAtTime(0, now, 0.1);
        }
    }

    startBuilderMusic() {
        if (this.currentMode === 'builder') return;
        this.stopAll();
        this.currentMode = 'builder';
        this.isPlaying = true;
        this.nextNoteTime = this.audioContext.currentTime;
        this.tempo = 80;
        this.current16thNote = 0;
        
        // Open Base bus for ambient & Perc for beat
        this.buses.base.gain.setTargetAtTime(0.8, this.audioContext.currentTime, 0.5);
        this.buses.perc.gain.setTargetAtTime(0.5, this.audioContext.currentTime, 0.5);
        
        this.scheduler();
    }

    startSimMusic() {
        if (this.currentMode === 'sim') return;
        this.stopAll();
        this.currentMode = 'sim';
        this.isPlaying = true;
        this.nextNoteTime = this.audioContext.currentTime;
        this.current16thNote = 0;
        this.tempo = 110; 
        this.measureCount = -1; // Will increment to 0 on first beat
        
        this.setupSimSFX();
        this.scheduler();
    }

    stopAll() {
        this.isPlaying = false;
        this.currentMode = null;
        clearTimeout(this.timerID);
        
        // Reset Bus Gains
        Object.values(this.buses).forEach(bus => {
            try { bus.gain.cancelScheduledValues(0); } catch(e){}
            bus.gain.value = 0;
        });

        if (this.thrusterOsc) { try { this.thrusterOsc.stop(); } catch(e){} this.thrusterOsc = null; }
        if (this.windOsc) { try { this.windOsc.stop(); } catch(e){} this.windOsc = null; }
        if (this.altitudeOsc) { try { this.altitudeOsc.stop(); } catch(e){} this.altitudeOsc = null; }
    }

    scheduler() {
        if (!this.isPlaying) return;

        while (this.nextNoteTime < this.audioContext.currentTime + this.scheduleAheadTime) {
            if (this.musicEnabled) {
                if (this.currentMode === 'sim') {
                    this.scheduleSimBeat(this.current16thNote, this.nextNoteTime);
                } else if (this.currentMode === 'builder') {
                    this.scheduleBuilderBeat(this.current16thNote, this.nextNoteTime);
                }
            }
            this.advanceNote();
        }
        
        this.timerID = setTimeout(() => this.scheduler(), this.lookahead);
    }

    advanceNote() {
        const secondsPerBeat = 60.0 / this.tempo;
        this.nextNoteTime += 0.25 * secondsPerBeat;
        this.current16thNote = (this.current16thNote + 1) % 16;
    }

    scheduleBuilderBeat(beat, time) {
        // Ambient Pads (Sparse)
        if (beat === 0 && Math.random() > 0.4) {
             this.scheduleBuilderNote(time);
        }

        // Light Percussion
        if (beat === 0) this.voice.playKick(time, 0.4);
        
        // Click/Woodblock on 4, 12 (Backbeat)
        if (beat === 4 || beat === 12) this.voice.playClick(time, 0.15);

        // Shaker/Hat on all 8ths (0, 2, 4...)
        if (beat % 2 === 0) {
             this.voice.playHiHat(time, 0.05);
        }
    }

    scheduleSimBeat(beat, time) {
        // Always schedule notes. We control volume via Buses.
        
        // 0. Global Modulation Parameters
        // Map altitude 0-100m to 0-1 brightness
        const brightness = Math.min(Math.max(this.currentAltitude / 100.0, 0), 1);

        // 1. Kick (0, 4, 8, 12)
        if (beat % 4 === 0) this.voice.playKick(time, 0.8);
        
        // 2. Bass - modulated by altitude
        // Follow the chord root if possible, but let's stick to C drone for bass anchor 
        // OR modulate bass to match chord? 
        // For "cool creative", keeping Bass on C creates a pedal point effect against the changing chords.
        // Let's keep bass on C pattern for now, but maybe shift it on measure change?
        // Let's keep it simple: C pedal point is safe and epic.
        const bassNote = this.bassLine[beat];
        if (bassNote) this.voice.playBass(bassNote, time, 0.2, brightness);

        // 2.5 Atmosphere Pulse (Driving 8th notes for Hype)
        // Evolving Chord Progression (Cm - Ab - Eb - Gm)
        if (beat === 0) {
            this.measureCount++;
            const chords = [
                [261.63, 311.13, 392.00], // Cm
                [207.65, 261.63, 311.13], // Ab
                [311.13, 392.00, 466.16], // Eb
                [196.00, 293.66, 392.00]  // Gm
            ];
            this.currentChordNotes = chords[this.measureCount % chords.length];
        }
        
        // Trigger pulses on every 8th note (0, 2, 4, ...)
        if (beat % 2 === 0 && this.currentChordNotes) {
            this.currentChordNotes.forEach((freq, i) => {
                // Random octave jumps for energy
                let finalFreq = freq;
                if (Math.random() > 0.85) finalFreq *= 2.0;
                
                // Stagger slightly for width
                this.voice.playPulse(finalFreq, time + i * 0.005);
            });
        }

        // 3. Hi-Hats (Every offbeat)
        if (beat % 2 !== 0) this.voice.playHiHat(time, 0.2);
        
        // 4. Snare (Backbeat: 4, 12)
        if (beat === 4 || beat === 12) this.voice.playSnare(time, 0.4);

        // 5. Synthwave (Eighth notes)
        if (beat % 2 === 0) {
            const arpIdx = (beat / 2) % this.synthPattern.length;
            this.voice.playSynthWave(this.synthPattern[arpIdx], time, 0.2);
        }

        // 6. Hendrix Guitar (Improvisational 16ths)
        // Only play on some steps to make it riff-like
        // Riff Pattern: 1 0 1 1 0 1 0 1 ...
        const riffMask = [1,0,1,1, 0,1,0,0, 1,0,1,1, 1,0,0,1];
        if (riffMask[beat]) {
            // Pick a note from blues scale
            // Use time as seed for deterministic riff per beat? No, random is fine for "soloing"
            const note = this.guitarNotes[Math.floor(Math.random() * this.guitarNotes.length)];
            const dur = (Math.random() > 0.7) ? 0.4 : 0.15; // Mix of short/long notes
            this.voice.playGuitar(note, time, dur);
        }
    }

    scheduleBuilderNote(time) {
        const scale = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25];
        const note = scale[Math.floor(Math.random() * scale.length)];
        const freq = (Math.random() > 0.7) ? note * 2 : note;
        this.voice.playAmbient(freq, time, 2.0);
    }

    // --- Dynamic Mixing ---

    updateSimulation(speed, altitude, isBroken, thrusterIntensity = 0) {
        if (this.currentMode !== 'sim') return;

        // Update state for scheduler modulation
        this.currentAltitude = altitude;

        if (isBroken) {
            // Fast decay on broken
            Object.values(this.buses).forEach(bus => bus.gain.setTargetAtTime(0, this.audioContext.currentTime, 0.1));
            if (this.thrusterGain) this.thrusterGain.gain.setTargetAtTime(0, this.audioContext.currentTime, 0.1);
            return;
        }

        const now = this.audioContext.currentTime;
        const ramp = 0.5; // Smooth fade duration

        // --- Smooth Layer Mixing ---
        // Base: Always On
        this.buses.base.gain.setTargetAtTime(1.0, now, ramp);

        // Pad: Atmosphere (5m - 40m)
        // Boosted mix volume and earlier fade-in
        const padVol = this.smoothStep(altitude, 5, 40);
        this.buses.pad.gain.setTargetAtTime(padVol * 1.2, now, ramp);

        // Percussion (Hats/Snare): Fade in 20m - 40m
        const percVol = this.smoothStep(altitude, 20, 40);
        this.buses.perc.gain.setTargetAtTime(percVol, now, ramp);

        // Synthwave (Mid): Fade in 40m - 80m
        const synthVol = this.smoothStep(altitude, 40, 60);
        this.buses.synth.gain.setTargetAtTime(synthVol * 0.7, now, ramp); // Slightly lower mix

        // Hendrix (High): Fade in 80m - 100m
        const guitarVol = this.smoothStep(altitude, 80, 100);
        this.buses.guitar.gain.setTargetAtTime(guitarVol * 0.8, now, ramp);

        // --- SFX Updates ---
        
        if (this.sfxEnabled) {
            // Wind SFX (Speed based)
            if (this.windGain && this.windFilter) {
                const windVol = Math.min(speed / 150.0, 0.8);
                this.windGain.gain.setTargetAtTime(windVol, now, 0.1);
                this.windFilter.frequency.setTargetAtTime(200 + speed * 10, now, 0.1);
            }

            // Altitude SFX
            if (this.altitudeOsc && this.altitudeGain) {
                 const baseFreq = 220;
                 const targetFreq = baseFreq + (Math.sqrt(Math.max(0, altitude)) * 10);
                 this.altitudeOsc.frequency.setTargetAtTime(targetFreq, now, 0.1);
                 const altVol = Math.min(Math.max(0, altitude - 50) / 1000, 0.15);
                 this.altitudeGain.gain.setTargetAtTime(altVol, now, 0.1);
            }

            // Thruster SFX
            if (this.thrusterGain && this.thrusterFilter) {
                 const vol = Math.min(thrusterIntensity, 1.0) * 1.5;
                 this.thrusterGain.gain.setTargetAtTime(vol, now, 0.1);
                 this.thrusterFilter.frequency.setTargetAtTime(50 + thrusterIntensity * 300, now, 0.1);
            }
        } else {
             // Ensure silence if disabled but update called
             if (this.windGain) this.windGain.gain.setTargetAtTime(0, now, 0.1);
             if (this.altitudeGain) this.altitudeGain.gain.setTargetAtTime(0, now, 0.1);
             if (this.thrusterGain) this.thrusterGain.gain.setTargetAtTime(0, now, 0.1);
        }
    }

    smoothStep(val, min, max) {
        const x = Math.max(0, Math.min(1, (val - min) / (max - min)));
        return x * x * (3 - 2 * x);
    }

    // --- SFX Setup (Same as before) ---
    setupSimSFX() {
        // (Reusing previous implementation for brevity in logic description, but including in full file write)
        const bufferSize = this.audioContext.sampleRate * 2;
        const buffer = this.audioContext.createBuffer(1, bufferSize, this.audioContext.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

        this.windOsc = this.audioContext.createBufferSource();
        this.windOsc.buffer = buffer;
        this.windOsc.loop = true;
        this.windFilter = this.audioContext.createBiquadFilter();
        this.windFilter.type = 'lowpass';
        this.windFilter.frequency.value = 200;
        this.windGain = this.audioContext.createGain();
        this.windGain.gain.value = 0;
        this.windOsc.connect(this.windFilter);
        this.windFilter.connect(this.windGain);
        this.windGain.connect(this.masterGain);
        this.windOsc.start();

        this.altitudeOsc = this.audioContext.createOscillator();
        this.altitudeOsc.frequency.value = 220;
        this.altitudeGain = this.audioContext.createGain();
        this.altitudeGain.gain.value = 0;
        this.altitudeOsc.connect(this.altitudeGain);
        this.altitudeGain.connect(this.masterGain);
        this.altitudeOsc.start();
        
        this.thrusterOsc = this.audioContext.createBufferSource();
        this.thrusterOsc.buffer = buffer;
        this.thrusterOsc.loop = true;
        this.thrusterFilter = this.audioContext.createBiquadFilter();
        this.thrusterFilter.type = 'lowpass';
        this.thrusterFilter.frequency.value = 50;
        this.thrusterGain = this.audioContext.createGain();
        this.thrusterGain.gain.value = 0;
        this.thrusterOsc.connect(this.thrusterFilter);
        this.thrusterFilter.connect(this.thrusterGain);
        this.thrusterGain.connect(this.masterGain);
        this.thrusterOsc.start();
    }
    
    playCrash() {
        if (!this.sfxEnabled) {
            // Still cut music if crash happens, even if SFX is off? 
            // Yes, "Power Down" effect on music is dramatic and relevant to state change.
            // But let's check sfxEnabled for the explosion sound.
        } else {
             // Dramatic crash sound
             this.voice.playExplosion(this.audioContext.currentTime);
        }
        
        // Immediate "Power Down" effect on music
        // We do this by canceling scheduled notes in the scheduler loop logic implicitly by setting isBroken,
        // but here we force a rapid volume drop on all music buses.
        Object.values(this.buses).forEach(bus => {
            bus.gain.cancelScheduledValues(this.audioContext.currentTime);
            bus.gain.setValueAtTime(bus.gain.value, this.audioContext.currentTime);
            bus.gain.exponentialRampToValueAtTime(0.001, this.audioContext.currentTime + 0.1);
        });
        
        // Also cut sfx
        if (this.windGain) this.windGain.gain.setTargetAtTime(0, this.audioContext.currentTime, 0.1);
        if (this.altitudeGain) this.altitudeGain.gain.setTargetAtTime(0, this.audioContext.currentTime, 0.1);
        if (this.thrusterGain) this.thrusterGain.gain.setTargetAtTime(0, this.audioContext.currentTime, 0.1);
    }

    playExplosion() {
        if (!this.sfxEnabled) return;
        this.voice.playExplosion(this.audioContext.currentTime);
    }

    playMaterialize() {
        if (!this.audioContext || !this.voice || !this.sfxEnabled) return;
        this.voice.playMaterialize(this.audioContext.currentTime);
    }

    playAttach() {
        if (!this.audioContext || !this.voice || !this.sfxEnabled) return;
        this.voice.playAttach(this.audioContext.currentTime);
    }

    playSocketSwitch() {
        if (!this.audioContext || !this.voice || !this.sfxEnabled) return;
        this.voice.playSocketSwitch(this.audioContext.currentTime);
    }

    playSnapHover() {
        if (!this.audioContext || !this.voice || !this.sfxEnabled) return;
        this.voice.playSnapHover(this.audioContext.currentTime);
    }

    playLandSuccess(score = 0) {
        if (!this.audioContext || !this.voice || !this.sfxEnabled) return;
        this.playVictoryRiff(score);
    }

    playVictoryRiff(score) {
        const ctx = this.audioContext;
        const now = ctx.currentTime;
        let notes = [];
        let finalChord = { freq: 659.25, time: 0.5, dur: 0.8 }; // E5 Default

        if (score >= 10000) {
            // TIER 5: LEGENDARY (Van Halen Tapping + Screaming Bends)
            notes = [
                // Tapping Run (E Minor Arpeggios)
                { freq: 329.63, time: 0.00, dur: 0.05 }, { freq: 493.88, time: 0.05, dur: 0.05 }, { freq: 659.25, time: 0.10, dur: 0.05 }, // E-B-E
                { freq: 783.99, time: 0.15, dur: 0.05 }, { freq: 659.25, time: 0.20, dur: 0.05 }, { freq: 493.88, time: 0.25, dur: 0.05 }, // G-E-B
                { freq: 392.00, time: 0.30, dur: 0.05 }, { freq: 523.25, time: 0.35, dur: 0.05 }, { freq: 783.99, time: 0.40, dur: 0.05 }, // G-C-G (C Major)
                { freq: 987.77, time: 0.45, dur: 0.05 }, { freq: 783.99, time: 0.50, dur: 0.05 }, { freq: 523.25, time: 0.55, dur: 0.05 },
                
                // Screaming High Bend
                { freq: 1174.66, time: 0.60, dur: 0.4, bend: true }, // D6 -> E6
                { freq: 1318.51, time: 1.00, dur: 0.6, bend: true }, // E6 -> F#6
            ];
            finalChord = { freq: 659.25, time: 1.6, dur: 2.5 }; // Long E Power Chord

        } else if (score >= 6000) {
            // TIER 4: EPIC (Fast Run + Dive Bomb)
            notes = [
                // Fast Pentatonic Run
                { freq: 329.63, time: 0.00, dur: 0.06 }, { freq: 392.00, time: 0.06, dur: 0.06 }, 
                { freq: 493.88, time: 0.12, dur: 0.06 }, { freq: 587.33, time: 0.18, dur: 0.06 }, 
                { freq: 659.25, time: 0.24, dur: 0.06 }, { freq: 783.99, time: 0.30, dur: 0.06 },
                { freq: 987.77, time: 0.36, dur: 0.06 }, { freq: 1174.66, time: 0.42, dur: 0.06 },
                { freq: 1318.51, time: 0.48, dur: 0.5, bend: true } // E6 High
            ];
            finalChord = { freq: 659.25, time: 1.0, dur: 2.0 };

        } else if (score >= 4000) {
            // TIER 3: AWESOME (Shred + Pinch Harmonic feel)
            notes = [
                { freq: 329.63, time: 0.00, dur: 0.06 }, 
                { freq: 493.88, time: 0.06, dur: 0.06 }, 
                { freq: 659.25, time: 0.12, dur: 0.06 }, 
                { freq: 587.33, time: 0.18, dur: 0.06 }, // D5
                { freq: 783.99, time: 0.24, dur: 0.06 }, // G5
                { freq: 987.77, time: 0.30, dur: 0.3, bend: true }, // B5 Bend
            ];
            finalChord = { freq: 659.25, time: 0.7, dur: 1.5 };

        } else if (score >= 2000) {
            // TIER 2: COOL (Extended Lick)
            notes = [
                { freq: 329.63, time: 0,     dur: 0.08 },
                { freq: 392.00, time: 0.08,  dur: 0.08 },
                { freq: 493.88, time: 0.16,  dur: 0.08 },
                { freq: 659.25, time: 0.24,  dur: 0.10 },
                { freq: 587.33, time: 0.34,  dur: 0.10 }, // D5
                { freq: 783.99, time: 0.44,  dur: 0.2, bend: true }, // G5 Bend
            ];
            finalChord = { freq: 659.25, time: 0.7, dur: 1.2 };

        } else {
            // TIER 1: BASIC (Original Riff)
            notes = [
                { freq: 329.63, time: 0,     dur: 0.08 },  // E4
                { freq: 392.00, time: 0.06,  dur: 0.08 },  // G4
                { freq: 493.88, time: 0.12,  dur: 0.08 },  // B4
                { freq: 659.25, time: 0.18,  dur: 0.12 },  // E5
                { freq: 783.99, time: 0.26,  dur: 0.15 },  // G5 - hold
                { freq: 987.77, time: 0.35,  dur: 0.4,  bend: true },  // B5
            ];
            finalChord = { freq: 659.25, time: 0.5, dur: 0.8 };
        }

        notes.forEach(n => {
            this.playRiffNote(n.freq, now + n.time, n.dur, n.bend);
        });

        // Add the power chord finish
        this.playPowerChord(finalChord.freq, now + finalChord.time, finalChord.dur);
    }

    playRiffNote(freq, time, duration, bend = false) {
        const ctx = this.audioContext;

        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq * 0.98, time); // Start slightly flat
        osc.frequency.linearRampToValueAtTime(freq, time + 0.02); // Quick bend up

        if (bend) {
            // Bend up a whole step at the end
            osc.frequency.setValueAtTime(freq, time + duration * 0.5);
            osc.frequency.linearRampToValueAtTime(freq * 1.122, time + duration); // Up a whole step
        }

        // Distortion
        const shaper = ctx.createWaveShaper();
        shaper.curve = this.voice.distCurve;
        shaper.oversample = '4x';

        // Presence boost
        const hiBoost = ctx.createBiquadFilter();
        hiBoost.type = 'peaking';
        hiBoost.frequency.value = 3000;
        hiBoost.Q.value = 1;
        hiBoost.gain.value = 6;

        // Envelope
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.5, time + 0.01); // Fast attack
        gain.gain.setValueAtTime(0.5, time + duration * 0.7);
        gain.gain.exponentialRampToValueAtTime(0.01, time + duration + 0.1);

        // Connect
        osc.connect(shaper);
        shaper.connect(hiBoost);
        hiBoost.connect(gain);
        gain.connect(this.masterGain);

        osc.start(time);
        osc.stop(time + duration + 0.15);
    }

    playPowerChord(rootFreq, time, duration) {
        const ctx = this.audioContext;
        const fifth = rootFreq * 1.5;  // Perfect fifth
        const octave = rootFreq * 2;   // Octave

        [rootFreq, fifth, octave].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(freq, time);
            // Slight detune for thickness
            osc.detune.value = (i - 1) * 8;

            const shaper = ctx.createWaveShaper();
            shaper.curve = this.voice.distCurve;
            shaper.oversample = '2x';

            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0, time);
            gain.gain.linearRampToValueAtTime(0.35, time + 0.01);
            gain.gain.setValueAtTime(0.35, time + duration * 0.3);
            gain.gain.exponentialRampToValueAtTime(0.01, time + duration);

            osc.connect(shaper);
            shaper.connect(gain);
            gain.connect(this.masterGain);

            osc.start(time);
            osc.stop(time + duration + 0.1);
        });
    }
}

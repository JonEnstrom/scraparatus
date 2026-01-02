import { eventBus } from '../../core/EventBus.js';
import { Events } from '../../core/Events.js';

/**
 * DialogueSystem - Handles narrative dialogue display
 *
 * Shows dialogue sequences with:
 *   - Speaker name
 *   - Text content
 *   - Typewriter effect (optional)
 *   - Click/key to advance
 */
export class DialogueSystem {
    constructor() {
        this.currentSequence = [];
        this.currentIndex = 0;
        this.isVisible = false;
        this.onComplete = null;
        this.isTyping = false;
        this.typeSpeed = 30; // ms per character

        // DOM elements (created on first use)
        this.container = null;
        this.speakerElement = null;
        this.textElement = null;
        this.continuePrompt = null;

        this._boundAdvance = this._advance.bind(this);
    }

    /**
     * Create or get dialogue UI elements
     */
    _ensureElements() {
        if (this.container) return;

        // Create container
        this.container = document.createElement('div');
        this.container.id = 'dialogue-container';
        this.container.className = 'dialogue-container hidden';
        this.container.innerHTML = `
            <div class="dialogue-box panel">
                <div class="dialogue-speaker"></div>
                <div class="dialogue-text"></div>
                <div class="dialogue-continue">Click to continue...</div>
            </div>
        `;

        // Apply styles
        this.container.style.cssText = `
            position: fixed;
            bottom: 100px;
            left: 50%;
            transform: translateX(-50%);
            width: 80%;
            max-width: 800px;
            z-index: 2000;
            pointer-events: auto;
        `;

        const box = this.container.querySelector('.dialogue-box');
        box.style.cssText = `
            padding: 20px;
            background: rgba(0, 0, 0, 0.9);
            border: 2px solid #64ffda;
            border-radius: 8px;
        `;

        this.speakerElement = this.container.querySelector('.dialogue-speaker');
        this.speakerElement.style.cssText = `
            color: #64ffda;
            font-size: 14px;
            font-weight: bold;
            margin-bottom: 8px;
            text-transform: uppercase;
            letter-spacing: 1px;
        `;

        this.textElement = this.container.querySelector('.dialogue-text');
        this.textElement.style.cssText = `
            color: #ffffff;
            font-size: 18px;
            line-height: 1.5;
            min-height: 50px;
        `;

        this.continuePrompt = this.container.querySelector('.dialogue-continue');
        this.continuePrompt.style.cssText = `
            color: #888888;
            font-size: 12px;
            text-align: right;
            margin-top: 10px;
            font-style: italic;
        `;

        document.body.appendChild(this.container);
    }

    /**
     * Show a dialogue sequence
     * @param {Array} sequence - Array of { speaker, text } objects
     * @param {Function} onComplete - Callback when sequence finishes
     */
    showSequence(sequence, onComplete = null) {
        if (!sequence || sequence.length === 0) {
            if (onComplete) onComplete();
            return;
        }

        this._ensureElements();

        this.currentSequence = sequence;
        this.currentIndex = 0;
        this.onComplete = onComplete;
        this.isVisible = true;

        this.container.classList.remove('hidden');

        // Bind click handler
        this.container.addEventListener('click', this._boundAdvance);
        document.addEventListener('keydown', this._boundAdvance);

        // Show first line
        this._showLine(0);

        eventBus.emit(Events.STORY_DIALOGUE_STARTED, {
            totalLines: sequence.length
        });
    }

    /**
     * Show a specific line of dialogue
     * @param {number} index
     */
    _showLine(index) {
        if (index >= this.currentSequence.length) {
            this._complete();
            return;
        }

        const line = this.currentSequence[index];

        this.speakerElement.textContent = line.speaker || '';
        this.continuePrompt.classList.add('hidden');

        // Typewriter effect
        this._typeText(line.text);
    }

    /**
     * Type text with animation
     * @param {string} text
     */
    _typeText(text) {
        this.isTyping = true;
        this.textElement.textContent = '';

        let charIndex = 0;

        const typeChar = () => {
            if (charIndex < text.length) {
                this.textElement.textContent += text[charIndex];
                charIndex++;
                setTimeout(typeChar, this.typeSpeed);
            } else {
                this.isTyping = false;
                this.continuePrompt.classList.remove('hidden');
            }
        };

        typeChar();
    }

    /**
     * Advance to next line or skip typing
     * @param {Event} e
     */
    _advance(e) {
        // Only respond to clicks, space, or enter
        if (e.type === 'keydown' && e.key !== ' ' && e.key !== 'Enter') {
            return;
        }

        e.preventDefault();

        if (this.isTyping) {
            // Skip typing animation
            this.isTyping = false;
            const line = this.currentSequence[this.currentIndex];
            this.textElement.textContent = line.text;
            this.continuePrompt.classList.remove('hidden');
        } else {
            // Next line
            this.currentIndex++;
            this._showLine(this.currentIndex);
        }
    }

    /**
     * Complete the dialogue sequence
     */
    _complete() {
        this.hide();

        eventBus.emit(Events.STORY_DIALOGUE_ENDED, {});

        if (this.onComplete) {
            this.onComplete();
        }
    }

    /**
     * Hide dialogue UI
     */
    hide() {
        this.isVisible = false;

        if (this.container) {
            this.container.classList.add('hidden');
            this.container.removeEventListener('click', this._boundAdvance);
        }

        document.removeEventListener('keydown', this._boundAdvance);
    }

    /**
     * Check if dialogue is currently showing
     * @returns {boolean}
     */
    isActive() {
        return this.isVisible;
    }

    /**
     * Skip to end of sequence
     */
    skip() {
        this._complete();
    }

    /**
     * Set typing speed
     * @param {number} msPerChar
     */
    setTypeSpeed(msPerChar) {
        this.typeSpeed = msPerChar;
    }
}

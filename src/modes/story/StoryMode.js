import { GameMode } from '../GameMode.js';
import { eventBus } from '../../core/EventBus.js';
import { Events } from '../../core/Events.js';
import { MissionManager } from './MissionManager.js';
import { ChapterManager } from './ChapterManager.js';
import { DialogueSystem } from './DialogueSystem.js';

/**
 * StoryMode - Campaign/story progression mode
 *
 * Features:
 *   - Chapters with multiple missions
 *   - Part unlocking through progression
 *   - Dialogue and narrative
 *   - Mission objectives
 *   - Save/load progress
 *
 * This is a foundation for future expansion.
 */
export class StoryMode extends GameMode {
    constructor() {
        super({
            id: 'story',
            name: 'Story Mode',
            description: 'Embark on an adventure through space!',
            scoring: true,
            timer: false,
            multiplayer: false,
            saveLoad: false,  // Progress-based, not build save/load
            partEditor: false,
            fuelEnabled: true,
            gravityEnabled: true
        });

        // Story systems
        this.chapterManager = new ChapterManager();
        this.missionManager = new MissionManager();
        this.dialogueSystem = new DialogueSystem();

        // Current state
        this.currentChapter = null;
        this.currentMission = null;

        // Progression
        this.unlockedParts = new Set(['hull_basic', 'thruster_small']);
        this.completedMissions = new Set();
        this.playerStats = {
            totalScore: 0,
            missionsCompleted: 0,
            partsUnlocked: 2
        };
    }

    async onEnter(previousMode, context = {}) {
        await super.onEnter(previousMode, context);

        // Load save data or start fresh
        if (context.saveData) {
            this.loadProgress(context.saveData);
        } else if (context.newGame) {
            this.startNewGame();
        } else {
            // Show chapter select or continue
            this._showChapterSelect();
        }

        // Subscribe to events
        this._setupEventListeners();

        // Start story music
        this.emit(Events.AUDIO_PLAY_MUSIC, { track: 'story' });

        console.log('[StoryMode] Entered story mode');
    }

    async onExit(nextMode) {
        // Save progress
        this.saveProgress();

        // Cleanup
        this.dialogueSystem.hide();
        this._cleanupSubscriptions();

        await super.onExit(nextMode);
        console.log('[StoryMode] Exited story mode');
    }

    _setupEventListeners() {
        // Mission completion check
        this.subscribe(Events.SIM_LANDED_SAFELY, (data) => {
            this._checkMissionObjectives(data);
        });

        // Track part usage for objectives
        this.subscribe(Events.BUILD_PART_PLACED, (data) => {
            this.missionManager.trackPartUsed(data.partName);
        });

        // Dialogue events
        this.subscribe(Events.STORY_DIALOGUE_ENDED, () => {
            this._onDialogueComplete();
        });
    }

    /**
     * Start a new game from chapter 1
     */
    startNewGame() {
        this.currentChapter = this.chapterManager.getChapter(1);
        this.currentMission = this.currentChapter?.missions[0] || null;
        this.unlockedParts = new Set(['hull_basic', 'thruster_small']);
        this.completedMissions.clear();
        this.playerStats = {
            totalScore: 0,
            missionsCompleted: 0,
            partsUnlocked: 2
        };

        // Show first mission briefing
        if (this.currentMission) {
            this._showMissionBriefing();
        }
    }

    /**
     * Show chapter selection UI
     */
    _showChapterSelect() {
        const chapters = this.chapterManager.getAllChapters();
        const unlockedChapters = chapters.filter(ch =>
            ch.id === 1 || this._isChapterUnlocked(ch.id)
        );

        eventBus.emit(Events.UI_MODAL_OPEN, {
            modalId: 'story-chapter-select',
            data: {
                chapters: unlockedChapters,
                currentChapter: this.currentChapter?.id
            }
        });
    }

    /**
     * Show mission briefing dialogue
     */
    _showMissionBriefing() {
        if (!this.currentMission) return;

        this.dialogueSystem.showSequence(
            this.currentMission.briefingDialogue || [],
            () => this._startMission()
        );

        eventBus.emit(Events.STORY_MISSION_STARTED, {
            missionId: this.currentMission.id,
            chapterId: this.currentChapter?.id,
            objectives: this.currentMission.objectives
        });
    }

    /**
     * Start the current mission (enter builder mode)
     */
    _startMission() {
        if (!this.currentMission) return;

        this.missionManager.startMission(this.currentMission);

        // Request view mode change to builder
        eventBus.emit(Events.VIEW_MODE_CHANGE_REQUEST, {
            viewMode: 'builder',
            context: {
                mission: this.currentMission,
                availableParts: Array.from(this.unlockedParts)
            }
        });
    }

    /**
     * Check if mission objectives are complete
     */
    _checkMissionObjectives(data) {
        if (!this.currentMission) return;

        const result = this.missionManager.checkObjectives({
            ...data,
            unlockedParts: this.unlockedParts
        });

        if (result.completed) {
            this._completeMission(result);
        } else if (result.failed) {
            this._failMission(result);
        }
    }

    /**
     * Complete the current mission
     */
    _completeMission(result) {
        if (!this.currentMission) return;

        this.completedMissions.add(this.currentMission.id);
        this.playerStats.missionsCompleted++;
        this.playerStats.totalScore += result.score || 0;

        // Unlock rewards
        if (result.rewards?.parts) {
            result.rewards.parts.forEach(part => {
                this.unlockedParts.add(part);
                this.playerStats.partsUnlocked++;

                eventBus.emit(Events.STORY_PART_UNLOCKED, {
                    partName: part
                });
            });
        }

        eventBus.emit(Events.STORY_MISSION_COMPLETED, {
            missionId: this.currentMission.id,
            result
        });

        // Show completion dialogue
        this.dialogueSystem.showSequence(
            this.currentMission.completionDialogue || [],
            () => this._advanceToNextMission()
        );
    }

    /**
     * Handle mission failure
     */
    _failMission(result) {
        eventBus.emit(Events.STORY_MISSION_FAILED, {
            missionId: this.currentMission?.id,
            reason: result.failReason
        });

        // Show failure dialogue and retry option
        eventBus.emit(Events.UI_MODAL_OPEN, {
            modalId: 'mission-failed',
            data: {
                reason: result.failReason,
                canRetry: true
            }
        });
    }

    /**
     * Move to the next mission or chapter
     */
    _advanceToNextMission() {
        if (!this.currentChapter || !this.currentMission) return;

        const next = this.chapterManager.getNextMission(
            this.currentChapter.id,
            this.currentMission.id
        );

        if (next.mission) {
            // Next mission in same chapter
            this.currentMission = next.mission;
            this._showMissionBriefing();
        } else if (next.chapter) {
            // New chapter
            this._showChapterComplete();
            this.currentChapter = next.chapter;
            this.currentMission = next.chapter.missions[0];
        } else {
            // Game complete!
            this._showGameComplete();
        }
    }

    /**
     * Show chapter completion screen
     */
    _showChapterComplete() {
        eventBus.emit(Events.STORY_CHAPTER_COMPLETED, {
            chapterId: this.currentChapter?.id
        });

        eventBus.emit(Events.UI_MODAL_OPEN, {
            modalId: 'chapter-complete',
            data: {
                chapter: this.currentChapter,
                stats: this.playerStats
            }
        });
    }

    /**
     * Show game completion screen
     */
    _showGameComplete() {
        eventBus.emit(Events.UI_MODAL_OPEN, {
            modalId: 'story-complete',
            data: {
                stats: this.playerStats,
                unlockedParts: Array.from(this.unlockedParts)
            }
        });
    }

    _onDialogueComplete() {
        // Dialogue finished, resume gameplay
    }

    _isChapterUnlocked(chapterId) {
        const requiredMissions = this.chapterManager.getChapterRequirements(chapterId);
        return requiredMissions.every(m => this.completedMissions.has(m));
    }

    // ============================================
    // Configuration
    // ============================================

    getBuilderConfig() {
        return {
            ...super.getBuilderConfig(),
            allowSaveLoad: false,  // Story manages builds
            allowPartEditor: false,
            availableParts: Array.from(this.unlockedParts),
            partRestrictions: this.currentMission?.partRestrictions || null,
            spawnPosition: { x: 0, y: 0, z: 0 },
            showPartCount: true
        };
    }

    getSimulatorConfig() {
        return {
            ...super.getSimulatorConfig(),
            showScoring: true,
            showTimer: false,
            showFuel: true,
            allowReset: true,
            allowReturnToBuilder: true,
            missionObjectives: this.currentMission?.objectives
        };
    }

    getUIConfig() {
        return {
            ...super.getUIConfig(),
            showModeSelector: false,
            showGameModeSelector: false,
            showActionButton: true,
            actionButtonLabel: 'LAUNCH',
            showScoreDisplay: true,
            showTimerDisplay: false,
            showFuelGauge: true,
            showGForceMeter: true,
            showMultiplayerScoreboard: false,
            showMissionObjectives: true  // Story-specific UI
        };
    }

    // ============================================
    // Save/Load
    // ============================================

    /**
     * Save progress to storage
     */
    saveProgress() {
        const data = this.serialize();

        try {
            localStorage.setItem('story_progress', JSON.stringify(data));
            eventBus.emit(Events.STORY_PROGRESS_SAVED, { data });
        } catch (e) {
            console.error('[StoryMode] Failed to save progress:', e);
        }
    }

    /**
     * Load progress from storage
     */
    loadProgress(data = null) {
        try {
            if (!data) {
                const saved = localStorage.getItem('story_progress');
                data = saved ? JSON.parse(saved) : null;
            }

            if (data) {
                this.currentChapter = this.chapterManager.getChapter(data.chapterId);
                this.currentMission = this.currentChapter?.missions.find(
                    m => m.id === data.missionId
                );
                this.unlockedParts = new Set(data.unlockedParts || []);
                this.completedMissions = new Set(data.completedMissions || []);
                this.playerStats = data.stats || this.playerStats;

                eventBus.emit(Events.STORY_PROGRESS_LOADED, { data });
            }
        } catch (e) {
            console.error('[StoryMode] Failed to load progress:', e);
        }
    }

    /**
     * Serialize state for saving
     */
    serialize() {
        return {
            chapterId: this.currentChapter?.id,
            missionId: this.currentMission?.id,
            unlockedParts: Array.from(this.unlockedParts),
            completedMissions: Array.from(this.completedMissions),
            stats: this.playerStats
        };
    }

    /**
     * Check if there's existing save data
     */
    static hasSaveData() {
        return !!localStorage.getItem('story_progress');
    }

    /**
     * Clear save data
     */
    static clearSaveData() {
        localStorage.removeItem('story_progress');
    }
}

/**
 * ChapterManager - Manages story chapters and progression
 *
 * Chapters are containers for related missions.
 * This is a foundation that can be expanded with JSON data files.
 */
export class ChapterManager {
    constructor() {
        // Chapter definitions (would typically load from JSON)
        this.chapters = this._getDefaultChapters();
    }

    /**
     * Get default chapter structure
     * This is a placeholder - replace with JSON loading
     */
    _getDefaultChapters() {
        return [
            {
                id: 1,
                name: 'First Steps',
                description: 'Learn the basics of rocket building',
                missions: [
                    {
                        id: 'm1_1',
                        name: 'Liftoff!',
                        description: 'Build your first rocket and take flight',
                        briefingDialogue: [
                            { speaker: 'Mission Control', text: 'Welcome, rookie! Ready to build your first rocket?' },
                            { speaker: 'Mission Control', text: 'Start simple - a hull and a thruster should do the trick.' }
                        ],
                        completionDialogue: [
                            { speaker: 'Mission Control', text: 'Excellent work! You\'ve got the basics down.' }
                        ],
                        objectives: [
                            { id: 'obj1', type: 'altitude', target: 50, description: 'Reach 50m altitude' },
                            { id: 'obj2', type: 'land_safely', target: 1, description: 'Land safely' }
                        ],
                        rewards: {
                            parts: ['fuel_tank_small']
                        }
                    },
                    {
                        id: 'm1_2',
                        name: 'Fuel Management',
                        description: 'Learn to use fuel tanks efficiently',
                        briefingDialogue: [
                            { speaker: 'Mission Control', text: 'Good news - you\'ve unlocked fuel tanks!' },
                            { speaker: 'Mission Control', text: 'They add weight but extend your flight time.' }
                        ],
                        completionDialogue: [
                            { speaker: 'Mission Control', text: 'Great flying! You\'re getting the hang of this.' }
                        ],
                        objectives: [
                            { id: 'obj1', type: 'altitude', target: 150, description: 'Reach 150m altitude' },
                            { id: 'obj2', type: 'use_part', partName: 'fuel_tank_small', description: 'Use a fuel tank' },
                            { id: 'obj3', type: 'land_safely', target: 1, description: 'Land safely' }
                        ],
                        rewards: {
                            parts: ['thruster_large']
                        }
                    },
                    {
                        id: 'm1_3',
                        name: 'Power Up',
                        description: 'Reach new heights with more thrust',
                        briefingDialogue: [
                            { speaker: 'Mission Control', text: 'You\'ve earned a bigger thruster!' },
                            { speaker: 'Mission Control', text: 'More power means more altitude potential.' }
                        ],
                        completionDialogue: [
                            { speaker: 'Mission Control', text: 'Impressive! You\'ve completed Chapter 1!' }
                        ],
                        objectives: [
                            { id: 'obj1', type: 'altitude', target: 300, description: 'Reach 300m altitude' },
                            { id: 'obj2', type: 'score', target: 5000, description: 'Achieve score of 5000' }
                        ],
                        rewards: {
                            parts: ['hull_medium', 'suspension_shock']
                        }
                    }
                ],
                unlockRequirements: [] // First chapter always unlocked
            },
            {
                id: 2,
                name: 'Engineering Challenges',
                description: 'Master advanced building techniques',
                missions: [
                    {
                        id: 'm2_1',
                        name: 'Heavy Lifting',
                        description: 'Build a larger, heavier rocket',
                        briefingDialogue: [
                            { speaker: 'Mission Control', text: 'Time for a real challenge!' },
                            { speaker: 'Mission Control', text: 'Build something substantial.' }
                        ],
                        completionDialogue: [
                            { speaker: 'Mission Control', text: 'Solid engineering!' }
                        ],
                        objectives: [
                            { id: 'obj1', type: 'altitude', target: 200, description: 'Reach 200m altitude' },
                            { id: 'obj2', type: 'score', target: 10000, description: 'Achieve score of 10000' },
                            { id: 'obj3', type: 'land_safely', target: 1, description: 'Land safely' }
                        ],
                        rewards: {
                            parts: ['fuel_tank_medium']
                        }
                    },
                    {
                        id: 'm2_2',
                        name: 'Minimalist',
                        description: 'Achieve more with less',
                        briefingDialogue: [
                            { speaker: 'Mission Control', text: 'Can you do it with fewer parts?' }
                        ],
                        completionDialogue: [
                            { speaker: 'Mission Control', text: 'Efficiency at its finest!' }
                        ],
                        objectives: [
                            { id: 'obj1', type: 'altitude', target: 100, description: 'Reach 100m altitude' },
                            { id: 'obj2', type: 'max_parts', target: 3, description: 'Use 3 parts or fewer' },
                            { id: 'obj3', type: 'land_safely', target: 1, description: 'Land safely' }
                        ],
                        partRestrictions: {
                            maxTotal: 3
                        },
                        rewards: {
                            parts: ['hull_large']
                        }
                    }
                ],
                unlockRequirements: ['m1_3'] // Requires completing chapter 1
            },
            {
                id: 3,
                name: 'Sky\'s the Limit',
                description: 'Push your rockets to the extreme',
                missions: [
                    {
                        id: 'm3_1',
                        name: 'Record Breaker',
                        description: 'Set a new altitude record',
                        briefingDialogue: [
                            { speaker: 'Mission Control', text: 'Time to break some records!' }
                        ],
                        completionDialogue: [
                            { speaker: 'Mission Control', text: 'Incredible! You\'re a natural!' }
                        ],
                        objectives: [
                            { id: 'obj1', type: 'altitude', target: 500, description: 'Reach 500m altitude' },
                            { id: 'obj2', type: 'score', target: 25000, description: 'Achieve score of 25000' }
                        ],
                        rewards: {
                            parts: ['fuel_tank_large', 'ball_joint']
                        }
                    }
                ],
                unlockRequirements: ['m2_2']
            }
        ];
    }

    /**
     * Get a chapter by ID
     * @param {number} id - Chapter ID
     * @returns {Object|null}
     */
    getChapter(id) {
        return this.chapters.find(ch => ch.id === id) || null;
    }

    /**
     * Get all chapters
     * @returns {Array}
     */
    getAllChapters() {
        return this.chapters;
    }

    /**
     * Get requirements to unlock a chapter
     * @param {number} chapterId
     * @returns {Array} Mission IDs required
     */
    getChapterRequirements(chapterId) {
        const chapter = this.getChapter(chapterId);
        return chapter?.unlockRequirements || [];
    }

    /**
     * Get the next mission after completing one
     * @param {number} chapterId
     * @param {string} missionId
     * @returns {Object} { mission, chapter } - next mission or next chapter's first mission
     */
    getNextMission(chapterId, missionId) {
        const chapter = this.getChapter(chapterId);
        if (!chapter) return { mission: null, chapter: null };

        const missionIndex = chapter.missions.findIndex(m => m.id === missionId);

        // Next mission in same chapter?
        if (missionIndex < chapter.missions.length - 1) {
            return {
                mission: chapter.missions[missionIndex + 1],
                chapter: null
            };
        }

        // Next chapter?
        const chapterIndex = this.chapters.findIndex(ch => ch.id === chapterId);
        if (chapterIndex < this.chapters.length - 1) {
            const nextChapter = this.chapters[chapterIndex + 1];
            return {
                mission: nextChapter.missions[0],
                chapter: nextChapter
            };
        }

        // No more content
        return { mission: null, chapter: null };
    }

    /**
     * Get mission by ID (searches all chapters)
     * @param {string} missionId
     * @returns {Object|null}
     */
    getMission(missionId) {
        for (const chapter of this.chapters) {
            const mission = chapter.missions.find(m => m.id === missionId);
            if (mission) return mission;
        }
        return null;
    }

    /**
     * Get total mission count
     * @returns {number}
     */
    getTotalMissionCount() {
        return this.chapters.reduce((sum, ch) => sum + ch.missions.length, 0);
    }
}

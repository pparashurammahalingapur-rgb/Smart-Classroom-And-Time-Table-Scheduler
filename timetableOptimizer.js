/**
 * Timetable Optimization Algorithm
 * Generates optimized timetables based on constraints
 */

class TimetableOptimizer {
    constructor() {
        this.days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
        this.timeSlots = [
            '08:00', '09:00', '10:00', '11:00', '12:00',
            '13:00', '14:00', '15:00', '16:00', '17:00'
        ];
        this.constraints = {
            maxClassesPerDay: 6,
            maxClassesPerWeek: 30,
            minBreakBetweenClasses: 1, // hours
            lunchBreak: { start: '12:00', end: '13:00' }
        };
    }

    /**
     * Main optimization function
     * Generates multiple optimized timetable options
     */
    async generateOptimizedTimetables(data) {
        const {
            classrooms,
            courses,
            teachers,
            batches,
            fixedSlots = [],
            preferences = {}
        } = data;

        const solutions = [];
        
        // Generate 3 different optimization strategies
        const strategies = [
            { name: 'Balanced', weight: { teacher: 0.4, room: 0.3, student: 0.3 } },
            { name: 'Teacher-Preferred', weight: { teacher: 0.6, room: 0.2, student: 0.2 } },
            { name: 'Room-Optimized', weight: { teacher: 0.2, room: 0.6, student: 0.2 } }
        ];

        for (const strategy of strategies) {
            const timetable = await this.generateTimetable({
                classrooms, courses, teachers, batches, fixedSlots, preferences,
                weights: strategy.weight
            });
            
            const score = this.calculateOptimizationScore(timetable, strategy.weight);
            solutions.push({
                name: strategy.name,
                timetable,
                score,
                metrics: this.calculateMetrics(timetable)
            });
        }

        // Sort by score (highest first)
        return solutions.sort((a, b) => b.score - a.score);
    }

    /**
     * Generate a single optimized timetable
     */
    async generateTimetable(params) {
        const { classrooms, courses, teachers, batches, fixedSlots, weights } = params;
        const schedule = [];
        const usedSlots = new Map(); // Track used time slots
        const teacherLoad = new Map(); // Track teacher workload
        const roomUsage = new Map(); // Track room usage

        // Process fixed slots first
        for (const fixed of fixedSlots) {
            schedule.push(fixed);
            this.markSlotUsed(usedSlots, fixed);
        }

        // Sort courses by priority (higher credit courses first)
        const sortedCourses = [...courses].sort((a, b) => b.credits - a.credits);

        for (const course of sortedCourses) {
            const classesPerWeek = course.classesPerWeek || course.credits;
            const suitableTeachers = teachers.filter(t => 
                t.specializations.includes(course.department) || 
                t.department === course.department
            );

            for (let i = 0; i < classesPerWeek; i++) {
                const slot = this.findOptimalSlot({
                    course,
                    teachers: suitableTeachers,
                    classrooms: this.getSuitableClassrooms(classrooms, course),
                    usedSlots,
                    teacherLoad,
                    roomUsage,
                    weights
                });

                if (slot) {
                    schedule.push(slot);
                    this.markSlotUsed(usedSlots, slot);
                    this.updateLoad(teacherLoad, roomUsage, slot);
                }
            }
        }

        return schedule;
    }

    /**
     * Find the optimal time slot for a class
     */
    findOptimalSlot(params) {
        const { course, teachers, classrooms, usedSlots, teacherLoad, roomUsage, weights } = params;
        
        let bestSlot = null;
        let bestScore = -Infinity;

        for (const day of this.days) {
            for (const time of this.timeSlots) {
                // Skip lunch break
                if (time >= this.constraints.lunchBreak.start && 
                    time < this.constraints.lunchBreak.end) continue;

                for (const teacher of teachers) {
                    for (const room of classrooms) {
                        const slot = { day, time, course, teacher, room };
                        
                        if (this.isValidSlot(slot, usedSlots)) {
                            const score = this.calculateSlotScore({
                                slot, teacherLoad, roomUsage, weights
                            });
                            
                            if (score > bestScore) {
                                bestScore = score;
                                bestSlot = slot;
                            }
                        }
                    }
                }
            }
        }

        return bestSlot;
    }

    /**
     * Check if a slot is valid (no conflicts)
     */
    isValidSlot(slot, usedSlots) {
        const key = `${slot.day}-${slot.time}`;
        
        // Check if slot is already used
        if (usedSlots.has(key)) {
            const used = usedSlots.get(key);
            // Check teacher conflict
            if (used.teacher === slot.teacher._id) return false;
            // Check room conflict
            if (used.room === slot.room._id) return false;
            // Check batch conflict
            if (used.batch === slot.batch) return false;
        }

        // Check teacher's daily load
        const teacherDailyKey = `${slot.day}-${slot.teacher._id}`;
        const teacherDailyCount = usedSlots.get(teacherDailyKey) || 0;
        if (teacherDailyCount >= this.constraints.maxClassesPerDay) return false;

        return true;
    }

    /**
     * Calculate optimization score for a slot
     */
    calculateSlotScore(params) {
        const { slot, teacherLoad, roomUsage, weights } = params;
        let score = 0;

        // Teacher workload balance
        const currentTeacherLoad = teacherLoad.get(slot.teacher._id) || 0;
        const teacherScore = Math.max(0, 10 - currentTeacherLoad);
        score += teacherScore * weights.teacher;

        // Room utilization
        const currentRoomUsage = roomUsage.get(slot.room._id) || 0;
        const roomScore = Math.max(0, 10 - currentRoomUsage);
        score += roomScore * weights.room;

        // Student convenience (avoid early morning/late evening)
        const hour = parseInt(slot.time.split(':')[0]);
        let studentScore = 10;
        if (hour < 9) studentScore -= 2; // Too early
        if (hour > 16) studentScore -= 1; // Too late
        score += studentScore * weights.student;

        // Prefer consecutive slots for same course (better for learning)
        // This would require checking previous schedule

        return score;
    }

    /**
     * Calculate overall optimization score
     */
    calculateOptimizationScore(timetable, weights) {
        const metrics = this.calculateMetrics(timetable);
        
        // Normalize metrics to 0-100 scale
        const teacherBalanceScore = Math.max(0, 100 - metrics.teacherWorkloadVariance * 10);
        const roomUtilizationScore = Math.min(100, metrics.roomUtilization * 100);
        const studentConvenienceScore = metrics.studentConvenience;

        return (
            teacherBalanceScore * weights.teacher +
            roomUtilizationScore * weights.room +
            studentConvenienceScore * weights.student
        );
    }

    /**
     * Calculate various metrics for a timetable
     */
    calculateMetrics(timetable) {
        const teacherLoads = {};
        const roomUsages = {};
        let earlyMorningClasses = 0;
        let lateEveningClasses = 0;

        for (const slot of timetable) {
            // Teacher workload
            teacherLoads[slot.teacher._id] = (teacherLoads[slot.teacher._id] || 0) + 1;
            
            // Room usage
            roomUsages[slot.room._id] = (roomUsages[slot.room._id] || 0) + 1;

            // Student convenience
            const hour = parseInt(slot.time.split(':')[0]);
            if (hour < 9) earlyMorningClasses++;
            if (hour > 16) lateEveningClasses++;
        }

        // Calculate variance in teacher workload
        const loads = Object.values(teacherLoads);
        const avgLoad = loads.reduce((a, b) => a + b, 0) / loads.length;
        const variance = loads.reduce((sum, load) => sum + Math.pow(load - avgLoad, 2), 0) / loads.length;

        // Room utilization
        const totalSlots = this.days.length * this.timeSlots.length;
        const roomUtilization = Object.values(roomUsages).reduce((a, b) => a + b, 0) / totalSlots;

        // Student convenience score
        const totalClasses = timetable.length;
        const studentConvenience = Math.max(0, 100 - (earlyMorningClasses + lateEveningClasses * 0.5) / totalClasses * 100);

        return {
            teacherWorkloadVariance: variance,
            roomUtilization,
            studentConvenience,
            totalClasses,
            avgTeacherLoad: avgLoad,
            earlyMorningClasses,
            lateEveningClasses
        };
    }

    /**
     * Detect conflicts in existing timetable
     */
    detectConflicts(timetable) {
        const conflicts = [];
        const slotMap = new Map();

        for (const slot of timetable) {
            const key = `${slot.day}-${slot.time}`;
            
            if (slotMap.has(key)) {
                const existing = slotMap.get(key);
                
                // Check for conflicts
                if (existing.teacher === slot.teacher) {
                    conflicts.push({
                        type: 'teacher',
                        severity: 'high',
                        message: `Teacher ${slot.teacher.name} has overlapping classes on ${slot.day} at ${slot.time}`,
                        slots: [existing, slot]
                    });
                }
                
                if (existing.room === slot.room) {
                    conflicts.push({
                        type: 'room',
                        severity: 'high',
                        message: `Room ${slot.room.number} double-booked on ${slot.day} at ${slot.time}`,
                        slots: [existing, slot]
                    });
                }
                
                if (existing.batch === slot.batch) {
                    conflicts.push({
                        type: 'batch',
                        severity: 'high',
                        message: `Batch ${slot.batch} has overlapping classes on ${slot.day} at ${slot.time}`,
                        slots: [existing, slot]
                    });
                }
            } else {
                slotMap.set(key, slot);
            }
        }

        return conflicts;
    }

    /**
     * Suggest rearrangements for conflicts
     */
    suggestRearrangements(conflicts, timetable, availableResources) {
        const suggestions = [];

        for (const conflict of conflicts) {
            const suggestion = {
                conflict: conflict,
                alternatives: []
            };

            // Find alternative slots for conflicting classes
            for (const slot of conflict.slots) {
                const alternatives = this.findAlternativeSlots(slot, timetable, availableResources);
                suggestion.alternatives.push({
                    currentSlot: slot,
                    options: alternatives.slice(0, 3) // Top 3 alternatives
                });
            }

            suggestions.push(suggestion);
        }

        return suggestions;
    }

    /**
     * Find alternative slots for a class
     */
    findAlternativeSlots(currentSlot, timetable, resources) {
        const alternatives = [];
        const usedSlots = new Set(timetable.map(s => `${s.day}-${s.time}`));

        for (const day of this.days) {
            for (const time of this.timeSlots) {
                if (day === currentSlot.day && time === currentSlot.time) continue;
                
                const key = `${day}-${time}`;
                if (!usedSlots.has(key)) {
                    alternatives.push({
                        day,
                        time,
                        score: this.calculateAlternativeScore(day, time, currentSlot)
                    });
                }
            }
        }

        return alternatives.sort((a, b) => b.score - a.score);
    }

    /**
     * Calculate score for alternative slot
     */
    calculateAlternativeScore(day, time, originalSlot) {
        let score = 10;
        
        // Prefer same day if possible
        if (day === originalSlot.day) score += 2;
        
        // Prefer similar time
        const origHour = parseInt(originalSlot.time.split(':')[0]);
        const newHour = parseInt(time.split(':')[0]);
        score -= Math.abs(origHour - newHour);
        
        // Avoid lunch time
        if (time >= '12:00' && time < '13:00') score -= 5;
        
        return score;
    }

    // Helper methods
    markSlotUsed(usedSlots, slot) {
        const key = `${slot.day}-${slot.time}`;
        usedSlots.set(key, slot);
        
        // Track teacher daily load
        const teacherKey = `${slot.day}-${slot.teacher._id || slot.teacher}`;
        usedSlots.set(teacherKey, (usedSlots.get(teacherKey) || 0) + 1);
    }

    updateLoad(teacherLoad, roomUsage, slot) {
        const teacherId = slot.teacher._id || slot.teacher;
        const roomId = slot.room._id || slot.room;
        
        teacherLoad.set(teacherId, (teacherLoad.get(teacherId) || 0) + 1);
        roomUsage.set(roomId, (roomUsage.get(roomId) || 0) + 1);
    }

    getSuitableClassrooms(classrooms, course) {
        return classrooms.filter(room => {
            if (course.type === 'lab') return room.type === 'lab' || room.facilities.includes('computers');
            if (course.type === 'lecture') return room.capacity >= 50;
            return true;
        });
    }
}

module.exports = TimetableOptimizer;

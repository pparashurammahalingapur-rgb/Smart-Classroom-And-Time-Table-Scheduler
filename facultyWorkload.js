/**
 * Faculty Workload Management System
 * Tracks and balances teaching loads
 */

class FacultyWorkloadManager {
    constructor() {
        this.workloadRules = {
            maxHoursPerWeek: 20,
            maxHoursPerDay: 6,
            maxConsecutiveHours: 3,
            minBreakBetweenClasses: 1, // hour
            preferredMaxGap: 2 // hours between classes
        };
    }

    /**
     * Calculate current workload for all faculty
     */
    calculateFacultyWorkload(schedules, teachers) {
        const workload = {};

        for (const teacher of teachers) {
            const teacherSchedules = schedules.filter(s => 
                s.teacher._id?.toString() === teacher._id?.toString() ||
                s.teacher === teacher._id
            );

            workload[teacher._id] = {
                teacher: teacher,
                totalHours: 0,
                dailyHours: {},
                weeklyDistribution: {},
                consecutiveHours: 0,
                gaps: [],
                overload: false,
                recommendations: []
            };

            // Calculate daily hours
            for (const schedule of teacherSchedules) {
                const day = schedule.day;
                const duration = this.calculateDuration(schedule.startTime, schedule.endTime);
                
                if (!workload[teacher._id].dailyHours[day]) {
                    workload[teacher._id].dailyHours[day] = 0;
                }
                workload[teacher._id].dailyHours[day] += duration;
                workload[teacher._id].totalHours += duration;
            }

            // Check for overload
            this.checkWorkloadConstraints(workload[teacher._id]);
        }

        return workload;
    }

    /**
     * Check if faculty workload violates constraints
     */
    checkWorkloadConstraints(workloadData) {
        const { totalHours, dailyHours } = workloadData;

        // Check weekly limit
        if (totalHours > this.workloadRules.maxHoursPerWeek) {
            workloadData.overload = true;
            workloadData.recommendations.push({
                type: 'weekly_overload',
                severity: 'high',
                message: `Weekly hours (${totalHours}) exceed limit (${this.workloadRules.maxHoursPerWeek})`,
                suggestion: 'Redistribute classes to other faculty'
            });
        }

        // Check daily limits
        for (const [day, hours] of Object.entries(dailyHours)) {
            if (hours > this.workloadRules.maxHoursPerDay) {
                workloadData.overload = true;
                workloadData.recommendations.push({
                    type: 'daily_overload',
                    severity: 'medium',
                    day: day,
                    message: `${day}: ${hours} hours exceeds daily limit (${this.workloadRules.maxHoursPerDay})`,
                    suggestion: 'Move some classes to other days'
                });
            }
        }
    }

    /**
     * Suggest workload balancing
     */
    suggestWorkloadBalancing(workload, allTeachers, schedules) {
        const suggestions = [];
        const overloaded = Object.values(workload).filter(w => w.overload);
        const underloaded = Object.values(workload).filter(w => 
            w.totalHours < this.workloadRules.maxHoursPerWeek * 0.7
        );

        for (const overload of overloaded) {
            for (const underload of underloaded) {
                // Find classes that can be reassigned
                const transferable = this.findTransferableClasses(
                    overload.teacher, 
                    underload.teacher, 
                    schedules
                );

                if (transferable.length > 0) {
                    suggestions.push({
                        from: overload.teacher,
                        to: underload.teacher,
                        transferableClasses: transferable,
                        benefit: this.calculateTransferBenefit(overload, underload, transferable)
                    });
                }
            }
        }

        return suggestions.sort((a, b) => b.benefit - a.benefit);
    }

    /**
     * Find classes that can be transferred between faculty
     */
    findTransferableClasses(fromTeacher, toTeacher, schedules) {
        const fromSchedules = schedules.filter(s => 
            s.teacher._id?.toString() === fromTeacher._id?.toString()
        );

        const transferable = [];

        for (const schedule of fromSchedules) {
            // Check if toTeacher can teach this subject
            const canTeach = toTeacher.specializations.includes(schedule.course.department) ||
                           toTeacher.department === schedule.course.department;
            
            // Check if toTeacher is free at this time
            const isFree = !schedules.some(s => 
                s.teacher._id?.toString() === toTeacher._id?.toString() &&
                s.day === schedule.day &&
                s.startTime === schedule.startTime
            );

            if (canTeach && isFree) {
                transferable.push(schedule);
            }
        }

        return transferable;
    }

    /**
     * Calculate benefit of transferring classes
     */
    calculateTransferBenefit(fromWorkload, toWorkload, transferable) {
        const hoursToTransfer = transferable.reduce((sum, t) => 
            sum + this.calculateDuration(t.startTime, t.endTime), 0
        );

        const fromReduction = fromWorkload.totalHours - hoursToTransfer;
        const toIncrease = toWorkload.totalHours + hoursToTransfer;

        // Benefit is higher if it brings both closer to ideal load
        const idealLoad = this.workloadRules.maxHoursPerWeek * 0.8;
        const fromImprovement = Math.abs(fromWorkload.totalHours - idealLoad) - 
                               Math.abs(fromReduction - idealLoad);
        const toImprovement = Math.abs(toWorkload.totalHours - idealLoad) - 
                             Math.abs(toIncrease - idealLoad);

        return fromImprovement + toImprovement;
    }

    /**
     * Generate workload report
     */
    generateWorkloadReport(workload) {
        const report = {
            summary: {
                totalFaculty: Object.keys(workload).length,
                overloaded: 0,
                underloaded: 0,
                balanced: 0,
                averageHours: 0
            },
            details: [],
            recommendations: []
        };

        let totalHours = 0;

        for (const [id, data] of Object.entries(workload)) {
            totalHours += data.totalHours;

            if (data.overload) {
                report.summary.overloaded++;
            } else if (data.totalHours < this.workloadRules.maxHoursPerWeek * 0.5) {
                report.summary.underloaded++;
            } else {
                report.summary.balanced++;
            }

            report.details.push({
                faculty: data.teacher.firstName + ' ' + data.teacher.lastName,
                totalHours: data.totalHours,
                dailyBreakdown: data.dailyHours,
                status: data.overload ? 'overloaded' : 
                       data.totalHours < this.workloadRules.maxHoursPerWeek * 0.5 ? 'underloaded' : 'balanced',
                recommendations: data.recommendations
            });

            report.recommendations.push(...data.recommendations);
        }

        report.summary.averageHours = totalHours / report.summary.totalFaculty;

        return report;
    }

    /**
     * Calculate duration between two times
     */
    calculateDuration(startTime, endTime) {
        const start = parseInt(startTime.split(':')[0]);
        const end = parseInt(endTime.split(':')[0]);
        return end - start;
    }

    /**
     * Predict future workload based on leave patterns
     */
    predictWorkloadWithLeaves(teacher, leaveHistory, upcomingSchedule) {
        const avgLeavesPerMonth = this.calculateAverageLeaves(leaveHistory);
        const predictedAbsences = Math.ceil(avgLeavesPerMonth);
        
        // Find substitute teachers for predicted absences
        const substituteRequirements = [];
        
        for (let i = 0; i < predictedAbsences; i++) {
            const substitute = this.findSubstituteTeacher(teacher, upcomingSchedule);
            if (substitute) {
                substituteRequirements.push({
                    forTeacher: teacher,
                    substitute: substitute,
                    classes: this.getTeacherClasses(teacher, upcomingSchedule)
                });
            }
        }

        return {
            predictedAbsences,
            substituteRequirements,
            contingencyPlan: this.createContingencyPlan(teacher, substituteRequirements)
        };
    }

    /**
     * Calculate average leaves from history
     */
    calculateAverageLeaves(leaveHistory) {
        if (!leaveHistory || leaveHistory.length === 0) return 0;
        const totalLeaves = leaveHistory.reduce((sum, record) => sum + record.days, 0);
        const months = leaveHistory.length;
        return totalLeaves / months;
    }

    /**
     * Find substitute teacher
     */
    findSubstituteTeacher(teacher, schedules) {
        // This would query available teachers with same specializations
        // who have capacity in their schedule
        return null; // Placeholder
    }

    /**
     * Get all classes for a teacher
     */
    getTeacherClasses(teacher, schedules) {
        return schedules.filter(s => 
            s.teacher._id?.toString() === teacher._id?.toString()
        );
    }

    /**
     * Create contingency plan
     */
    createContingencyPlan(teacher, substituteRequirements) {
        return {
            primarySubstitutes: substituteRequirements.map(r => r.substitute),
            backupOptions: [], // Would find additional backups
            splitClassOptions: [], // For classes that can be split
            rescheduleOptions: [] // Classes that can be rescheduled
        };
    }
}

module.exports = FacultyWorkloadManager;
